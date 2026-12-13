/**
 * History & Reports Module
 * Data table, search, filters, pagination, transaction details modal, and Excel/CSV export
 */

const HistoryModule = {
  currentPage: 1,
  limit: 10,
  totalPages: 1,
  totalRecords: 0,
  filters: {
    category: 'all',
    source: 'all',
    search: '',
    startDate: '',
    endDate: ''
  },
  cachedRows: [],

  init() {
    this.bindEvents();
    this.loadTableData();
  },

  bindEvents() {
    // Search input with debounce
    const searchInput = document.getElementById('history-search-input');
    if (searchInput) {
      let debounceTimer;
      searchInput.addEventListener('input', (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          this.filters.search = e.target.value.trim();
          this.currentPage = 1;
          this.loadTableData();
        }, 300);
      });
    }

    // Category filter
    const catFilter = document.getElementById('history-filter-category');
    if (catFilter) {
      catFilter.addEventListener('change', (e) => {
        this.filters.category = e.target.value;
        this.currentPage = 1;
        this.loadTableData();
      });
    }

    // Source filter (Real vs Sim)
    const srcFilter = document.getElementById('history-filter-source');
    if (srcFilter) {
      srcFilter.addEventListener('change', (e) => {
        this.filters.source = e.target.value;
        this.currentPage = 1;
        this.loadTableData();
      });
    }

    // Date preset filter
    const datePreset = document.getElementById('history-filter-date-preset');
    if (datePreset) {
      datePreset.addEventListener('change', (e) => {
        const val = e.target.value;
        const now = new Date();
        const toWibDate = (d) => new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const customDateWrap = document.getElementById('history-custom-dates');

        if (val === 'today') {
          const todayStr = toWibDate(now);
          this.filters.startDate = todayStr;
          this.filters.endDate = todayStr;
          if (customDateWrap) customDateWrap.classList.add('hidden');
        } else if (val === '7days') {
          const past7 = toWibDate(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
          this.filters.startDate = past7;
          this.filters.endDate = toWibDate(now);
          if (customDateWrap) customDateWrap.classList.add('hidden');
        } else if (val === '30days') {
          const past30 = toWibDate(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000));
          this.filters.startDate = past30;
          this.filters.endDate = toWibDate(now);
          if (customDateWrap) customDateWrap.classList.add('hidden');
        } else if (val === 'custom') {
          if (customDateWrap) customDateWrap.classList.remove('hidden');
          return;
        } else {
          // all
          this.filters.startDate = '';
          this.filters.endDate = '';
          if (customDateWrap) customDateWrap.classList.add('hidden');
        }

        this.currentPage = 1;
        this.loadTableData();
      });
    }

    // Custom date range inputs
    const startInput = document.getElementById('history-start-date');
    const endInput = document.getElementById('history-end-date');
    const applyDateBtn = document.getElementById('btn-apply-custom-dates');
    if (applyDateBtn && startInput && endInput) {
      applyDateBtn.addEventListener('click', () => {
        this.filters.startDate = startInput.value;
        this.filters.endDate = endInput.value;
        this.currentPage = 1;
        this.loadTableData();
      });
    }

    // Reset filters
    const resetBtn = document.getElementById('btn-reset-filters');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        this.filters = { category: 'all', source: 'all', search: '', startDate: '', endDate: '' };
        if (searchInput) searchInput.value = '';
        if (catFilter) catFilter.value = 'all';
        if (srcFilter) srcFilter.value = 'all';
        if (datePreset) datePreset.value = 'all';
        const customDateWrap = document.getElementById('history-custom-dates');
        if (customDateWrap) customDateWrap.classList.add('hidden');
        this.currentPage = 1;
        this.loadTableData();
      });
    }

    // Export CSV (Excel compatible)
    const exportCsvBtn = document.getElementById('btn-export-csv');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', () => {
        const query = new URLSearchParams({
          category: this.filters.category,
          source: this.filters.source,
          search: this.filters.search,
          startDate: this.filters.startDate,
          endDate: this.filters.endDate
        });
        window.location.href = `/api/export/csv?${query.toString()}`;
        App.showToast('Mengunduh Laporan', 'File CSV (Kompatibel Excel) sedang diunduh...', 'info');
      });
    }

    // Export JSON
    const exportJsonBtn = document.getElementById('btn-export-json');
    if (exportJsonBtn) {
      exportJsonBtn.addEventListener('click', () => {
        window.location.href = '/api/export/json';
      });
    }

    // Print
    const printBtn = document.getElementById('btn-print-history');
    if (printBtn) {
      printBtn.addEventListener('click', () => {
        window.print();
      });
    }

    // Pagination buttons
    const prevBtn = document.getElementById('pagination-prev');
    const nextBtn = document.getElementById('pagination-next');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (this.currentPage > 1) {
          this.currentPage--;
          this.loadTableData();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (this.currentPage < this.totalPages) {
          this.currentPage++;
          this.loadTableData();
        }
      });
    }
  },

  async loadTableData() {
    const tableBody = document.getElementById('history-table-body');
    if (!tableBody) return;

    tableBody.innerHTML = `
      <tr>
        <td colspan="8" class="text-center py-10 text-slate-400">
          <div class="inline-block animate-spin mr-2">⟳</div> Memuat data transaksi penimbangan...
        </td>
      </tr>
    `;

    try {
      const query = new URLSearchParams({
        category: this.filters.category,
        source: this.filters.source,
        search: this.filters.search,
        startDate: this.filters.startDate,
        endDate: this.filters.endDate,
        page: this.currentPage,
        limit: this.limit
      });

      const res = await fetch(`/api/transactions?${query.toString()}`);
      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error || 'Gagal memuat data');
      }

      this.cachedRows = data.rows || [];
      this.totalRecords = data.pagination.total;
      this.totalPages = data.pagination.totalPages || 1;

      this.renderTable(this.cachedRows);
      this.renderPaginationInfo();
    } catch (err) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="8" class="text-center py-8 text-rose-500 font-medium">
            Gagal memuat data riwayat: ${err.message}
          </td>
        </tr>
      `;
    }
  },

  renderTable(rows) {
    const tableBody = document.getElementById('history-table-body');
    if (!tableBody) return;

    if (rows.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="8" class="text-center py-12 text-slate-400">
            <i data-lucide="inbox" class="w-10 h-10 mx-auto mb-2 opacity-50"></i>
            <p class="text-sm font-medium">Tidak ada data transaksi yang cocok dengan filter.</p>
          </td>
        </tr>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    tableBody.innerHTML = rows.map((r, idx) => {
      const isOrg = r.category === 'Organik';
      const catBadge = isOrg 
        ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-600"></span> Organik
          </span>`
        : `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-800 border border-orange-200">
            <span class="w-1.5 h-1.5 rounded-full bg-orange-600"></span> Anorganik
          </span>`;

      const sourceBadge = r.is_simulated
        ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-700">SIMULASI</span>`
        : `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">REAL ESP32</span>`;

      const dt = new Date(r.created_at);
      const dateFormatted = dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeFormatted = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

      return `
        <tr class="hover:bg-slate-50/80 transition-colors border-b border-slate-100">
          <td class="py-3 px-4 font-mono text-xs font-semibold text-slate-700">
            ${r.id}
          </td>
          <td class="py-3 px-4 text-xs text-slate-600">
            <div class="font-medium text-slate-800">${dateFormatted}</div>
            <div class="text-[11px] text-slate-400 font-mono">${timeFormatted}</div>
          </td>
          <td class="py-3 px-4">
            ${catBadge}
          </td>
          <td class="py-3 px-4 font-medium text-slate-800 text-sm">
            ${r.item_name}
          </td>
          <td class="py-3 px-4 font-mono font-bold text-slate-900 text-sm">
            ${r.weight_gram}g 
            <span class="text-xs text-slate-400 font-normal">(${r.weight_kg}kg)</span>
          </td>
          <td class="py-3 px-4 text-xs font-mono text-slate-600">
            <div class="flex items-center gap-2">
              <span class="text-emerald-700 font-semibold">Org: ${Math.round(r.bin_level_organic || 0)}%</span>
              <span>|</span>
              <span class="text-orange-700 font-semibold">Anorg: ${Math.round(r.bin_level_anorganic || 0)}%</span>
            </div>
          </td>
          <td class="py-3 px-4">
            ${sourceBadge}
          </td>
          <td class="py-3 px-4 text-right">
            <button onclick="HistoryModule.showDetailModal('${r.id}')" class="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition" title="Lihat Bukti Transaksi">
              <i data-lucide="eye" class="w-4 h-4"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  },

  renderPaginationInfo() {
    const pageText = document.getElementById('pagination-current-text');
    const countText = document.getElementById('pagination-count-text');
    const prevBtn = document.getElementById('pagination-prev');
    const nextBtn = document.getElementById('pagination-next');

    if (pageText) pageText.textContent = `Halaman ${this.currentPage} dari ${this.totalPages}`;
    if (countText) countText.textContent = `Menampilkan data dari total ${this.totalRecords} transaksi`;

    if (prevBtn) prevBtn.disabled = this.currentPage <= 1;
    if (nextBtn) nextBtn.disabled = this.currentPage >= this.totalPages;
  },

  showDetailModal(txId) {
    const row = this.cachedRows.find(r => r.id === txId);
    if (!row) return;

    const modal = document.getElementById('transaction-detail-modal');
    const modalContent = document.getElementById('modal-receipt-content');
    if (!modal || !modalContent) return;

    const dt = new Date(row.created_at);
    const dateFormatted = dt.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const timeFormatted = dt.toLocaleTimeString('id-ID') + ' WIB';

    modalContent.innerHTML = `
      <div class="text-center pb-4 border-b border-dashed border-slate-300">
        <div class="w-12 h-12 mx-auto rounded-full ${row.category === 'Organik' ? 'bg-emerald-100 text-emerald-600' : 'bg-orange-100 text-orange-600'} flex items-center justify-center mb-2">
          <i data-lucide="${row.category === 'Organik' ? 'leaf' : 'package'}" class="w-6 h-6"></i>
        </div>
        <h4 class="font-extrabold text-slate-800 text-base">SMART BIN OB PESDEKU</h4>
        <p class="text-xs text-slate-500">Bukti Pencatatan Penimbangan Otomatis</p>
      </div>

      <div class="py-4 space-y-2.5 text-xs">
        <div class="flex justify-between">
          <span class="text-slate-400">ID Transaksi</span>
          <span class="font-mono font-bold text-slate-800">${row.id}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">ID Perangkat ESP32</span>
          <span class="font-mono text-slate-700">${row.device_id}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">Waktu & Tanggal</span>
          <span class="text-slate-700 font-medium">${dateFormatted}, ${timeFormatted}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">Sumber Data</span>
          <span class="font-bold ${row.is_simulated ? 'text-purple-600' : 'text-blue-600'}">${row.is_simulated ? 'SIMULASI IoT' : 'PERANGKAT ASLI ESP32'}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">Kategori Sampah</span>
          <span class="font-bold ${row.category === 'Organik' ? 'text-emerald-700' : 'text-orange-700'}">${row.category}</span>
        </div>
        <div class="flex justify-between">
          <span class="text-slate-400">Nama / Objek</span>
          <span class="font-bold text-slate-800">${row.item_name}</span>
        </div>
        <div class="flex justify-between border-t border-slate-100 pt-2 text-sm">
          <span class="font-bold text-slate-800">Berat Bersih (Load Cell)</span>
          <span class="font-mono font-extrabold text-slate-900">${row.weight_gram} g (${row.weight_kg} kg)</span>
        </div>
        <div class="flex justify-between text-[11px] text-slate-500">
          <span>Tingkat Kepastian Sensor</span>
          <span>${row.classification_confidence ? row.classification_confidence + '%' : '98.5%'}</span>
        </div>
        <div class="flex justify-between text-[11px] text-slate-500">
          <span>Kapasitas Bak Pasca Penimbangan</span>
          <span>Org: ${Math.round(row.bin_level_organic || 0)}% | Anorg: ${Math.round(row.bin_level_anorganic || 0)}%</span>
        </div>
      </div>

      <div class="pt-3 border-t border-dashed border-slate-300 text-center text-[11px] text-slate-400">
        Data tersimpan secara permanen pada database lokal SMART BIN PESDEKU.
      </div>
    `;

    if (window.lucide) lucide.createIcons();
    modal.classList.remove('hidden');
  },

  closeDetailModal() {
    const modal = document.getElementById('transaction-detail-modal');
    if (modal) modal.classList.add('hidden');
  }
};

window.HistoryModule = HistoryModule;
