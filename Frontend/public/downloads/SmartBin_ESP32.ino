/*
  ==============================================================
  SMART BIN OB PESDEKU - IoT ESP32 Firmware
  Platform Monitoring & Pemilah Sampah Berbasis IoT
  --------------------------------------------------------------
  Hardware:
  - ESP32 Development Board
  - Load Cell (5kg/10kg) + Sensor Amplifier HX711
  - Servo Motor MG996R / SG90 (Mekanisme Pemilah Sampah)
  - Ultrasonic Sensor HC-SR04 #1 (Monitoring Kapasitas Organik)
  - Ultrasonic Sensor HC-SR04 #2 (Monitoring Kapasitas Anorganik)
  - Proximity Inductive / IR / Kamera AI (Klasifikasi Sampah)
  ==============================================================
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h> // Library ArduinoJson v6/v7
#include "HX711.h"
#include <ESP32Servo.h>

// ====== 1. KONFIGURASI WI-FI & SERVER ======
const char* WIFI_SSID     = "NAMA_WIFI_ANDA";
const char* WIFI_PASSWORD = "PASSWORD_WIFI";
// Ganti dengan IP komputer/server yang menjalankan server node.js
const char* SERVER_URL    = "http://192.168.1.100:3000"; 
const char* DEVICE_ID     = "ESP32-PESDEKU-01";

// ====== 2. KONFIGURASI PIN SENSOR ======
// HX711 Load Cell
const int LOADCELL_DOUT_PIN = 16;
const int LOADCELL_SCK_PIN  = 4;
HX711 scale;
float CALIBRATION_FACTOR    = 420.5; // Sesuaikan hasil kalibrasi beban uji

// Servo Motor Pemilah
const int SERVO_PIN         = 18;
Servo sortServo;
const int SERVO_NEUTRAL     = 90;  // Posisi Netral Tengah
const int SERVO_ORGANIK     = 45;  // Miring ke Kiri (Organik)
const int SERVO_ANORGANIK   = 135; // Miring ke Kanan (Anorganik)

// Sensor Ultrasonik Kapasitas Organik
const int TRIG_ORG_PIN      = 5;
const int ECHO_ORG_PIN      = 17;

// Sensor Ultrasonik Kapasitas Anorganik
const int TRIG_ANORG_PIN    = 19;
const int ECHO_ANORG_PIN    = 21;

const float BIN_DEPTH_CM    = 50.0; // Tinggi total tempat sampah dalam CM

// Sensor Deteksi Sampah (Contoh: Inductive proximity / IR)
const int SENSOR_METAL_PIN  = 22; // HIGH jika deteksi logam (Anorganik)
const int SENSOR_IR_PIN     = 23; // HIGH jika ada objek sampah masuk

// Variabel Waktu
unsigned long lastHeartbeat = 0;
const unsigned long HEARTBEAT_INTERVAL = 15000; // Kirim status setiap 15 detik

// ====== FUNGSI BACA JARAK ULTRASONIK (%) ======
float readBinCapacity(int trigPin, int echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  long duration = pulseIn(echoPin, HIGH, 30000); // 30ms timeout
  if (duration == 0) return 0.0;

  float distanceCm = (duration * 0.0343) / 2.0;
  // Hitung persentase terisi (semakin dekat jarak, semakin penuh tempat sampah)
  float filledCm = BIN_DEPTH_CM - distanceCm;
  if (filledCm < 0) filledCm = 0;
  float percent = (filledCm / BIN_DEPTH_CM) * 100.0;
  if (percent > 100.0) percent = 100.0;
  return percent;
}

// ====== KIRIM DATA PENIMBANGAN KE SERVER ======
bool sendWeighTransaction(String category, String itemName, float weightGram) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[ERROR] WiFi terputus. Transaksi gagal dikirim.");
    return false;
  }

  HTTPClient http;
  String endpoint = String(SERVER_URL) + "/api/weigh";
  http.begin(endpoint);
  http.addHeader("Content-Type", "application/json");

  float orgLevel = readBinCapacity(TRIG_ORG_PIN, ECHO_ORG_PIN);
  float anorgLevel = readBinCapacity(TRIG_ANORG_PIN, ECHO_ANORG_PIN);

  // Buat JSON payload
  DynamicJsonDocument doc(512);
  doc["device_id"] = DEVICE_ID;
  doc["category"] = category;
  doc["item_name"] = itemName;
  doc["weight_gram"] = weightGram;
  doc["bin_level_organic"] = orgLevel;
  doc["bin_level_anorganic"] = anorgLevel;
  doc["is_simulated"] = 0; // DATA ASLI ESP32
  doc["classification_confidence"] = 98.5;

  String jsonString;
  serializeJson(doc, jsonString);

  Serial.println("[HTTP] Mengirim data penimbangan...");
  int httpResponseCode = http.POST(jsonString);

  if (httpResponseCode == 200 || httpResponseCode == 201) {
    String response = http.getString();
    Serial.print("[HTTP SUKSES] Respon: ");
    Serial.println(response);
    http.end();
    return true;
  } else {
    Serial.print("[HTTP ERROR] Kode: ");
    Serial.println(httpResponseCode);
    http.end();
    return false;
  }
}

// ====== KIRIM HEARTBEAT (STATUS DEVICE) ======
void sendHeartbeat() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  String endpoint = String(SERVER_URL) + "/api/heartbeat";
  http.begin(endpoint);
  http.addHeader("Content-Type", "application/json");

  float orgLevel = readBinCapacity(TRIG_ORG_PIN, ECHO_ORG_PIN);
  float anorgLevel = readBinCapacity(TRIG_ANORG_PIN, ECHO_ANORG_PIN);
  float currentWeight = scale.get_units(5); // Ambil rata-rata 5 pembacaan

  DynamicJsonDocument doc(384);
  doc["device_id"] = DEVICE_ID;
  doc["wifi_rssi"] = WiFi.RSSI();
  doc["ip_address"] = WiFi.localIP().toString();
  doc["organic_bin_level"] = orgLevel;
  doc["anorganic_bin_level"] = anorgLevel;
  doc["hx711_status"] = scale.is_ready() ? "normal" : "fault";
  doc["current_weight_gram"] = (currentWeight > 1.0) ? currentWeight : 0.0;

  String payload;
  serializeJson(doc, payload);

  int httpCode = http.POST(payload);
  if (httpCode > 0) {
    Serial.printf("[HEARTBEAT] OK (RSSI: %d dBm, Org: %.1f%%, Anorg: %.1f%%)\n", WiFi.RSSI(), orgLevel, anorgLevel);
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("\n--- SMART BIN OB PESDEKU INITIALIZING ---");

  // Inisialisasi Pin Ultrasonik
  pinMode(TRIG_ORG_PIN, OUTPUT);
  pinMode(ECHO_ORG_PIN, INPUT);
  pinMode(TRIG_ANORG_PIN, OUTPUT);
  pinMode(ECHO_ANORG_PIN, INPUT);

  // Inisialisasi Sensor Deteksi
  pinMode(SENSOR_METAL_PIN, INPUT);
  pinMode(SENSOR_IR_PIN, INPUT);

  // Inisialisasi Servo
  ESP32PWM::allocateTimer(0);
  sortServo.setPeriodHertz(50);
  sortServo.attach(SERVO_PIN, 500, 2400);
  sortServo.write(SERVO_NEUTRAL); // Posisi netral

  // Inisialisasi Load Cell HX711
  scale.begin(LOADCELL_DOUT_PIN, LOADCELL_SCK_PIN);
  scale.set_scale(CALIBRATION_FACTOR);
  scale.tare(); // Zero tare timbangan saat startup
  Serial.println("[HX711] Timbangan dikalibrasi ke 0 gram");

  // Koneksi Wi-Fi
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("[WiFi] Menghubungkan ke ");
  Serial.println(WIFI_SSID);

  int retry = 0;
  while (WiFi.status() != WL_CONNECTED && retry < 20) {
    delay(500);
    Serial.print(".");
    retry++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WiFi] Berhasil Terhubung!");
    Serial.print("[WiFi] Alamat IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n[WiFi] Gagal terhubung (Mode Offline aktif).");
  }

  sendHeartbeat();
}

void loop() {
  // 1. Cek apakah ada objek sampah pada tatakan timbangan
  if (scale.is_ready()) {
    float reading = scale.get_units(10); // Rata-rata 10 sampel
    
    // Jika beban di atas ambang batas (contoh > 5 gram)
    if (reading > 5.0) {
      Serial.printf("[DETEKSI BEBAN] Terbaca: %.2f gram. Menunggu stabil...\n", reading);
      delay(1200); // Tunggu sampah stabil di atas load cell
      
      float finalWeight = scale.get_units(15);
      if (finalWeight > 5.0) {
        // Klasifikasi kategori sampah
        // (Bisa disesuaikan dengan sensor kapasitif/induktif atau modul visi)
        String category = "Organik";
        String itemName = "Sampah Organik (Sisa Makanan/Daun)";
        
        bool isMetal = digitalRead(SENSOR_METAL_PIN) == HIGH;
        if (isMetal || finalWeight < 40.0) { 
          // Contoh logika sensor: logam atau botol plastik ringan
          category = "Anorganik";
          itemName = isMetal ? "Kaleng Logam / Aluminium" : "Kemasan Plastik / Botol";
        }

        Serial.printf("[KLASIFIKASI] Kategori: %s | Item: %s | Berat: %.2f gram\n", 
          category.c_str(), itemName.c_str(), finalWeight);

        // Gerakkan Servo ke corong yang sesuai
        if (category == "Organik") {
          Serial.println("[SERVO] Mengarahkan ke BAK ORGANIK (Kiri)...");
          sortServo.write(SERVO_ORGANIK);
        } else {
          Serial.println("[SERVO] Mengarahkan ke BAK ANORGANIK (Kanan)...");
          sortServo.write(SERVO_ANORGANIK);
        }
        delay(1500); // Waktu sampah jatuh meluncur ke bak

        // Kembalikan servo ke posisi netral
        sortServo.write(SERVO_NEUTRAL);

        // Catat ke server/database
        sendWeighTransaction(category, itemName, finalWeight);

        // Reset/tare timbangan setelah sampah masuk ke bak
        delay(1000);
        scale.tare();
      }
    }
  }

  // 2. Kirim Heartbeat berkala ke dashboard
  if (millis() - lastHeartbeat >= HEARTBEAT_INTERVAL) {
    lastHeartbeat = millis();
    sendHeartbeat();
  }

  delay(200);
}
