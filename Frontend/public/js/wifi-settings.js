/**
 * Wi-Fi & Server Dynamic Configuration Module
 * Mengelola form pengiriman kredensial Wi-Fi & Server URL ke antrean SQLite
 * untuk diambil oleh ESP32 melalui polling aman (X-Device-Key).
 */

const WifiSettingsModule = {
  isSubmitting: false,

  init() {
    this.bindEvents();
    this.loadStatus();
  },

  bindEvents() {
    const form = document.getElementById('wifi-config-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleSubmit();
      });
    }

    const togglePwdBtn = document.getElementById('btn-toggle-wifi-password');
    if (togglePwdBtn) {
      togglePwdBtn.addEventListener('click', () => {
        const pwdInput = document.getElementById('wifi-input-password');
        if (!pwdInput) return;

        const isHidden = pwdInput.type === 'password';
        pwdInput.type = isHidden ? 'text' : 'password';
        togglePwdBtn.innerHTML = isHidden
          ? '<i data-lucide="eye-off" class="w-4 h-4"></i>'
          : '<i data-lucide="eye" class="w-4 h-4"></i>';
        if (window.lucide) lucide.createIcons();
      });
    }

    const refreshBtn = document.getElementById('btn-refresh-wifi-config');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        this.loadStatus(true);
      });
    }
  },

  async loadStatus(showToastOnSuccess = false) {
    try {
      const res = await fetch('/api/wifi-config');
      const data = await res.json();
      if (data.success) {
        this.renderConfig(data.config);
        if (showToastOnSuccess && window.App) {
          App.showToast('Status Diperbarui', 'Status konfigurasi Wi-Fi terbaru berhasil dimuat.', 'info');
        }
      }
    } catch (err) {
      console.error('[WifiSettings] Gagal memuat status:', err);
      if (showToastOnSuccess && window.App) {
        App.showToast('Gagal', 'Tidak dapat memuat status konfigurasi Wi-Fi.', 'error');
      }
    }
  },

  renderConfig(config) {
    const badgeEl = document.getElementById('wifi-status-badge');
    const ssidEl = document.getElementById('wifi-status-ssid');
    const passwordEl = document.getElementById('wifi-status-password');
    const serverUrlEl = document.getElementById('wifi-status-server-url');
    const updatedAtEl = document.getElementById('wifi-status-updated-at');
    const messageBoxEl = document.getElementById('wifi-status-message-box');
    const messageEl = document.getElementById('wifi-status-message');

    if (!badgeEl || !ssidEl) return;

    if (!config) {
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200 w-fit';
      badgeEl.innerHTML = '<i data-lucide="clock" class="w-3.5 h-3.5"></i><span>Belum Ada Konfigurasi</span>';
      ssidEl.textContent = '-';
      if (passwordEl) passwordEl.textContent = '-';
      if (serverUrlEl) serverUrlEl.textContent = '-';
      if (updatedAtEl) updatedAtEl.textContent = '-';
      if (messageBoxEl) messageBoxEl.classList.add('hidden');
      if (window.lucide) lucide.createIcons();
      return;
    }

    // Status badge styling
    if (config.status === 'pending') {
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 w-fit';
      badgeEl.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i><span>Menunggu Sinkronisasi ESP32</span>';
    } else if (config.status === 'applied') {
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 w-fit';
      badgeEl.innerHTML = '<i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i><span>Berhasil Diterapkan</span>';
    } else if (config.status === 'failed') {
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300 w-fit';
      badgeEl.innerHTML = '<i data-lucide="x-circle" class="w-3.5 h-3.5"></i><span>Gagal</span>';
    } else {
      badgeEl.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200 w-fit';
      badgeEl.textContent = String(config.status);
    }

    ssidEl.textContent = config.ssid || '-';

    if (passwordEl) {
      passwordEl.textContent = config.has_password
        ? 'Tersimpan (tersembunyi)'
        : 'Tanpa Password (Open)';
    }

    if (serverUrlEl) {
      serverUrlEl.textContent = config.server_url || 'Tetap (URL perangkat)';
    }

    if (updatedAtEl) {
      const timestamp = config.applied_at || config.created_at;
      updatedAtEl.textContent = timestamp ? `${timestamp} WIB` : '-';
    }

    if (messageBoxEl && messageEl) {
      if (config.status_message) {
        messageEl.textContent = config.status_message;
        messageBoxEl.classList.remove('hidden');
      } else {
        messageBoxEl.classList.add('hidden');
      }
    }

    if (window.lucide) lucide.createIcons();
  },

  setLoading(loading) {
    this.isSubmitting = loading;
    const submitBtn = document.getElementById('btn-submit-wifi-config');
    if (!submitBtn) return;

    submitBtn.disabled = loading;
    if (loading) {
      submitBtn.innerHTML = '<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin"></i><span>Mengirim...</span>';
    } else {
      submitBtn.innerHTML = '<i data-lucide="send" class="w-3.5 h-3.5"></i><span>Simpan &amp; Kirim ke Perangkat</span>';
    }
    if (window.lucide) lucide.createIcons();
  },

  showFeedback(type, message) {
    const box = document.getElementById('wifi-form-feedback');
    if (!box) return;

    let styleClass = 'bg-emerald-50 border-emerald-200 text-emerald-800';
    let icon = 'check-circle-2';
    if (type === 'error') {
      styleClass = 'bg-rose-50 border-rose-200 text-rose-800';
      icon = 'x-circle';
    } else if (type === 'warning') {
      styleClass = 'bg-amber-50 border-amber-200 text-amber-800';
      icon = 'alert-triangle';
    }

    box.className = `mb-4 p-3 rounded-xl text-xs font-semibold border flex items-start gap-2 ${styleClass}`;
    box.innerHTML = '';

    const iconEl = document.createElement('i');
    iconEl.setAttribute('data-lucide', icon);
    iconEl.className = 'w-4 h-4 shrink-0 mt-0.5';

    const textEl = document.createElement('span');
    textEl.textContent = message;

    box.appendChild(iconEl);
    box.appendChild(textEl);
    box.classList.remove('hidden');

    if (window.lucide) lucide.createIcons();
  },

  hideFeedback() {
    const box = document.getElementById('wifi-form-feedback');
    if (box) box.classList.add('hidden');
  },

  async handleSubmit() {
    if (this.isSubmitting) return;

    const ssidInput = document.getElementById('wifi-input-ssid');
    const passwordInput = document.getElementById('wifi-input-password');
    const serverUrlInput = document.getElementById('wifi-input-server-url');

    const ssid = ssidInput ? ssidInput.value.trim() : '';
    const password = passwordInput ? passwordInput.value : '';
    const serverUrl = serverUrlInput ? serverUrlInput.value.trim() : '';

    this.hideFeedback();

    if (!ssid) {
      this.showFeedback('warning', 'Nama Wi-Fi (SSID) wajib diisi.');
      if (ssidInput) ssidInput.focus();
      return;
    }

    if (serverUrl && !/^https?:\/\/.+/i.test(serverUrl)) {
      this.showFeedback('warning', 'Server URL harus dimulai dengan http:// atau https:// (atau kosongkan).');
      if (serverUrlInput) serverUrlInput.focus();
      return;
    }

    this.setLoading(true);
    try {
      const res = await fetch('/api/wifi-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ssid,
          password,
          server_url: serverUrl || null
        })
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        const errMsg = data.error || 'Gagal menyimpan konfigurasi Wi-Fi.';
        this.showFeedback('error', errMsg);
        if (window.App) App.showToast('Gagal', errMsg, 'error');
        return;
      }

      this.renderConfig(data.config);
      this.showFeedback('success', 'Konfigurasi berhasil disimpan dan siap diambil oleh ESP32 saat polling berikutnya.');

      // Kosongkan field password setelah berhasil dikirim
      if (passwordInput) {
        passwordInput.value = '';
        passwordInput.type = 'password';
        const togglePwdBtn = document.getElementById('btn-toggle-wifi-password');
        if (togglePwdBtn) togglePwdBtn.innerHTML = '<i data-lucide="eye" class="w-4 h-4"></i>';
      }

      if (window.SoundFX) SoundFX.playSuccess();
      if (window.App) App.showToast('Konfigurasi Terkirim', `SSID "${data.config.ssid}" menunggu sinkronisasi ESP32.`, 'success');
    } catch (err) {
      const errMsg = 'Gagal menghubungi server: ' + err.message;
      this.showFeedback('error', errMsg);
      if (window.App) App.showToast('Gagal', errMsg, 'error');
    } finally {
      this.setLoading(false);
    }
  }
};

window.WifiSettingsModule = WifiSettingsModule;
