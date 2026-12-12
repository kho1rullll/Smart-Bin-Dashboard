/**
 * Detection & Sorting Module
 * Interactive waste classification, automatic weighing flow, and servo actuator trigger
 */

const DetectionModule = {
  isProcessing: false,
  selectedPreset: null,

  presets: [
    // Organik
    { id: 'org-1', cat: 'Organik', name: 'Sisa Nasi & Lauk Makan', weight: 340, icon: 'utensils', conf: 98.6 },
    { id: 'org-2', cat: 'Organik', name: 'Kulit Pisang & Buah', weight: 165, icon: 'apple', conf: 99.1 },
    { id: 'org-3', cat: 'Organik', name: 'Sisa Sayuran Mentah', weight: 210, icon: 'carrot', conf: 97.8 },
    { id: 'org-4', cat: 'Organik', name: 'Daun Kering & Ranting', weight: 95, icon: 'leaf', conf: 96.5 },
    { id: 'org-5', cat: 'Organik', name: 'Ampas Kopi & Kantong Teh', weight: 280, icon: 'coffee', conf: 98.9 },

    // Anorganik
    { id: 'anorg-1', cat: 'Anorganik', name: 'Botol Plastik PET 600ml', weight: 28, icon: 'cylinder', conf: 99.4 },
    { id: 'anorg-2', cat: 'Anorganik', name: 'Kaleng Minuman Aluminium', weight: 55, icon: 'disc', conf: 98.2 },
    { id: 'anorg-3', cat: 'Anorganik', name: 'Kardus Box Makanan Ringan', weight: 120, icon: 'box', conf: 97.4 },
    { id: 'anorg-4', cat: 'Anorganik', name: 'Gelas Kopi Plastik PP', weight: 32, icon: 'cup-soda', conf: 98.7 },
    { id: 'anorg-5', cat: 'Anorganik', name: 'Kantong Kresek Bening', weight: 14, icon: 'shopping-bag', conf: 95.9 }
  ],

  init() {
    this.renderPresets();
    this.bindEvents();
  },

  bindEvents() {
    // Custom form submit
    const customForm = document.getElementById('form-manual-detection');
    if (customForm) {
      customForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const itemName = document.getElementById('detect-custom-name').value.trim();
        const category = document.getElementById('detect-custom-cat').value;
        const weight = parseFloat(document.getElementById('detect-custom-weight').value);
        const isSimulated = document.getElementById('detect-is-simulated').checked;

        if (!itemName || isNaN(weight) || weight <= 0) {
          App.showToast('Peringatan', 'Harap isi nama sampah dan berat yang valid.', 'warning');
          return;
        }

        this.executeWeighingPipeline({
          item_name: itemName,
          category: category,
          weight_gram: weight,
          is_simulated: isSimulated ? 1 : 0,
          classification_confidence: 98.0
        });
      });
    }

    // AI Sample items
    const sampleImages = document.querySelectorAll('.ai-sample-item');
    sampleImages.forEach(item => {
      item.addEventListener('click', () => {
        const cat = item.dataset.cat;
        const name = item.dataset.name;
        const weight = parseFloat(item.dataset.weight);
        const conf = parseFloat(item.dataset.conf);

        this.executeWeighingPipeline({
          item_name: name,
          category: cat,
          weight_gram: weight,
          is_simulated: 0, // consider direct camera test as real
          classification_confidence: conf
        });
      });
    });

    // File input mock AI classification
    const imageInput = document.getElementById('ai-image-upload');
    if (imageInput) {
      imageInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          this.handleImageUploadSimulation(file);
        }
      });
    }
  },

  renderPresets() {
    const orgContainer = document.getElementById('preset-organic-list');
    const anorgContainer = document.getElementById('preset-anorganic-list');

    if (!orgContainer || !anorgContainer) return;

    const orgPresets = this.presets.filter(p => p.cat === 'Organik');
    const anorgPresets = this.presets.filter(p => p.cat === 'Anorganik');

    orgContainer.innerHTML = orgPresets.map(p => this.createPresetCardHtml(p)).join('');
    anorgContainer.innerHTML = anorgPresets.map(p => this.createPresetCardHtml(p)).join('');

    if (window.lucide) lucide.createIcons();

    // Attach click events
    document.querySelectorAll('.preset-item-card').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.dataset.id;
        const preset = this.presets.find(p => p.id === id);
        if (preset) {
          // Add slight random variation to weight (+/- 10%)
          const jitter = (Math.random() * 0.2 - 0.1) * preset.weight;
          const finalWeight = Math.max(5, Math.round(preset.weight + jitter));

          const isSim = document.getElementById('detect-is-simulated') 
            ? document.getElementById('detect-is-simulated').checked 
            : 0;

          this.executeWeighingPipeline({
            item_name: preset.name,
            category: preset.cat,
            weight_gram: finalWeight,
            is_simulated: isSim ? 1 : 0,
            classification_confidence: preset.conf
          });
        }
      });
    });
  },

  createPresetCardHtml(preset) {
    const isOrg = preset.cat === 'Organik';
    const borderHover = isOrg ? 'hover:border-emerald-500 hover:bg-emerald-50/50' : 'hover:border-orange-500 hover:bg-orange-50/50';
    const textTheme = isOrg ? 'text-emerald-700' : 'text-orange-700';

    return `
      <div data-id="${preset.id}" class="preset-item-card cursor-pointer p-3 rounded-xl border border-slate-200 bg-white transition-all duration-200 ${borderHover} flex items-center justify-between group">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg ${isOrg ? 'bg-emerald-100' : 'bg-orange-100'} flex items-center justify-center ${textTheme} group-hover:scale-110 transition-transform">
            <i data-lucide="${preset.icon}" class="w-4 h-4"></i>
          </div>
          <div>
            <p class="text-xs font-bold text-slate-800">${preset.name}</p>
            <p class="text-[11px] text-slate-500 font-mono">~${preset.weight} gram • Akurasi ${preset.conf}%</p>
          </div>
        </div>
        <button class="px-2.5 py-1 text-xs font-semibold rounded-lg ${isOrg ? 'bg-emerald-600' : 'bg-orange-600'} text-white shadow-sm hover:opacity-90">
          Uji Masuk
        </button>
      </div>
    `;
  },

  handleImageUploadSimulation(file) {
    const previewEl = document.getElementById('ai-preview-img');
    const statusEl = document.getElementById('ai-status-text');

    const reader = new FileReader();
    reader.onload = (e) => {
      if (previewEl) {
        previewEl.src = e.target.result;
        previewEl.classList.remove('hidden');
      }

      // Simulate AI Vision inspection
      if (statusEl) {
        statusEl.innerHTML = '<span class="text-emerald-600 font-bold animate-pulse">Memindai gambar dengan model visi AI...</span>';
      }

      setTimeout(() => {
        // Randomly pick a realistic classification based on filename or random
        const nameLower = file.name.toLowerCase();
        let cat = 'Organik';
        let name = 'Sampah Organik (Hasil Deteksi Foto)';
        let weight = Math.floor(Math.random() * 250) + 100;

        if (nameLower.includes('botol') || nameLower.includes('plastik') || nameLower.includes('kaleng') || nameLower.includes('plastic') || nameLower.includes('can')) {
          cat = 'Anorganik';
          name = 'Botol / Kemasan Plastik Terdeteksi';
          weight = Math.floor(Math.random() * 60) + 20;
        } else if (nameLower.includes('nasi') || nameLower.includes('buah') || nameLower.includes('daun') || nameLower.includes('food') || nameLower.includes('apple')) {
          cat = 'Organik';
          name = 'Sisa Makanan / Buah Terdeteksi';
          weight = Math.floor(Math.random() * 300) + 150;
        }

        if (statusEl) {
          statusEl.innerHTML = `<span class="text-slate-800 font-bold">Hasil:</span> <span class="${cat === 'Organik' ? 'text-emerald-600' : 'text-orange-600'} font-bold">${cat}</span> (${name}) - Akurasi: 98.7%`;
        }

        this.executeWeighingPipeline({
          item_name: name,
          category: cat,
          weight_gram: weight,
          is_simulated: 0,
          classification_confidence: 98.7
        });
      }, 1500);
    };
    reader.readAsDataURL(file);
  },

  async executeWeighingPipeline(itemData) {
    if (this.isProcessing) return;
    this.isProcessing = true;

    const pipelineStatus = document.getElementById('pipeline-status-card');
    const step1 = document.getElementById('pipe-step-1');
    const step2 = document.getElementById('pipe-step-2');
    const step3 = document.getElementById('pipe-step-3');
    const step4 = document.getElementById('pipe-step-4');

    const resetSteps = () => {
      [step1, step2, step3, step4].forEach(s => {
        if (s) {
          s.classList.remove('border-emerald-500', 'bg-emerald-50', 'text-emerald-800');
          s.classList.add('border-slate-200', 'text-slate-400');
        }
      });
    };

    const activateStep = (el, text) => {
      if (!el) return;
      el.classList.remove('border-slate-200', 'text-slate-400');
      el.classList.add('border-emerald-500', 'bg-emerald-50', 'text-emerald-800');
    };

    if (pipelineStatus) pipelineStatus.classList.remove('hidden');
    resetSteps();

    try {
      // Step 1: Objek Masuk ke Tatakan
      SoundFX.playClick();
      activateStep(step1);
      await this.sleep(600);

      // Step 2: Load Cell HX711 Menimbang
      activateStep(step2);
      if (window.MonitoringModule) {
        window.MonitoringModule.updateScaleDisplay(itemData.weight_gram);
      }
      await this.sleep(700);

      // Step 3: Klasifikasi Kategori & Gerak Servo
      activateStep(step3);
      const targetAngle = itemData.category === 'Organik' ? -45 : 45;
      if (window.MonitoringModule) {
        window.MonitoringModule.updateServoGate(targetAngle);
      }
      await this.sleep(700);

      // Step 4: Simpan ke Server & Database
      activateStep(step4);
      const response = await fetch('/api/weigh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: 'ESP32-PESDEKU-01',
          category: itemData.category,
          item_name: itemData.item_name,
          weight_gram: itemData.weight_gram,
          is_simulated: itemData.is_simulated,
          classification_confidence: itemData.classification_confidence
        })
      });

      const resJson = await response.json();

      if (resJson.success) {
        SoundFX.playSuccess();
        App.showToast(
          'Sampah Berhasil Dicatat!',
          `[${itemData.category}] ${itemData.item_name} - ${itemData.weight_gram} gram tersimpan ke database.`,
          'success'
        );

        // If history module is active, reload
        if (window.HistoryModule && typeof window.HistoryModule.loadTableData === 'function') {
          window.HistoryModule.loadTableData();
        }
      } else {
        App.showToast('Gagal Menyimpan', resJson.error || 'Terjadi kesalahan server', 'error');
      }

    } catch (err) {
      console.error('Error during weighing pipeline:', err);
      App.showToast('Error', err.message, 'error');
    } finally {
      this.isProcessing = false;
      setTimeout(() => {
        if (pipelineStatus) {
          // keep visible for a brief moment then fade
        }
      }, 2500);
    }
  },

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
};

window.DetectionModule = DetectionModule;
