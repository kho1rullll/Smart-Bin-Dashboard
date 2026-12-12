/**
 * Dashboard Controller
 * Metrics, Chart.js instances, and real-time live feed
 */

const DashboardModule = {
  currentSourceFilter: 'all',
  trendChart: null,
  categoryChart: null,
  topItemsChart: null,

  init() {
    this.bindEvents();
    this.loadData();
  },

  bindEvents() {
    const filterButtons = document.querySelectorAll('.dashboard-source-filter');
    filterButtons.forEach(btn => {
      btn.addEventListener('click', (e) => {
        filterButtons.forEach(b => {
          b.classList.remove('bg-emerald-800', 'text-white', 'shadow');
          b.classList.add('bg-white', 'text-slate-600', 'hover:bg-slate-100');
        });
        btn.classList.add('bg-emerald-800', 'text-white', 'shadow');
        btn.classList.remove('bg-white', 'text-slate-600', 'hover:bg-slate-100');

        this.currentSourceFilter = btn.dataset.source;
        this.loadData();
      });
    });
  },

  async loadData() {
    try {
      const [statsRes, recentRes] = await Promise.all([
        fetch(`/api/stats?source=${this.currentSourceFilter}`),
        fetch(`/api/recent?limit=8&source=${this.currentSourceFilter}`)
      ]);

      const statsData = await statsRes.json();
      const recentData = await recentRes.json();

      if (statsData.success) {
        this.renderStats(statsData.stats);
        this.renderCharts(statsData.stats);
      }

      if (recentData.success) {
        this.renderRecentFeed(recentData.recent);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    }
  },

  renderStats(stats) {
    // Total Weight
    const totalKgEl = document.getElementById('stat-total-weight-kg');
    const totalGramEl = document.getElementById('stat-total-weight-gram');
    if (totalKgEl) totalKgEl.textContent = stats.total_weight_kg.toFixed(2);
    if (totalGramEl) totalGramEl.textContent = `${stats.total_weight_gram.toLocaleString()} gram`;

    // Organic Weight
    const orgKgEl = document.getElementById('stat-organic-weight-kg');
    const orgPctEl = document.getElementById('stat-organic-pct');
    const orgCountEl = document.getElementById('stat-organic-count');
    const orgPct = stats.total_weight_kg > 0 
      ? Math.round((stats.organic_weight_kg / stats.total_weight_kg) * 100) 
      : 0;
    if (orgKgEl) orgKgEl.textContent = stats.organic_weight_kg.toFixed(2);
    if (orgPctEl) orgPctEl.textContent = `${orgPct}% dari total`;
    if (orgCountEl) orgCountEl.textContent = `${stats.organic_count} penimbangan`;

    // Anorganic Weight
    const anorgKgEl = document.getElementById('stat-anorganic-weight-kg');
    const anorgPctEl = document.getElementById('stat-anorganic-pct');
    const anorgCountEl = document.getElementById('stat-anorganic-count');
    const anorgPct = stats.total_weight_kg > 0 
      ? Math.round((stats.anorganic_weight_kg / stats.total_weight_kg) * 100) 
      : 0;
    if (anorgKgEl) anorgKgEl.textContent = stats.anorganic_weight_kg.toFixed(2);
    if (anorgPctEl) anorgPctEl.textContent = `${anorgPct}% dari total`;
    if (anorgCountEl) anorgCountEl.textContent = `${stats.anorganic_count} penimbangan`;

    // Total Transactions
    const totalTxEl = document.getElementById('stat-total-transactions');
    const sourceSplitEl = document.getElementById('stat-source-split');
    if (totalTxEl) totalTxEl.textContent = stats.total_transactions;
    if (sourceSplitEl) {
      sourceSplitEl.innerHTML = `
        <span class="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
          <span class="w-1.5 h-1.5 rounded-full bg-blue-600"></span> Real: ${stats.realCount || 0}
        </span>
        <span class="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
          <span class="w-1.5 h-1.5 rounded-full bg-purple-600"></span> Sim: ${stats.simCount || 0}
        </span>
      `;
    }
  },

  renderCharts(stats) {
    this.renderTrendChart(stats.dailyTrends || []);
    this.renderCategoryChart(stats.organic_weight_kg, stats.anorganic_weight_kg);
    this.renderTopItemsChart(stats.topItems || []);
  },

  renderTrendChart(dailyTrends) {
    const ctx = document.getElementById('chart-daily-trends');
    if (!ctx) return;

    // Format dates to Indonesian localized string
    const labels = dailyTrends.map(d => {
      const dt = new Date(d.date + 'T00:00:00');
      return dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
    });
    const organicData = dailyTrends.map(d => d.organic_kg);
    const anorganicData = dailyTrends.map(d => d.anorganic_kg);

    if (this.trendChart) {
      this.trendChart.data.labels = labels;
      this.trendChart.data.datasets[0].data = organicData;
      this.trendChart.data.datasets[1].data = anorganicData;
      this.trendChart.update();
      return;
    }

    this.trendChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.length > 0 ? labels : ['Hari Ini'],
        datasets: [
          {
            label: 'Organik (Kg)',
            data: organicData.length > 0 ? organicData : [0],
            backgroundColor: 'rgba(16, 185, 129, 0.85)',
            borderColor: '#059669',
            borderWidth: 1.5,
            borderRadius: 6
          },
          {
            label: 'Anorganik (Kg)',
            data: anorganicData.length > 0 ? anorganicData : [0],
            backgroundColor: 'rgba(249, 115, 22, 0.85)',
            borderColor: '#ea580c',
            borderWidth: 1.5,
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              boxWidth: 14,
              font: { family: 'Plus Jakarta Sans', size: 12, weight: 600 },
              usePointStyle: true
            }
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleFont: { family: 'Plus Jakarta Sans', weight: 'bold' },
            bodyFont: { family: 'Plus Jakarta Sans' },
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (context) => ` ${context.dataset.label}: ${context.raw} kg`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { family: 'Plus Jakarta Sans', size: 11 } }
          },
          y: {
            beginAtZero: true,
            grid: { color: '#f1f5f9' },
            ticks: {
              font: { family: 'Plus Jakarta Sans', size: 11 },
              callback: (value) => `${value} kg`
            }
          }
        }
      }
    });
  },

  renderCategoryChart(orgKg, anorgKg) {
    const ctx = document.getElementById('chart-category-doughnut');
    if (!ctx) return;

    const data = [orgKg || 0.001, anorgKg || 0.001];

    if (this.categoryChart) {
      this.categoryChart.data.datasets[0].data = data;
      this.categoryChart.update();
      return;
    }

    this.categoryChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Sampah Organik', 'Sampah Anorganik'],
        datasets: [{
          data,
          backgroundColor: ['#10b981', '#f97316'],
          hoverBackgroundColor: ['#059669', '#ea580c'],
          borderWidth: 3,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              font: { family: 'Plus Jakarta Sans', size: 12, weight: 600 },
              usePointStyle: true,
              padding: 16
            }
          },
          tooltip: {
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${ctx.raw.toFixed(2)} kg`
            }
          }
        }
      }
    });
  },

  renderTopItemsChart(topItems) {
    const ctx = document.getElementById('chart-top-items');
    if (!ctx) return;

    const labels = topItems.map(i => i.item_name);
    const data = topItems.map(i => Math.round(i.total_grams));
    const colors = topItems.map(i => i.category === 'Organik' ? 'rgba(16, 185, 129, 0.85)' : 'rgba(249, 115, 22, 0.85)');

    if (this.topItemsChart) {
      this.topItemsChart.data.labels = labels;
      this.topItemsChart.data.datasets[0].data = data;
      this.topItemsChart.data.datasets[0].backgroundColor = colors;
      this.topItemsChart.update();
      return;
    }

    this.topItemsChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels.length > 0 ? labels : ['Belum Ada Data'],
        datasets: [{
          label: 'Total Berat (Gram)',
          data: data.length > 0 ? data : [0],
          backgroundColor: colors.length > 0 ? colors : ['#10b981'],
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#0f172a',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => ` Berat: ${ctx.raw} gram`
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: '#f1f5f9' },
            ticks: {
              callback: (v) => `${v}g`,
              font: { family: 'Plus Jakarta Sans', size: 10 }
            }
          },
          y: {
            grid: { display: false },
            ticks: {
              font: { family: 'Plus Jakarta Sans', size: 11, weight: 500 }
            }
          }
        }
      }
    });
  },

  renderRecentFeed(items) {
    const container = document.getElementById('recent-transactions-stream');
    if (!container) return;

    if (!items || items.length === 0) {
      container.innerHTML = `
        <div class="p-8 text-center text-slate-400">
          <i data-lucide="inbox" class="w-10 h-10 mx-auto mb-2 opacity-50"></i>
          <p class="text-sm">Belum ada aktivitas penimbangan terbaru.</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    container.innerHTML = items.map(item => this.createFeedItemHtml(item)).join('');
    if (window.lucide) lucide.createIcons();
  },

  createFeedItemHtml(item, isNew = false) {
    const isOrganic = item.category === 'Organik';
    const badgeColor = isOrganic ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-orange-100 text-orange-800 border-orange-200';
    const iconName = isOrganic ? 'leaf' : 'package';
    const iconColor = isOrganic ? 'text-emerald-600' : 'text-orange-600';

    const sourceBadge = item.is_simulated
      ? '<span class="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-700">Simulasi</span>'
      : '<span class="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-700">Real ESP32</span>';

    // Format time
    const dt = new Date(item.created_at);
    const timeFormatted = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateFormatted = dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

    return `
      <div class="flex items-center justify-between p-3.5 rounded-xl border border-slate-100 bg-white hover:border-emerald-200 hover:shadow-sm transition-all duration-200 ${isNew ? 'animate-new-row' : ''}">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl ${isOrganic ? 'bg-emerald-50' : 'bg-orange-50'} flex items-center justify-center shrink-0">
            <i data-lucide="${iconName}" class="w-5 h-5 ${iconColor}"></i>
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-bold text-slate-800 text-sm">${item.item_name}</span>
              <span class="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badgeColor}">
                ${item.category}
              </span>
              ${sourceBadge}
            </div>
            <div class="flex items-center gap-2 text-xs text-slate-400 mt-0.5 font-mono">
              <span>${item.id}</span>
              <span>•</span>
              <span>${dateFormatted}, ${timeFormatted} WIB</span>
            </div>
          </div>
        </div>
        <div class="text-right shrink-0">
          <span class="text-base font-extrabold text-slate-900 font-mono">${item.weight_gram}g</span>
          <p class="text-xs text-slate-500 font-medium">(${item.weight_kg} kg)</p>
        </div>
      </div>
    `;
  },

  onNewTransaction(transaction) {
    // Prepend to recent feed
    const container = document.getElementById('recent-transactions-stream');
    if (container) {
      const tempWrapper = document.createElement('div');
      tempWrapper.innerHTML = this.createFeedItemHtml(transaction, true);
      const newElem = tempWrapper.firstElementChild;
      
      // If there was an empty placeholder, remove it
      if (container.querySelector('.text-slate-400')) {
        container.innerHTML = '';
      }

      container.insertBefore(newElem, container.firstChild);
      if (window.lucide) lucide.createIcons();

      // Keep max 8 items in the stream
      while (container.children.length > 8) {
        container.removeChild(container.lastChild);
      }
    }

    // Refresh charts and numbers
    this.loadData();
  }
};

window.DashboardModule = DashboardModule;
