#ifndef NETWORK_CONFIG_H
#define NETWORK_CONFIG_H

/*
  ==============================================================
  SMART BIN OB PESDEKU - Modular Network Config (ESP32)
  Fitur:
  1. Penyimpanan permanen Wi-Fi & Server URL di NVS (Preferences.h)
  2. Fallback Captive Portal "SmartBin-Setup" (WiFiManager by tzapu)
  3. Tombol Reset Wi-Fi manual non-blocking (BOOT / GPIO 0 tahan 5 detik)
  4. Polling remote config non-blocking tiap 20 detik (X-Device-Key)
  5. Mendukung endpoint HTTP maupun HTTPS (Cloudflare Tunnel / RPi 5)
  ==============================================================
*/

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFiManager.h>
#include <ArduinoJson.h>

// ====== 1. KONFIGURASI DEFAULT FALLBACK (UBAH SESUAI KEBUTUHAN) ======
// Dipakai hanya saat boot pertama ketika NVS "smartbin_net" masih kosong.
static const char* DEFAULT_WIFI_SSID     = "NAMA_WIFI_DEFAULT";
static const char* DEFAULT_WIFI_PASSWORD = "PASSWORD_WIFI_DEFAULT";
static const char* DEFAULT_SERVER_URL    = "http://192.168.1.100:3000";

// Shared secret HARUS sama dengan DEVICE_API_KEY di Frontend/.env (server Node.js)
static const char* DEVICE_API_KEY        = "smartbin-dev-key-2026";

// ====== 2. KONSTANTA NVS, PORTAL, TOMBOL, & POLLING ======
static const char* NET_PREFS_NAMESPACE        = "smartbin_net";
static const char* NET_PORTAL_AP_NAME         = "SmartBin-Setup";
static const uint16_t NET_PORTAL_TIMEOUT_SEC  = 180;
static const uint32_t NET_CONNECT_TIMEOUT_MS  = 20000;
static const int NET_RESET_BTN_PIN            = 0;     // Tombol BOOT bawaan ESP32
static const uint32_t NET_RESET_HOLD_MS       = 5000;  // Tahan 5 detik untuk paksa Captive Portal
static const uint32_t NET_POLL_INTERVAL_MS    = 20000; // Polling tiap 20 detik
static const uint32_t NET_HTTP_TIMEOUT_MS     = 8000;

// ====== 3. STATE INTERNAL MODUL ======
namespace SmartBinNet {
  static Preferences prefs;
  static String currentSsid;
  static String currentPassword;
  static String currentServerUrl;

  static unsigned long lastPollMs = 0;
  static unsigned long resetBtnPressStartMs = 0;
  static bool resetBtnPressed = false;
  static bool portalSaveTriggered = false;

  static String normalizeServerUrl(const String& url) {
    String clean = url;
    clean.trim();
    while (clean.endsWith("/")) {
      clean.remove(clean.length() - 1);
    }
    return clean;
  }

  static void saveConfigCallback() {
    portalSaveTriggered = true;
  }

  // Muat kredensial dari NVS; fallback ke default jika NVS kosong
  static void loadNetworkConfig() {
    prefs.begin(NET_PREFS_NAMESPACE, true); // read-only
    currentSsid      = prefs.getString("ssid", "");
    currentPassword  = prefs.getString("password", "");
    currentServerUrl = prefs.getString("server_url", "");
    prefs.end();

    if (currentSsid.length() == 0) {
      Serial.println("[NET] NVS kosong, menggunakan kredensial default fallback.");
      currentSsid      = String(DEFAULT_WIFI_SSID);
      currentPassword  = String(DEFAULT_WIFI_PASSWORD);
    }

    if (currentServerUrl.length() == 0) {
      currentServerUrl = normalizeServerUrl(String(DEFAULT_SERVER_URL));
    } else {
      currentServerUrl = normalizeServerUrl(currentServerUrl);
    }

    Serial.printf("[NET] Konfigurasi aktif -> SSID: %s | Server: %s\n",
                  currentSsid.c_str(), currentServerUrl.c_str());
  }

  // Simpan kredensial ke NVS. Jika serverUrl kosong, pertahankan URL lama.
  static bool saveNetworkConfig(const String& ssid, const String& password, const String& serverUrl) {
    if (ssid.length() == 0) {
      Serial.println("[NET] Gagal simpan NVS: SSID kosong.");
      return false;
    }

    String cleanUrl = normalizeServerUrl(serverUrl);
    String urlToStore = (cleanUrl.length() > 0) ? cleanUrl : currentServerUrl;

    prefs.begin(NET_PREFS_NAMESPACE, false); // read-write
    prefs.putString("ssid", ssid);
    prefs.putString("password", password);
    if (urlToStore.length() > 0) {
      prefs.putString("server_url", urlToStore);
    }
    prefs.end();

    currentSsid      = ssid;
    currentPassword  = password;
    currentServerUrl = urlToStore;

    Serial.printf("[NET] Disimpan ke NVS -> SSID: %s | Server: %s\n",
                  currentSsid.c_str(), currentServerUrl.c_str());
    return true;
  }

  // Coba sambungkan ke Wi-Fi dari NVS maksimal ~20 detik
  static bool connectFromNVS() {
    if (currentSsid.length() == 0) {
      Serial.println("[NET] SSID tidak tersedia.");
      return false;
    }

    WiFi.mode(WIFI_STA);
    WiFi.disconnect(true);
    delay(100);

    Serial.printf("[NET] Menghubungkan ke Wi-Fi \"%s\"...\n", currentSsid.c_str());
    if (currentPassword.length() > 0) {
      WiFi.begin(currentSsid.c_str(), currentPassword.c_str());
    } else {
      WiFi.begin(currentSsid.c_str()); // Open Wi-Fi
    }

    unsigned long startMs = millis();
    while (WiFi.status() != WL_CONNECTED && (millis() - startMs) < NET_CONNECT_TIMEOUT_MS) {
      delay(500);
      Serial.print(".");
    }
    Serial.println();

    if (WiFi.status() == WL_CONNECTED) {
      Serial.print("[NET] Wi-Fi terhubung! IP: ");
      Serial.println(WiFi.localIP());
      return true;
    }

    Serial.println("[NET] Gagal terhubung ke Wi-Fi dari NVS.");
    return false;
  }

  // Buka Captive Portal WiFiManager "SmartBin-Setup" (timeout 180 detik)
  static void startCaptivePortal(const char* reason) {
    Serial.printf("[NET] Membuka Captive Portal \"%s\" (Alasan: %s)\n",
                  NET_PORTAL_AP_NAME, reason);

    portalSaveTriggered = false;

    WiFiManager wm;
    wm.setConfigPortalTimeout(NET_PORTAL_TIMEOUT_SEC);
    wm.setSaveConfigCallback(saveConfigCallback);
    wm.setTitle("Smart Bin Wi-Fi Setup");

    char serverUrlBuf[128];
    currentServerUrl.toCharArray(serverUrlBuf, sizeof(serverUrlBuf));
    WiFiManagerParameter customServerUrl(
      "server_url",
      "Server URL (contoh: https://smartbin.domain.com)",
      serverUrlBuf,
      sizeof(serverUrlBuf)
    );
    wm.addParameter(&customServerUrl);

    // startConfigPortal() akan memblokir sampai user menyimpan atau timeout 180 detik
    bool connected = wm.startConfigPortal(NET_PORTAL_AP_NAME);

    if (portalSaveTriggered || connected) {
      String newSsid = wm.getWiFiSSID();
      String newPass = wm.getWiFiPass();
      String newUrl  = String(customServerUrl.getValue());

      if (newSsid.length() > 0) {
        saveNetworkConfig(newSsid, newPass, newUrl);
        Serial.println("[NET] Konfigurasi dari Captive Portal disimpan. Restarting...");
        delay(500);
        ESP.restart();
      } else {
        Serial.println("[NET] Captive Portal selesai tanpa SSID baru.");
      }
    } else {
      Serial.println("[NET] Captive Portal timeout (180s). Lanjut berjalan dalam mode offline.");
    }
  }

  // Helper mulai HTTP/HTTPS client sesuai skema URL
  static bool beginHttpRequest(HTTPClient& http, WiFiClient& plainClient, WiFiClientSecure& secureClient, const String& url) {
    http.setTimeout(NET_HTTP_TIMEOUT_MS);
    if (url.startsWith("https://")) {
      // Catatan produksi: ganti setInsecure() dengan setCACert() jika ingin verifikasi sertifikat penuh
      secureClient.setInsecure();
      return http.begin(secureClient, url);
    }
    return http.begin(plainClient, url);
  }

  // Kirim konfirmasi ACK ke server setelah menulis ke NVS
  static bool sendConfigAck(int configId, const char* status, const char* message) {
    if (WiFi.status() != WL_CONNECTED || currentServerUrl.length() == 0) {
      return false;
    }

    String ackUrl = currentServerUrl + "/api/device-config/ack";
    HTTPClient http;
    WiFiClient plainClient;
    WiFiClientSecure secureClient;

    if (!beginHttpRequest(http, plainClient, secureClient, ackUrl)) {
      Serial.println("[NET] Gagal inisialisasi request ACK.");
      return false;
    }

    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Key", DEVICE_API_KEY);

#if ARDUINOJSON_VERSION_MAJOR >= 7
    JsonDocument doc;
#else
    StaticJsonDocument<256> doc;
#endif
    doc["id"] = configId;
    doc["status"] = status;
    doc["message"] = message;

    String payload;
    serializeJson(doc, payload);

    int httpCode = http.POST(payload);
    Serial.printf("[NET] POST ACK #%d -> HTTP %d\n", configId, httpCode);
    http.end();

    return (httpCode >= 200 && httpCode < 300);
  }

  // Cek pembaruan konfigurasi jaringan dari server (GET /api/device-config)
  static void pollDeviceConfig() {
    if (WiFi.status() != WL_CONNECTED || currentServerUrl.length() == 0) {
      return;
    }

    String pollUrl = currentServerUrl + "/api/device-config";
    HTTPClient http;
    WiFiClient plainClient;
    WiFiClientSecure secureClient;

    if (!beginHttpRequest(http, plainClient, secureClient, pollUrl)) {
      Serial.println("[NET] Gagal inisialisasi polling device-config.");
      return;
    }

    http.addHeader("X-Device-Key", DEVICE_API_KEY);
    int httpCode = http.GET();

    if (httpCode != HTTP_CODE_OK) {
      if (httpCode > 0) {
        Serial.printf("[NET] Polling config gagal: HTTP %d\n", httpCode);
      } else {
        Serial.printf("[NET] Polling config error koneksi: %s\n", http.errorToString(httpCode).c_str());
      }
      http.end();
      return;
    }

    String response = http.getString();
    http.end();

#if ARDUINOJSON_VERSION_MAJOR >= 7
    JsonDocument doc;
#else
    DynamicJsonDocument doc(768);
#endif
    DeserializationError err = deserializeJson(doc, response);
    if (err) {
      Serial.printf("[NET] Gagal parse JSON config: %s\n", err.c_str());
      return;
    }

    bool hasUpdate = doc["has_update"] | false;
    if (!hasUpdate) {
      return;
    }

    int configId      = doc["id"] | 0;
    String newSsid    = String((const char*)(doc["ssid"] | ""));
    String newPass    = String((const char*)(doc["password"] | ""));
    String newUrl     = String((const char*)(doc["server_url"] | ""));

    Serial.printf("[NET] Pembaruan diterima! ID=%d | SSID=%s\n", configId, newSsid.c_str());

    if (newSsid.length() == 0) {
      sendConfigAck(configId, "failed", "SSID kosong dari server");
      return;
    }

    bool saved = saveNetworkConfig(newSsid, newPass, newUrl);
    if (saved) {
      sendConfigAck(configId, "applied", "Saved to NVS, rebooting");
      delay(500); // Beri jeda singkat agar HTTP ACK tuntas terkirim
      ESP.restart();
    } else {
      sendConfigAck(configId, "failed", "Failed writing to NVS");
    }
  }

  // Pantau tombol BOOT (GPIO 0) secara non-blocking selama 5 detik
  static void checkResetButton() {
    bool isLow = (digitalRead(NET_RESET_BTN_PIN) == LOW);

    if (isLow) {
      if (!resetBtnPressed) {
        resetBtnPressed = true;
        resetBtnPressStartMs = millis();
        Serial.println("[NET] Tombol BOOT ditekan, tahan 5 detik untuk reset Wi-Fi...");
      } else if ((millis() - resetBtnPressStartMs) >= NET_RESET_HOLD_MS) {
        resetBtnPressed = false;
        startCaptivePortal("Tombol BOOT ditahan 5 detik");
      }
    } else {
      resetBtnPressed = false;
    }
  }
} // namespace SmartBinNet

// ====== 4. API PUBLIK UNTUK FILE .ino UTAMA ======

/**
 * Panggil sekali di dalam setup().
 * Memuat konfigurasi dari NVS, mencoba konek ~20 detik,
 * dan otomatis membuka Captive Portal "SmartBin-Setup" jika gagal.
 */
inline void networkConfigInit() {
  pinMode(NET_RESET_BTN_PIN, INPUT_PULLUP);
  SmartBinNet::loadNetworkConfig();

  if (!SmartBinNet::connectFromNVS()) {
    SmartBinNet::startCaptivePortal("Gagal koneksi Wi-Fi saat boot");
  }

  SmartBinNet::lastPollMs = millis();
}

/**
 * Panggil berulang di dalam loop() (non-blocking, tanpa delay).
 * Menangani tombol BOOT 5 detik dan polling /api/device-config tiap 20 detik.
 */
inline void networkConfigLoop() {
  SmartBinNet::checkResetButton();

  unsigned long now = millis();
  if ((now - SmartBinNet::lastPollMs) >= NET_POLL_INTERVAL_MS) {
    SmartBinNet::lastPollMs = now;
    SmartBinNet::pollDeviceConfig();
  }
}

/**
 * Ambil Server URL aktif yang tersimpan di NVS (tanpa trailing slash).
 * Gunakan fungsi ini untuk mengirim /api/weigh, /api/heartbeat, dll.
 */
inline String getActiveServerUrl() {
  return SmartBinNet::currentServerUrl;
}

#endif // NETWORK_CONFIG_H
