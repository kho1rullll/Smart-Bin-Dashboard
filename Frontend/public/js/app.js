/**
 * Main Application Controller
 * SPA Navigation, WebSocket Lifecycle, Toast Notifications, and Global Events
 */

const App = {
  currentTab: 'dashboard',
  ws: null,
  wsReconnectTimer: null,

  init() {
    this.initNavigation();
    this.initWebSocket();
    this.initClock();
    this.initGlobalSoundButton();

    // Initialize modules
    if (window.DashboardModule) DashboardModule.init();
    if (window.MonitoringModule) MonitoringModule.init();
    if (window.Simulasi3DModule) Simulasi3DModule.init();
    if (window.DetectionModule) DetectionModule.init();
    if (window.HistoryModule) HistoryModule.init();
    if (window.SimulatorModule) SimulatorModule.init();
    if (window.ApiDocsModule) ApiDocsModule.init();
    if (window.WifiSettingsModule) WifiSettingsModule.init();
    if (window.SettingsModule) SettingsModule.init();

    // Check hash route
    const hash = window.location.hash.replace('#', '');
    if (hash && document.getElementById(`view-${hash}`)) {
      this.switchTab(hash);
    } else {
      this.switchTab('dashboard');
    }

    if (window.lucide) lucide.createIcons();
  },

  initNavigation() {
    // Nav items click
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const tab = link.dataset.tab;
        this.switchTab(tab);

        // Close mobile drawer if open
        const mobileMenu = document.getElementById('mobile-sidebar');
        if (mobileMenu && !mobileMenu.classList.contains('hidden')) {
          mobileMenu.classList.add('hidden');
        }
      });
    });

    // Mobile menu toggle
    const mobileMenuBtn = document.getElementById('btn-mobile-menu-toggle');
    const mobileMenu = document.getElementById('mobile-sidebar');
    const closeMobileBtn = document.getElementById('btn-close-mobile-menu');

    if (mobileMenuBtn && mobileMenu) {
      mobileMenuBtn.addEventListener('click', () => {
        mobileMenu.classList.toggle('hidden');
      });
    }

    if (closeMobileBtn && mobileMenu) {
      closeMobileBtn.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
      });
    }

    // Hash change listener
    window.addEventListener('hashchange', () => {
      const hash = window.location.hash.replace('#', '');
      if (hash && document.getElementById(`view-${hash}`)) {
        this.switchTab(hash);
      }
    });
  },

  switchTab(tabId) {
    this.currentTab = tabId;
    window.location.hash = tabId;

    // Hide all views
    document.querySelectorAll('.app-view').forEach(view => {
      view.classList.add('hidden');
    });

    // Show target view
    const targetView = document.getElementById(`view-${tabId}`);
    if (targetView) {
      targetView.classList.remove('hidden');
    }

    // Update active nav links
    document.querySelectorAll('.nav-link').forEach(link => {
      const isCurrent = link.dataset.tab === tabId;
      if (isCurrent) {
        link.className = 'nav-link flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-bold text-sm bg-emerald-800 text-white shadow-md transition-all duration-200';
      } else {
        link.className = 'nav-link flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-semibold text-sm text-slate-600 hover:bg-emerald-50 hover:text-emerald-900 transition-all duration-200';
      }
    });

    // Re-render lucide icons
    if (window.lucide) lucide.createIcons();

    // Trigger tab-specific refresh
    if (tabId === 'history' && window.HistoryModule) {
      HistoryModule.loadTableData();
    } else if (tabId === 'dashboard' && window.DashboardModule) {
      DashboardModule.loadData();
    } else if (tabId === 'monitoring' && window.MonitoringModule) {
      MonitoringModule.loadDeviceState();
    } else if (tabId === 'simulasi-3d' && window.Simulasi3DModule) {
      setTimeout(() => Simulasi3DModule.onResize(), 60);
    } else if (tabId === 'wifi-settings' && window.WifiSettingsModule) {
      WifiSettingsModule.loadStatus();
    }
  },

  initWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('[WebSocket] Terhubung ke server.');
        this.updateGlobalConnectionStatus(true);
        if (this.wsReconnectTimer) {
          clearInterval(this.wsReconnectTimer);
          this.wsReconnectTimer = null;
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          this.handleWsMessage(msg);
        } catch (e) {
          console.error('[WebSocket] Gagal parse pesan:', e);
        }
      };

      this.ws.onclose = () => {
        console.warn('[WebSocket] Koneksi terputus. Menghubungkan ulang...');
        this.updateGlobalConnectionStatus(false);
        this.scheduleWsReconnect();
      };

      this.ws.onerror = (err) => {
        console.error('[WebSocket] Error:', err);
      };
    } catch (e) {
      console.error('[WebSocket] Gagal inisialisasi:', e);
      this.scheduleWsReconnect();
    }
  },

  scheduleWsReconnect() {
    if (this.wsReconnectTimer) return;
    this.wsReconnectTimer = setInterval(() => {
      console.log('[WebSocket] Mencoba reconnect...');
      this.initWebSocket();
    }, 4000);
  },

  handleWsMessage(msg) {
    switch (msg.type) {
      case 'INIT_STATE':
        if (window.MonitoringModule && msg.device) {
          MonitoringModule.updateDeviceUI(msg.device);
        }
        if (window.DashboardModule && msg.stats) {
          DashboardModule.renderStats(msg.stats);
          DashboardModule.renderCharts(msg.stats);
        }
        break;

      case 'NEW_TRANSACTION':
        // Audio notification
        SoundFX.playSuccess();

        // Update dashboard
        if (window.DashboardModule) {
          DashboardModule.onNewTransaction(msg.transaction);
        }

        // Update monitoring scale & servo & bin levels
        if (window.MonitoringModule && msg.device) {
          MonitoringModule.updateDeviceUI(msg.device);
        }

        // Update 3D simulation levels
        if (window.Simulasi3DModule && msg.device) {
          Simulasi3DModule.updateLevelsFromDevice(msg.device);
        }

        // Show toast
        this.showToast(
          'Penimbangan Baru!',
          `[${msg.transaction.category}] ${msg.transaction.item_name} - ${msg.transaction.weight_gram}g`,
          'success'
        );

        // If history view is visible, reload table
        if (this.currentTab === 'history' && window.HistoryModule) {
          HistoryModule.loadTableData();
        }

        // Log to simulator monitor if simulator module loaded
        if (window.SimulatorModule) {
          SimulatorModule.logSerial('WEBSOCKET', `Transaksi baru diterima: ${msg.transaction.id} (${msg.transaction.weight_gram}g)`);
        }
        break;

      case 'HEARTBEAT_UPDATE':
      case 'DEVICE_UPDATE':
        if (window.MonitoringModule && msg.device) {
          MonitoringModule.updateDeviceUI(msg.device);
        }
        break;

      case 'SERVO_NEUTRAL':
        if (window.MonitoringModule && msg.device) {
          MonitoringModule.updateServoGate(0);
        }
        break;

      case 'TARE_EVENT':
        if (window.MonitoringModule && msg.device) {
          MonitoringModule.updateScaleDisplay(0);
        }
        break;

      case 'BINS_EMPTIED':
        if (window.MonitoringModule && msg.device) {
          MonitoringModule.updateBinLevels(0, 0);
        }
        if (window.Simulasi3DModule) {
          Simulasi3DModule.emptyBins3D();
        }
        if (window.DashboardModule) {
          DashboardModule.loadData();
        }
        break;

      case 'DATA_CLEARED':
      case 'DEMO_RESET':
        if (window.DashboardModule) DashboardModule.loadData();
        if (window.HistoryModule) HistoryModule.loadTableData();
        if (window.MonitoringModule && msg.device) MonitoringModule.updateDeviceUI(msg.device);
        break;

      case 'WIFI_CONFIG_UPDATED':
        if (window.WifiSettingsModule && msg.config) {
          WifiSettingsModule.renderConfig(msg.config);
        }
        if (msg.config && msg.config.status === 'applied') {
          this.showToast(
            'Wi-Fi Berhasil Diterapkan',
            `ESP32 telah menyimpan SSID "${msg.config.ssid}" ke memori NVS.`,
            'success'
          );
        } else if (msg.config && msg.config.status === 'failed' && msg.config.status_message !== 'Digantikan oleh konfigurasi baru') {
          this.showToast(
            'Sinkronisasi Wi-Fi Gagal',
            msg.config.status_message || `Konfigurasi untuk "${msg.config.ssid}" gagal diterapkan.`,
            'error'
          );
        }
        break;
    }
  },

  updateGlobalConnectionStatus(isOnline) {
    const pill = document.getElementById('global-conn-indicator');
    const text = document.getElementById('global-conn-text');

    if (pill && text) {
      if (isOnline) {
        pill.className = 'w-2.5 h-2.5 rounded-full bg-emerald-500 pulse-emerald';
        text.textContent = 'Server & IoT Live';
        text.className = 'text-xs font-bold text-emerald-800';
      } else {
        pill.className = 'w-2.5 h-2.5 rounded-full bg-rose-500';
        text.textContent = 'Terputus';
        text.className = 'text-xs font-bold text-rose-600';
      }
    }
  },

  initClock() {
    const clockEl = document.getElementById('top-bar-clock');
    const updateTime = () => {
      if (clockEl) {
        const now = new Date();
        const dateStr = now.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
        const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' WIB';
        clockEl.textContent = `${dateStr} • ${timeStr}`;
      }
    };
    updateTime();
    setInterval(updateTime, 1000);
  },

  initGlobalSoundButton() {
    const btn = document.getElementById('btn-global-sound-toggle');
    if (!btn) return;

    const updateIcon = () => {
      btn.innerHTML = SoundFX.enabled 
        ? '<i data-lucide="volume-2" class="w-4 h-4 text-emerald-700"></i>' 
        : '<i data-lucide="volume-x" class="w-4 h-4 text-slate-400"></i>';
      if (window.lucide) lucide.createIcons();
    };

    updateIcon();

    btn.addEventListener('click', () => {
      const state = SoundFX.toggleSound();
      updateIcon();
      this.showToast('Audio', `Efek suara ${state ? 'diaktifkan' : 'dinonaktifkan'}.`, 'info');
    });
  },

  showToast(title, message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    let borderColor = 'border-slate-200';
    let icon = 'info';
    let iconColor = 'text-blue-600';
    let bgColor = 'bg-white';

    if (type === 'success') {
      borderColor = 'border-emerald-300';
      icon = 'check-circle-2';
      iconColor = 'text-emerald-600';
    } else if (type === 'warning') {
      borderColor = 'border-amber-300';
      icon = 'alert-triangle';
      iconColor = 'text-amber-600';
    } else if (type === 'error') {
      borderColor = 'border-rose-300';
      icon = 'x-circle';
      iconColor = 'text-rose-600';
    }

    toast.className = `flex items-start gap-3 p-4 rounded-xl border ${borderColor} ${bgColor} shadow-lg pointer-events-auto transform transition-all duration-300 translate-y-2 opacity-0 max-w-sm w-full`;

    toast.innerHTML = `
      <div class="shrink-0 mt-0.5 ${iconColor}">
        <i data-lucide="${icon}" class="w-5 h-5"></i>
      </div>
      <div class="flex-1">
        <h5 class="text-xs font-bold text-slate-900">${title}</h5>
        <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">${message}</p>
      </div>
      <button class="shrink-0 text-slate-400 hover:text-slate-600 transition" onclick="this.parentElement.remove()">
        <i data-lucide="x" class="w-4 h-4"></i>
      </button>
    `;

    container.appendChild(toast);
    if (window.lucide) lucide.createIcons();

    // Trigger appearance animation
    requestAnimationFrame(() => {
      toast.classList.remove('translate-y-2', 'opacity-0');
    });

    // Auto dismiss after 4s
    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }
};

// Boot application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});

window.App = App;
