import time
import cv2
import numpy as np
import serial
import tensorflow as tf

# ================= KONFIGURASI =================
SERIAL_PORT    = "COM7"     # Samakan dengan port ESP32 di Arduino IDE
BAUD_RATE      = 115200
CAM_INDEX      = 1          # 1 = Webcam USB eksternal, ubah ke 0 jika memakai kamera bawaan laptop

MODEL_PATH     = "model_unquant.tflite"
LABELS_PATH    = "labels.txt"

CONFIDENCE_MIN = 0.80       # Minimal keyakinan 80%
HOLD_DETEKSI   = 1.5        # Harus stabil 1.5 detik baru kirim perintah ke ESP32
COOLDOWN_DETIK = 5.0        # Jeda tunggu setelah servo bekerja

# ================= MUAT LABEL & MODEL =================
def muat_label(path):
    daftar = []
    with open(path, "r", encoding="utf-8") as f:
        for baris in f:
            teks = baris.strip()
            if not teks:
                continue
            # Format Teachable Machine: "0 Kosong" -> ambil teks setelah spasi pertama
            bagian = teks.split(" ", 1)
            daftar.append(bagian[1] if len(bagian) > 1 else bagian[0])
    return daftar

def klasifikasi_kategori(nama_label):
    low = nama_label.lower()
    # Wajib cek "anorganik" dulu karena mengandung kata "organik"
    if "anorganik" in low:
        return "ANORGANIK"
    elif "organik" in low:
        return "ORGANIK"
    return "KOSONG"

labels = muat_label(LABELS_PATH)
print("[OK] Label dimuat:", labels)

interpreter = tf.lite.Interpreter(model_path=MODEL_PATH)
interpreter.allocate_tensors()
input_details  = interpreter.get_input_details()
output_details = interpreter.get_output_details()
tinggi_in, lebar_in = input_details[0]["shape"][1], input_details[0]["shape"][2]
tipe_in = input_details[0]["dtype"]

# ================= KONEKSI KE ESP32 =================
esp = None
try:
    esp = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=0.05)
    print(f"[OK] Terhubung ke ESP32 di {SERIAL_PORT}. Menunggu ESP32 siap...")
    time.sleep(2.5)  # Beri waktu ESP32 selesai boot setelah port dibuka
except Exception as e:
    print(f"[PERINGATAN] Gagal membuka {SERIAL_PORT}: {e}")
    print(">> Berjalan dalam MODE SIMULASI (tanpa ESP32). Pastikan Serial Monitor Arduino sudah ditutup.")

# ================= BUKA WEBCAM =================
cap = cv2.VideoCapture(CAM_INDEX, cv2.CAP_DSHOW)
if not cap.isOpened():
    print(f"[INFO] Kamera index {CAM_INDEX} tidak terbuka, mencoba index 0...")
    cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)
    if not cap.isOpened():
        raise RuntimeError("Webcam tidak ditemukan! Cek kabel USB webcam.")

print("\n=== SMART BIN VISION AKTIF ===")
print("Shortcut di jendela kamera: [o] Tes Organik | [a] Tes Anorganik | [r] Reset Kunci | [q] Keluar\n")

# ================= VARIABEL ANTI-LOOPING =================
kandidat_kategori = None
waktu_mulai_stabil = 0.0
menunggu_kosong = False
waktu_terakhir_kirim = 0.0

def kirim_ke_esp(kategori):
    global menunggu_kosong, waktu_terakhir_kirim
    kode = b"o" if kategori == "ORGANIK" else b"a"
    if esp and esp.is_open:
        esp.write(kode)
        esp.flush()
    print(f"\n>>> [KIRIM KE ESP32] Kategori: {kategori} (perintah '{kode.decode()}')")
    menunggu_kosong = True
    waktu_terakhir_kirim = time.time()

# ================= LOOP UTAMA =================
try:
    while True:
        ret, frame = cap.read()
        if not ret:
            print("[ERROR] Gagal membaca frame dari webcam.")
            break

        # Cetak log yang dikirim ESP32 agar tetap terpantau di terminal
        if esp and esp.is_open and esp.in_waiting:
            while esp.in_waiting:
                baris_esp = esp.readline().decode("utf-8", errors="ignore").strip()
                if baris_esp:
                    print(f"[ESP32] {baris_esp}")

        # Crop persegi di tengah (1:1) agar framing sama persis seperti Teachable Machine
        h, w, _ = frame.shape
        sisi = min(h, w)
        y1 = (h - sisi) // 2
        x1 = (w - sisi) // 2
        crop = frame[y1:y1 + sisi, x1:x1 + sisi]

        # Preprocessing ke input model (224x224 RGB)
        rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
        resized = cv2.resize(rgb, (lebar_in, tinggi_in))
        if tipe_in == np.uint8:
            data_in = np.expand_dims(resized.astype(np.uint8), axis=0)
        else:
            data_in = np.expand_dims((resized.astype(np.float32) / 127.5) - 1.0, axis=0)

        # Prediksi AI
        interpreter.set_tensor(input_details[0]["index"], data_in)
        interpreter.invoke()
        output = interpreter.get_tensor(output_details[0]["index"])[0]
        if output_details[0]["dtype"] == np.uint8:
            output = output.astype(np.float32) / 255.0

        idx_max = int(np.argmax(output))
        label_terdeteksi = labels[idx_max]
        confidence = float(output[idx_max])
        kategori = klasifikasi_kategori(label_terdeteksi)

        sekarang = time.time()
        status_hud = "STANDBY - MENUNGGU SAMPAH"
        warna_hud = (200, 200, 200)

        # Logika deteksi & pengunci anti-looping
        if menunggu_kosong:
            sisa_cooldown = COOLDOWN_DETIK - (sekarang - waktu_terakhir_kirim)
            if sisa_cooldown > 0:
                status_hud = f"MEMILAH... ({sisa_cooldown:.1f}s)"
                warna_hud = (0, 165, 255)
            elif kategori == "KOSONG" and confidence >= 0.70:
                menunggu_kosong = False
                kandidat_kategori = None
                print(">>> [SIAP] Area terdeteksi kosong, siap terima sampah berikutnya.")
            else:
                status_hud = "TERKUNCI - KOSONGKAN PAPAN"
                warna_hud = (0, 255, 255)
        else:
            if kategori in ("ORGANIK", "ANORGANIK") and confidence >= CONFIDENCE_MIN:
                if kandidat_kategori != kategori:
                    kandidat_kategori = kategori
                    waktu_mulai_stabil = sekarang

                durasi = sekarang - waktu_mulai_stabil
                status_hud = f"MENDETEKSI {kategori}... ({durasi:.1f}/{HOLD_DETEKSI:.1f}s)"
                warna_hud = (0, 255, 0) if kategori == "ORGANIK" else (255, 200, 0)

                if durasi >= HOLD_DETEKSI:
                    kirim_ke_esp(kategori)
                    kandidat_kategori = None
            else:
                kandidat_kategori = None

        # Gambar kotak area deteksi & teks status di layar webcam
        cv2.rectangle(frame, (x1, y1), (x1 + sisi, y1 + sisi), warna_hud, 2)
        cv2.rectangle(frame, (0, 0), (w, 72), (25, 25, 25), -1)

        teks_prediksi = f"AI: {label_terdeteksi} ({confidence * 100:.1f}%)"
        teks_esp = f"ESP32: {SERIAL_PORT}" if (esp and esp.is_open) else "ESP32: SIMULASI"
        cv2.putText(frame, teks_prediksi, (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, warna_hud, 2)
        cv2.putText(frame, status_hud, (12, 58), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        cv2.putText(frame, teks_esp, (w - 190, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (180, 255, 180), 1)

        cv2.imshow("Smart Bin Vision (Teachable Machine -> ESP32)", frame)

        # Kontrol keyboard
        tombol = cv2.waitKey(1) & 0xFF
        if tombol == ord("q"):
            break
        elif tombol == ord("o"):
            kirim_ke_esp("ORGANIK")
        elif tombol == ord("a"):
            kirim_ke_esp("ANORGANIK")
        elif tombol == ord("r"):
            menunggu_kosong = False
            kandidat_kategori = None
            print(">>> [RESET] Kunci dibuka manual.")

finally:
    cap.release()
    cv2.destroyAllWindows()
    if esp and esp.is_open:
        esp.close()