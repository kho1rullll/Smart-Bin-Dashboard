# Modul Jaringan Dinamis ESP32 (`network_config.h`)

Salin file `network_config.h` ke folder yang sama dengan sketch `.ino` utama proyek Smart Bin Anda.

## Library Arduino yang Diperlukan
Install melalui **Arduino IDE → Library Manager**:
1. **WiFiManager** (by *tzapu*)
2. **ArduinoJson** (by *Benoit Blanchon*, mendukung v6 maupun v7)

Library bawaan ESP32 core (sudah otomatis tersedia, tidak perlu install manual):
- `WiFi.h`
- `HTTPClient.h`
- `WiFiClientSecure.h`
- `Preferences.h`

## Konfigurasi Sebelum Upload
Buka `network_config.h` lalu sesuaikan bagian atas:
```cpp
static const char* DEFAULT_WIFI_SSID     = "NAMA_WIFI_DEFAULT";
static const char* DEFAULT_WIFI_PASSWORD = "PASSWORD_WIFI_DEFAULT";
static const char* DEFAULT_SERVER_URL    = "http://192.168.1.100:3000";
static const char* DEVICE_API_KEY        = "smartbin-dev-key-2026";
```
Pastikan `DEVICE_API_KEY` sama persis dengan nilai di `Frontend/.env`.

## Contoh Integrasi ke File `.ino` Utama
```cpp
#include "network_config.h"

void setup() {
  Serial.begin(115200);

  // ... inisialisasi sensor HX711, ultrasonik, servo, & Safe OTA ...

  // Inisialisasi Wi-Fi dinamis (NVS + Fallback Captive Portal "SmartBin-Setup")
  networkConfigInit();
}

void loop() {
  // Non-blocking: pantau tombol BOOT (5 detik) & polling config tiap 20 detik
  networkConfigLoop();

  // Gunakan URL server dinamis dari NVS saat mengirim data sensor
  // String weighUrl = getActiveServerUrl() + "/api/weigh";
  // String heartbeatUrl = getActiveServerUrl() + "/api/heartbeat";

  // ... logika timbangan, pemilah servo, heartbeat, dan Safe OTA ...
}
```

## Mekanisme Fallback Offline
- Jika ESP32 gagal terhubung dalam ~20 detik saat boot, perangkat otomatis membuka Access Point **`SmartBin-Setup`** (timeout 180 detik).
- Saat perangkat sedang menyala, tahan tombol **`BOOT` (GPIO 0)** selama **5 detik** untuk memaksa masuk kembali ke Captive Portal **`SmartBin-Setup`**.
- Di portal tersebut, isi SSID, Password, dan Server URL baru → simpan → ESP32 menyimpan ke NVS (`smartbin_net`) lalu restart otomatis.
