/**
 * Settings & Calibration Module
 * Sensor calibration, alarm thresholds, sound preferences, and database tools
 */

const SettingsModule = {
  init() {
    this.bindEvents();
    this.loadCurrentSettings();
  },

  bindEvents() {
    // Sound toggle in settings
    const soundToggle = document.getElementById('settings-sound-toggle');
    if (soundToggle) {
      soundToggle.checked = SoundFX.enabled;
      soundToggle.addEventListener('change', (e) => {
        SoundFX.toggleSound(e.target.checked);
        App.showToast('Audio', `Efek suara ${e.target.checked ? 'diaktifkan' : 'dinonaktifkan'}.`, 'info');
      });
    }

    // Test sound button
    const testSoundBtn = document.getElementById('btn-test-sound');
    if (testSoundBtn) {
      testSoundBtn.addEventListener('click', () => {
        SoundFX.playSuccess();
      });
    }

    // Save calibration factor
    const saveCalibBtn = document.getElementById('btn-save-calibration');
    if (saveCalibBtn) {
      saveCalibBtn.addEventListener('click', async () => {
        const factor = parseFloat(document.getElementById('setting-calib-factor').value);
        if (isNaN(factor) || factor <= 0) {
          App.showToast('Peringatan', 'Faktor kalibrasi harus berupa angka positif.', 'warning');
          return;
        }

        try {
          await fetch('/api/device/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              device_id: 'ESP32-PESDEKU-01',
              hx711_calibration_factor: factor,
              hx711_status: 'normal'
            })
          });

          SoundFX.playSuccess();
          App.showToast('Tersimpan', `Faktor kalibrasi HX711 (${factor}) berhasil disimpan.`, 'success');
        } catch (err) {
          App.showToast('Gagal', err.message, 'error');
        }
      });
    }

    // Clear simulated data button
    const clearSimBtn = document.getElementById('btn-clear-simulated-data');
    if (clearSimBtn) {
      clearSimBtn.addEventListener('click', async () => {
        if (!confirm('Hapus semua riwayat transaksi yang berasal dari DATA SIMULASI? Data asli ESP32 akan tetap tersimpan aman.')) return;

        try {
          const res = await fetch('/api/settings/clear-data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'simulated' })
          });
          const data = await res.json();
          if (data.success) {
            SoundFX.playSuccess();
            App.showToast('Sukses', 'Data simulasi berhasil dibersihkan.', 'success');
            if (window.HistoryModule) window.HistoryModule.loadTableData();
            if (window.DashboardModule) window.DashboardModule.loadData();
          }
        } catch (err) {
          App.showToast('Gagal', err.message, 'error');
        }
      });
    }

    // Reset demo data button
    const resetDemoBtn = document.getElementById('btn-reset-demo-data');
    if (resetDemoBtn) {
      resetDemoBtn.addEventListener('click', async () => {
        if (!confirm('Muat ulang dataset demo komprehensif? Tindakan ini akan memperbarui riwayat penimbangan dengan 15 sampel realistik.')) return;

        try {
          const res = await fetch('/api/settings/reset-demo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
          });
          const data = await res.json();
          if (data.success) {
            SoundFX.playSuccess();
            App.showToast('Sukses', 'Dataset demo komprehensif berhasil dimuat.', 'success');
            if (window.HistoryModule) window.HistoryModule.loadTableData();
            if (window.DashboardModule) window.DashboardModule.loadData();
            if (window.MonitoringModule) window.MonitoringModule.loadDeviceState();
          }
        } catch (err) {
          App.showToast('Gagal', err.message, 'error');
        }
      });
    }

    // Clear all history
    const clearAllBtn = document.getElementById('btn-clear-all-data');
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', async () => {
        if (!confirm('PERINGATAN: Hapus SEMUA riwayat penimbangan (baik simulasi maupun real ESP32)?')) return;

        try {
          const res = await fetch('/api/settings/clear-data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'all' })
          });
          const data = await res.json();
          if (data.success) {
            SoundFX.playSuccess();
            App.showToast('Sukses', 'Semua riwayat berhasil dikosongkan.', 'info');
            if (window.HistoryModule) window.HistoryModule.loadTableData();
            if (window.DashboardModule) window.DashboardModule.loadData();
          }
        } catch (err) {
          App.showToast('Gagal', err.message, 'error');
        }
      });
    }
  },

  async loadCurrentSettings() {
    try {
      const res = await fetch('/api/device/status?id=ESP32-PESDEKU-01');
      const data = await res.json();
      if (data.success && data.device) {
        const factorInput = document.getElementById('setting-calib-factor');
        if (factorInput && data.device.hx711_calibration_factor) {
          factorInput.value = data.device.hx711_calibration_factor;
        }
      }
    } catch (e) {}
  }
};

window.SettingsModule = SettingsModule;
