/**
 * Dedicated IoT ESP32 Simulator Module
 * Virtual hardware console, manual telemetry injection, auto-traffic generator, and Serial Monitor
 */

const SimulatorModule = {
  autoTrafficInterval: null,
  isAutoTrafficRunning: false,
  virtualIp: '192.168.1.105',
  virtualRssi: -54,
  virtualPowerOnline: true,

  init() {
    this.bindEvents();
    this.logSerial('SYSTEM', 'Virtual ESP32 Smart Bin Firmware v2.4.0 Booted');
    this.logSerial('WiFi', 'Connected to PESDEKU_IoT (IP: 192.168.1.105, RSSI: -54 dBm)');
    this.logSerial('HX711', 'Load cell calibrated. Tare zero balance ready.');
  },

  bindEvents() {
    // Weight slider
    const weightSlider = document.getElementById('sim-weight-slider');
    const weightValText = document.getElementById('sim-weight-val-text');
    if (weightSlider && weightValText) {
      weightSlider.addEventListener('input', (e) => {
        weightValText.textContent = `${e.target.value} g`;
      });
    }

    // Quick weight presets
    document.querySelectorAll('.sim-weight-preset').forEach(btn => {
      btn.addEventListener('click', () => {
        const add = parseInt(btn.dataset.add);
        if (weightSlider) {
          weightSlider.value = add;
          if (weightValText) weightValText.textContent = `${add} g`;
        }
      });
    });

    // WiFi RSSI slider
    const rssiSlider = document.getElementById('sim-rssi-slider');
    const rssiValText = document.getElementById('sim-rssi-val-text');
    if (rssiSlider && rssiValText) {
      rssiSlider.addEventListener('input', (e) => {
        this.virtualRssi = parseInt(e.target.value);
        rssiValText.textContent = `${this.virtualRssi} dBm`;
      });
    }

    // Power toggle
    const powerToggle = document.getElementById('sim-power-toggle');
    if (powerToggle) {
      powerToggle.addEventListener('change', async (e) => {
        this.virtualPowerOnline = e.target.checked;
        const status = this.virtualPowerOnline ? 'online' : 'offline';
        this.logSerial('ESP32', `Device power changed to: ${status.toUpperCase()}`);

        await fetch('/api/device/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_id: 'ESP32-PESDEKU-01',
            status: status
          })
        });

        App.showToast('ESP32 Status', `Perangkat virtual ESP32 sekarang ${status.toUpperCase()}`, status === 'online' ? 'success' : 'warning');
      });
    }

    // Send single simulated weigh event
    const sendSimBtn = document.getElementById('btn-send-sim-weigh');
    if (sendSimBtn) {
      sendSimBtn.addEventListener('click', () => {
        this.triggerSingleWeighing();
      });
    }

    // Auto-Traffic generator toggle
    const autoTrafficBtn = document.getElementById('btn-toggle-auto-traffic');
    if (autoTrafficBtn) {
      autoTrafficBtn.addEventListener('click', () => {
        this.toggleAutoTraffic();
      });
    }

    // Clear Serial Monitor
    const clearSerialBtn = document.getElementById('btn-clear-serial');
    if (clearSerialBtn) {
      clearSerialBtn.addEventListener('click', () => {
        const terminal = document.getElementById('simulator-serial-terminal');
        if (terminal) terminal.innerHTML = '';
        this.logSerial('CONSOLE', 'Serial Monitor dibersihkan.');
      });
    }
  },

  async triggerSingleWeighing() {
    if (!this.virtualPowerOnline) {
      App.showToast('ESP32 Offline', 'ESP32 dalam keadaan offline. Aktifkan daya terlebih dahulu.', 'error');
      this.logSerial('ERROR', 'Gagal mengirim data: ESP32 offline');
      return;
    }

    const weightSlider = document.getElementById('sim-weight-slider');
    const catRadios = document.getElementsByName('sim-category');
    let selectedCat = 'Organik';
    for (const r of catRadios) {
      if (r.checked) selectedCat = r.value;
    }

    const customNameInput = document.getElementById('sim-item-name');
    let itemName = customNameInput ? customNameInput.value.trim() : '';
    if (!itemName) {
      itemName = selectedCat === 'Organik' ? 'Simulasi Sampah Organik (Sisa Makanan)' : 'Simulasi Sampah Anorganik (Botol / Plastik)';
    }

    const weightGram = weightSlider ? parseFloat(weightSlider.value) : 180;
    const orgLevelSlider = document.getElementById('sim-org-bin-slider');
    const anorgLevelSlider = document.getElementById('sim-anorg-bin-slider');

    const orgLevel = orgLevelSlider ? parseFloat(orgLevelSlider.value) : undefined;
    const anorgLevel = anorgLevelSlider ? parseFloat(anorgLevelSlider.value) : undefined;

    this.logSerial('HX711', `Beban terdeteksi di Load Cell: ${weightGram} gram`);
    this.logSerial('SENSOR', `Klasifikasi otomatis: ${selectedCat.toUpperCase()} (${itemName})`);
    this.logSerial('SERVO', `Menggerakkan servo pemilah ke sudut ${selectedCat === 'Organik' ? '-45° (Bak Kiri)' : '+45° (Bak Kanan)'}`);
    this.logSerial('HTTP', `Mengirim POST /api/weigh [is_simulated=1] ...`);

    try {
      const res = await fetch('/api/weigh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: 'ESP32-PESDEKU-01',
          category: selectedCat,
          item_name: itemName,
          weight_gram: weightGram,
          bin_level_organic: orgLevel,
          bin_level_anorganic: anorgLevel,
          is_simulated: 1, // SIMULATED
          classification_confidence: 97.8
        })
      });

      const data = await res.json();
      if (data.success) {
        SoundFX.playSuccess();
        this.logSerial('HTTP', `HTTP 201 Created: ID ${data.transaction.id} tersimpan.`);
        App.showToast('Simulasi Berhasil', `Data simulasi [${selectedCat}] ${weightGram}g terkirim.`, 'success');
      } else {
        this.logSerial('HTTP', `HTTP Error: ${data.error}`);
      }
    } catch (err) {
      this.logSerial('ERROR', `Network failure: ${err.message}`);
    }
  },

  toggleAutoTraffic() {
    const btn = document.getElementById('btn-toggle-auto-traffic');
    const statusPill = document.getElementById('sim-auto-status-pill');

    if (this.isAutoTrafficRunning) {
      clearInterval(this.autoTrafficInterval);
      this.isAutoTrafficRunning = false;
      if (btn) {
        btn.innerHTML = '<i data-lucide="play" class="w-4 h-4"></i> Mulai Auto-Simulasi';
        btn.className = 'w-full py-2.5 px-4 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center justify-center gap-2 transition';
      }
      if (statusPill) {
        statusPill.className = 'px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600';
        statusPill.textContent = 'Nonaktif';
      }
      this.logSerial('SYSTEM', 'Auto-Traffic Simulation dihentikan.');
      App.showToast('Auto-Simulasi', 'Simulasi otomatis dihentikan.', 'info');
    } else {
      this.isAutoTrafficRunning = true;
      if (btn) {
        btn.innerHTML = '<i data-lucide="square" class="w-4 h-4"></i> Hentikan Auto-Simulasi';
        btn.className = 'w-full py-2.5 px-4 rounded-xl font-bold text-sm bg-rose-600 hover:bg-rose-700 text-white shadow-md flex items-center justify-center gap-2 transition';
      }
      if (statusPill) {
        statusPill.className = 'px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 animate-pulse';
        statusPill.textContent = 'Aktif (Tiap 12 Detik)';
      }
      this.logSerial('SYSTEM', 'Auto-Traffic Simulation AKTIF: Menimbang otomatis setiap 12 detik...');
      App.showToast('Auto-Simulasi Aktif', 'Data simulasi akan otomatis masuk setiap 12 detik.', 'success');

      // Trigger one immediately
      this.triggerRandomSimulatedWeigh();

      // Schedule periodic deposits
      this.autoTrafficInterval = setInterval(() => {
        this.triggerRandomSimulatedWeigh();
      }, 12000);
    }
    if (window.lucide) lucide.createIcons();
  },

  async triggerRandomSimulatedWeigh() {
    if (!this.virtualPowerOnline) return;

    const randomItems = [
      { cat: 'Organik', name: 'Sisa Nasi & Sayur Bungkus', minW: 180, maxW: 420 },
      { cat: 'Organik', name: 'Kulit Jeruk & Buah Apel', minW: 110, maxW: 240 },
      { cat: 'Organik', name: 'Ampas Kopi Seduh', minW: 140, maxW: 310 },
      { cat: 'Anorganik', name: 'Botol Air Mineral PET 600ml', minW: 25, maxW: 35 },
      { cat: 'Anorganik', name: 'Kardus Box Snack', minW: 80, maxW: 160 },
      { cat: 'Anorganik', name: 'Kaleng Minuman Soda Bekas', minW: 45, maxW: 70 },
      { cat: 'Anorganik', name: 'Kantong Plastik Kresek', minW: 10, maxW: 20 }
    ];

    const pick = randomItems[Math.floor(Math.random() * randomItems.length)];
    const weight = Math.floor(Math.random() * (pick.maxW - pick.minW + 1)) + pick.minW;

    this.logSerial('AUTO', `Mendeteksi sampah otomatis: [${pick.cat}] ${pick.name} (${weight}g)`);

    try {
      await fetch('/api/weigh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: 'ESP32-PESDEKU-01',
          category: pick.cat,
          item_name: pick.name,
          weight_gram: weight,
          is_simulated: 1,
          classification_confidence: 98.4
        })
      });
      SoundFX.playSuccess();
      this.logSerial('HTTP', `Auto-deposit berhasil tercatat ke database.`);
    } catch (err) {
      this.logSerial('ERROR', `Auto-deposit gagal: ${err.message}`);
    }
  },

  logSerial(tag, msg) {
    const terminal = document.getElementById('simulator-serial-terminal');
    if (!terminal) return;

    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');

    let tagColor = 'text-emerald-400';
    if (tag === 'ERROR') tagColor = 'text-rose-400 font-bold';
    if (tag === 'HTTP') tagColor = 'text-cyan-400';
    if (tag === 'SERVO') tagColor = 'text-amber-400';
    if (tag === 'AUTO') tagColor = 'text-purple-400';

    const line = document.createElement('div');
    line.className = 'py-0.5 leading-relaxed';
    line.innerHTML = `
      <span class="text-slate-500">[${timeStr}]</span>
      <span class="${tagColor} font-semibold">[${tag}]</span>
      <span class="text-slate-200">${msg}</span>
    `;

    terminal.appendChild(line);
    terminal.scrollTop = terminal.scrollHeight;
  }
};

window.SimulatorModule = SimulatorModule;
