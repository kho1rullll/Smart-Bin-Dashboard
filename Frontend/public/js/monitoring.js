/**
 * Monitoring Module
 * Live hardware status: ESP32, Load Cell HX711, Ultrasonic Bin Levels, Servo Sorter
 */

const MonitoringModule = {
  heartbeatTimer: null,
  lastHeartbeatTime: Date.now(),

  init() {
    this.bindEvents();
    this.loadDeviceState();
    this.startHeartbeatTicker();
  },

  bindEvents() {
    // Tare Load Cell Button
    const tareBtn = document.getElementById('btn-tare-scale');
    if (tareBtn) {
      tareBtn.addEventListener('click', async () => {
        try {
          tareBtn.disabled = true;
          tareBtn.innerHTML = '<span class="animate-spin inline-block mr-1">⟳</span> Men-tare...';
          const res = await fetch('/api/device/tare', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ device_id: 'ESP32-PESDEKU-01' })
          });
          const data = await res.json();
          if (data.success) {
            SoundFX.playSuccess();
            App.showToast('Sukses', 'Load Cell HX711 berhasil di-tare ke 0 gram.', 'success');
            this.updateScaleDisplay(0);
          }
        } catch (err) {
          App.showToast('Gagal', err.message, 'error');
        } finally {
          tareBtn.disabled = false;
          tareBtn.innerHTML = '<i data-lucide="scale" class="w-4 h-4"></i> Tare (0g)';
          if (window.lucide) lucide.createIcons();
        }
      });
    }

    // Empty Bins Button
    const emptyBinsBtn = document.getElementById('btn-empty-bins');
    if (emptyBinsBtn) {
      emptyBinsBtn.addEventListener('click', async () => {
        if (!confirm('Kosongkan penampungan bak Organik dan Anorganik sekarang?')) return;
        try {
          emptyBinsBtn.disabled = true;
          const res = await fetch('/api/device/empty-bin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ device_id: 'ESP32-PESDEKU-01' })
          });
          const data = await res.json();
          if (data.success) {
            SoundFX.playSuccess();
            App.showToast('Sukses', 'Bak tempat sampah berhasil dikosongkan.', 'success');
            this.updateBinLevels(0, 0);
          }
        } catch (err) {
          App.showToast('Gagal', err.message, 'error');
        } finally {
          emptyBinsBtn.disabled = false;
        }
      });
    }
  },

  async loadDeviceState() {
    try {
      const res = await fetch('/api/device/status?id=ESP32-PESDEKU-01');
      const data = await res.json();
      if (data.success && data.device) {
        this.updateDeviceUI(data.device);
      }
      this.loadLogs();
    } catch (err) {
      console.error('Failed to load device status:', err);
    }
  },

  async loadLogs() {
    try {
      const res = await fetch('/api/device/logs?limit=8');
      const data = await res.json();
      if (data.success && data.logs) {
        const container = document.getElementById('device-logs-list');
        if (container) {
          container.innerHTML = data.logs.map(log => {
            let color = 'text-slate-600';
            if (log.log_type === 'WARN') color = 'text-amber-600 font-semibold';
            if (log.log_type === 'ERROR') color = 'text-rose-600 font-semibold';
            if (log.log_type === 'WEIGH') color = 'text-emerald-700 font-medium';

            const time = new Date(log.created_at).toLocaleTimeString('id-ID');
            return `
              <div class="flex items-start gap-2 text-xs py-1.5 border-b border-slate-100 last:border-0 font-mono">
                <span class="text-slate-400 shrink-0">[${time}]</span>
                <span class="px-1.5 py-0.2 rounded text-[10px] bg-slate-100 text-slate-700 uppercase font-bold shrink-0">${log.log_type}</span>
                <span class="${color} break-all">${log.message}</span>
              </div>
            `;
          }).join('');
        }
      }
    } catch (err) {}
  },

  updateDeviceUI(device) {
    if (!device) return;
    this.lastHeartbeatTime = Date.now();

    // 1. ESP32 Connection Status
    const statusPill = document.getElementById('esp32-status-pill');
    const statusText = document.getElementById('esp32-status-text');
    const ipEl = document.getElementById('esp32-ip');
    const rssiEl = document.getElementById('esp32-rssi');
    const hx711StatusEl = document.getElementById('hx711-status-pill');

    if (device.status === 'online') {
      if (statusPill) statusPill.className = 'w-3 h-3 rounded-full bg-emerald-500 pulse-emerald';
      if (statusText) statusText.innerHTML = '<span class="text-emerald-700 font-bold">ONLINE (TERHUBUNG)</span>';
    } else {
      if (statusPill) statusPill.className = 'w-3 h-3 rounded-full bg-rose-500';
      if (statusText) statusText.innerHTML = '<span class="text-rose-600 font-bold">OFFLINE</span>';
    }

    if (ipEl) ipEl.textContent = device.ip_address || '192.168.1.105';
    if (rssiEl) {
      const rssi = device.wifi_rssi || -55;
      let quality = 'Bagus';
      if (rssi > -60) quality = 'Sangat Kuat';
      else if (rssi > -75) quality = 'Cukup';
      else quality = 'Lemah';
      rssiEl.textContent = `${rssi} dBm (${quality})`;
    }

    if (hx711StatusEl) {
      if (device.hx711_status === 'normal') {
        hx711StatusEl.className = 'px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800';
        hx711StatusEl.textContent = 'Normal & Siap';
      } else {
        hx711StatusEl.className = 'px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800';
        hx711StatusEl.textContent = 'Perlu Kalibrasi';
      }
    }

    // 2. Load Cell Scale Value
    this.updateScaleDisplay(device.current_weight_gram || 0);

    // 3. Bin Levels
    this.updateBinLevels(device.organic_bin_level || 0, device.anorganic_bin_level || 0);

    // 4. Servo Position
    this.updateServoGate(device.servo_angle || 0);
  },

  updateScaleDisplay(grams) {
    const valEl = document.getElementById('scale-weight-val');
    const kgEl = document.getElementById('scale-weight-kg');
    const gaugePath = document.getElementById('scale-gauge-fill');

    const formattedGrams = parseFloat(grams).toFixed(1);
    const formattedKg = (grams / 1000).toFixed(3);

    if (valEl) valEl.textContent = formattedGrams;
    if (kgEl) kgEl.textContent = `${formattedKg} kg`;

    // Circular gauge calculation (max 5000g)
    // Full circumference for r=70 is ~439.8
    if (gaugePath) {
      const maxGrams = 5000;
      const pct = Math.min(1, Math.max(0, grams / maxGrams));
      const circumference = 2 * Math.PI * 70; // ~439.8
      const offset = circumference * (1 - pct);
      gaugePath.style.strokeDashoffset = offset;

      // Color transition if heavy load
      if (pct > 0.8) {
        gaugePath.style.stroke = '#ea580c';
      } else {
        gaugePath.style.stroke = '#10b981';
      }
    }
  },

  updateBinLevels(organicPct, anorganicPct) {
    // Organik
    const orgFill = document.getElementById('bin-fill-org');
    const orgPctEl = document.getElementById('bin-pct-org');
    const orgStatusEl = document.getElementById('bin-status-org');

    const cleanOrg = Math.min(100, Math.max(0, Math.round(organicPct)));
    if (orgFill) orgFill.style.height = `${cleanOrg}%`;
    if (orgPctEl) orgPctEl.textContent = `${cleanOrg}%`;

    if (orgStatusEl) {
      if (cleanOrg >= 90) {
        orgStatusEl.className = 'text-xs font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700 animate-pulse';
        orgStatusEl.textContent = 'Penuh! Harap Kosongkan';
      } else if (cleanOrg >= 70) {
        orgStatusEl.className = 'text-xs font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700';
        orgStatusEl.textContent = 'Kapasitas Tinggi';
      } else {
        orgStatusEl.className = 'text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700';
        orgStatusEl.textContent = 'Kapasitas Aman';
      }
    }

    // Anorganik
    const anorgFill = document.getElementById('bin-fill-anorg');
    const anorgPctEl = document.getElementById('bin-pct-anorg');
    const anorgStatusEl = document.getElementById('bin-status-anorg');

    const cleanAnorg = Math.min(100, Math.max(0, Math.round(anorganicPct)));
    if (anorgFill) anorgFill.style.height = `${cleanAnorg}%`;
    if (anorgPctEl) anorgPctEl.textContent = `${cleanAnorg}%`;

    if (anorgStatusEl) {
      if (cleanAnorg >= 90) {
        anorgStatusEl.className = 'text-xs font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700 animate-pulse';
        anorgStatusEl.textContent = 'Penuh! Harap Kosongkan';
      } else if (cleanAnorg >= 70) {
        anorgStatusEl.className = 'text-xs font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700';
        anorgStatusEl.textContent = 'Kapasitas Tinggi';
      } else {
        anorgStatusEl.className = 'text-xs font-bold px-2 py-0.5 rounded bg-orange-100 text-orange-700';
        anorgStatusEl.textContent = 'Kapasitas Aman';
      }
    }

    // Warning alert sound if either bin exceeds 90%
    if (cleanOrg >= 90 || cleanAnorg >= 90) {
      SoundFX.playWarning();
    }
  },

  updateServoGate(angle) {
    const flap = document.getElementById('servo-gate-flap');
    const text = document.getElementById('servo-state-desc');
    const angleBadge = document.getElementById('servo-angle-badge');

    if (!flap) return;

    flap.classList.remove('servo-flap-neutral', 'servo-flap-organic', 'servo-flap-anorganic');

    if (angle < -15) {
      flap.classList.add('servo-flap-organic');
      if (text) text.innerHTML = '<span class="text-emerald-600 font-bold">Membuka Jalur: BAK ORGANIK (Kiri)</span>';
      if (angleBadge) angleBadge.textContent = `${angle}° (Organik)`;
    } else if (angle > 15) {
      flap.classList.add('servo-flap-anorganic');
      if (text) text.innerHTML = '<span class="text-orange-600 font-bold">Membuka Jalur: BAK ANORGANIK (Kanan)</span>';
      if (angleBadge) angleBadge.textContent = `+${angle}° (Anorganik)`;
    } else {
      flap.classList.add('servo-flap-neutral');
      if (text) text.innerHTML = '<span class="text-slate-500 font-medium">Posisi Netral (0° - Menunggu Sampah)</span>';
      if (angleBadge) angleBadge.textContent = '0° (Netral)';
    }
  },

  startHeartbeatTicker() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    const tickerEl = document.getElementById('esp32-last-seen');

    this.heartbeatTimer = setInterval(() => {
      if (tickerEl) {
        const sec = Math.floor((Date.now() - this.lastHeartbeatTime) / 1000);
        tickerEl.textContent = `${sec} detik lalu`;
      }
    }, 1000);
  }
};

window.MonitoringModule = MonitoringModule;
