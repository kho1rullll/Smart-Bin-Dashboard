# SMART BIN OB PESDEKU 🌿
### Platform Monitoring & Pemilahan Pengelolaan Sampah Berbasis IoT

Platform web modern, profesional, dan responsif untuk memantau tempat sampah pintar (**Smart Bin**) berbasis **IoT (ESP32)** dengan pemilahan otomatis kategori **Organik** dan **Anorganik**, serta penimbangan berat sampah menggunakan sensor **Load Cell (HX711)** yang langsung tersimpan secara *real-time* ke database SQLite.

---

## 🚀 Fitur Unggulan Sistem

1. **Dashboard Utama Interaktif**
   - **4 KPI Metric Cards**: Total Berat Sampah (kg/gram), Total Sampah Organik (kg & %), Total Sampah Anorganik (kg & %), dan Total Frekuensi Transaksi.
   - **Filter Sumber Data**: Pilihan melihat *Semua Data*, *Hanya Perangkat Real ESP32*, atau *Hanya Data Simulasi*.
   - **Grafik Interaktif (Chart.js)**:
     - Tren pengumpulan sampah harian (7 hari terakhir) bar chart dengan perbandingan Organik vs Anorganik.
     - Komposisi persentase sampah (Doughnut Chart).
     - Distribusi 6 jenis sampah terbanyak yang ditimbang.
   - **Live Activity Stream**: Aliran data penimbangan terkini dengan badge kategori dan indikator sumber (Real vs Sim).

2. **Monitoring Smart Bin (Hardware Live View)**
   - **Status Koneksi ESP32**: Status Online/Offline, alamat IP, kekuatan sinyal WiFi RSSI (-dBm), versi firmware, dan waktu heartbeat.
   - **Timbangan Digital & Analog Load Cell HX711**: Circular Gauge animasi (0–5000g) dan display digital akurat dengan tombol **Tare (0g)**.
   - **Kapasitas Tempat Sampah (Sensor Ultrasonik HC-SR04)**: Visualisasi penampang tangki bak Organik dan Anorganik dengan level cairan animatif dan status *Aman* (<70%), *Waspada* (70-89%), atau *Penuh!* (≥90%).
   - **Mekanisme Servo Pemilah**: Indikator gerak sudut flap servo: Posisi Netral (0°), Miring Kiri (-45° Organik), Miring Kanan (+45° Anorganik).
   - **Tombol Kosongkan Bak**: Mengosongkan kapasitas tempat sampah setelah dikuras oleh petugas kebersihan.

3. **Laboratorium Deteksi & Pemilahan Sampah**
   - **Alur Kerja Nyata**: Visualisasi 4 tahap: Objek masuk tatakan ➔ Load Cell menimbang ➔ Klasifikasi kategori & gerak servo ➔ Tersimpan otomatis ke DB.
   - **Katalog Cepat**: Presets sampah umum (Sisa Makanan, Kulit Pisang, Daun Kering, Botol Plastik PET, Kaleng Minuman, Kardus, dll) untuk pengujian instan.
   - **Uji Visi AI / Sensor Kamera**: Pengujian klasifikasi dengan foto sampel atau unggah berkas gambar.
   - **Form Input Kustom**: Input presisi nama sampah, kategori, dan berat gram.

4. **Riwayat Transaksi & Laporan Komprehensif**
   - Tabel riwayat penimbangan lengkap dengan pencarian, filter kategori, filter sumber (Real/Sim), dan filter tanggal.
   - **Bukti Struk Digital Modal**: Detail lengkap tiap transaksi penimbangan untuk arsip.
   - **Export Laporan**:
     - **Export Excel / CSV** (Dilengkapi dengan UTF-8 BOM sehingga langsung rapi saat dibuka di Microsoft Excel).
     - **Export JSON**.
     - **Cetak Laporan / PDF-Ready** view.

5. **Simulator Virtual IoT ESP32 Terintegrasi**
   - Uji coba sistem tanpa hardware fisik.
   - Pengaturan slider berat sampah (0–5000g), pilihan kategori, slider kapasitas bak, sinyal WiFi RSSI, dan tombol sakelar daya Online/Offline.
   - **Auto-Traffic Generator**: Menghasilkan transaksi sampah otomatis berkala (setiap 12 detik) untuk demo live.
   - **Virtual Arduino Serial Monitor**: Terminal output dengan baud rate 115200 yang menampilkan log internal ESP32 secara real-time.

6. **Integrasi & Dokumentasi REST API**
   - Dokumentasi endpoint lengkap (`POST /api/weigh`, `POST /api/heartbeat`, `GET /api/device/status`, `POST /api/device/tare`, dll).
   - Pengujian interaktif API langsung dari halaman web.
   - **Skema Wiring Pinout Hardware** yang jelas.
   - **Source Code Arduino ESP32 (`SmartBin_ESP32.ino`)** siap unduh dan siap flash!

7. **Pengaturan & Kalibrasi**
   - Pengaturan Calibration Factor HX711.
   - Toggle efek suara Web Audio API (Synthesizer chimes saat menimbang).
   - Manajemen basis data: Bersihkan data simulasi saja, Reset ke data demo komprehensif, atau kosongkan semua riwayat.

---

## 🛠️ Arsitektur & Teknologi

- **Backend**: Node.js + Express.js + WebSocket (`ws`)
- **Database**: SQLite3 (`better-sqlite3`) dengan WAL mode untuk performa tinggi & data tersimpan permanen
- **Frontend**: HTML5, Tailwind CSS, Lucide Icons, Chart.js, Vanilla Modern ES6 Modules
- **Audio**: Web Audio API (Synthesizer nada murni tanpa aset audio eksternal)
- **Komunikasi Real-Time**: WebSocket dua arah (Server-to-Client push notification)

---

## 📁 Struktur Direktori

```
smart-bin-pesdeku/
├── package.json               # Konfigurasi dependensi Node.js
├── server.js                  # Express backend & WebSocket server
├── database.js                # SQLite database model & transaksi
├── smartbin.db                # Database SQLite lokal
├── public/
│   ├── index.html             # Tampilan utama Dashboard & SPA
│   ├── css/
│   │   └── style.css          # Tema Environmental Tech, Glassmorphism & animasi
│   ├── js/
│   │   ├── app.js             # Router navigasi SPA, WebSocket handler & toast
│   │   ├── audio.js           # Synthesizer Web Audio API
│   │   ├── dashboard.js       # KPI metrics, Chart.js controller & live feed
│   │   ├── monitoring.js      # Telemetri hardware, gauge, bak, & flap servo
│   │   ├── detection.js       # Pengujian deteksi, alur timbangan & AI visual
│   │   ├── history.js         # Data table riwayat, filter, & export Excel/CSV
│   │   ├── simulator.js       # Virtual hardware console & Serial Monitor
│   │   ├── api-docs.js        # API docs & sketch code viewer
│   │   └── settings.js        # Kalibrasi, tare, dan manajemen database
│   └── downloads/
│       └── SmartBin_ESP32.ino # Sketch Arduino lengkap untuk ESP32
└── README.md
```

---

## ⚡ Cara Menjalankan Proyek

1. Masuk ke direktori proyek:
   ```powershell
   cd "C:\Users\ASUS\.gemini\antigravity\scratch\smart-bin-pesdeku"
   ```

2. Jalankan server:
   ```powershell
   node server.js
   ```

3. Buka browser pada alamat:
   ```
   http://localhost:3000
   ```

---

## 🔌 Skema Pinout Hardware ESP32

| Komponen Hardware | Pin Komponen | Pin ESP32 | Keterangan |
|---|---|---|---|
| **HX711 (Load Cell 5kg)** | DOUT | **GPIO 16** | Jalur data penimbangan berat sampah |
| | SCK | **GPIO 4** | Jalur clock |
| | VCC / GND | 5V / GND | Catu daya modul HX711 |
| **Servo Motor (SG90/MG996R)** | Signal PWM | **GPIO 18** | Corong pemilah sampah (-45° / 0° / +45°) |
| | VCC / GND | 5V / GND (Eksternal) | Catu daya servo |
| **Ultrasonik Bak Organik** | TRIG / ECHO | **GPIO 5 & GPIO 17** | Monitoring volume bak organik (%) |
| **Ultrasonik Bak Anorganik** | TRIG / ECHO | **GPIO 19 & GPIO 21** | Monitoring volume bak anorganik (%) |
| **Sensor Deteksi Sampah** | Logam / IR | **GPIO 22 & GPIO 23** | Mendeteksi keberadaan objek & jenis material |

---

## 📡 Dokumentasi Endpoint REST API

### 1. Mencatat Transaksi Penimbangan
- **Endpoint**: `POST /api/weigh`
- **Request Body**:
  ```json
  {
    "device_id": "ESP32-PESDEKU-01",
    "category": "Organik",
    "item_name": "Sisa Nasi & Sayur",
    "weight_gram": 285.5,
    "bin_level_organic": 42.0,
    "bin_level_anorganic": 55.0,
    "is_simulated": 0
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "success": true,
    "message": "Transaksi penimbangan berhasil dicatat ke database.",
    "transaction": {
      "id": "TRX-20261128-008",
      "category": "Organik",
      "weight_gram": 285.5,
      "weight_kg": 0.286
    }
  }
  ```

### 2. Heartbeat ESP32
- **Endpoint**: `POST /api/heartbeat`
- **Request Body**:
  ```json
  {
    "device_id": "ESP32-PESDEKU-01",
    "wifi_rssi": -55,
    "ip_address": "192.168.1.105",
    "organic_bin_level": 40.5,
    "anorganic_bin_level": 52.0,
    "hx711_status": "normal"
  }
  ```

### 3. Ekspor Data Excel (CSV)
- **Endpoint**: `GET /api/export/csv?category=all&source=all`
- Menghasilkan berkas CSV berstandar UTF-8 BOM yang langsung tertata dalam kolom rapi pada Microsoft Excel.
