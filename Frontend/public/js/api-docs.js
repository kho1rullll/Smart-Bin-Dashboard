/**
 * API & Integration Module
 * Interactive documentation, tester, pinout guide, and Arduino code viewer
 */

const ApiDocsModule = {
  init() {
    this.bindEvents();
    this.loadInoCode();
  },

  bindEvents() {
    // Copy code button
    const copyBtn = document.getElementById('btn-copy-ino-code');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const codeText = document.getElementById('ino-code-display').textContent;
        navigator.clipboard.writeText(codeText).then(() => {
          App.showToast('Tersalin!', 'Source code Arduino ESP32 berhasil disalin ke clipboard.', 'success');
        });
      });
    }

    // Interactive API Tester for POST /api/weigh
    const testWeighBtn = document.getElementById('btn-test-api-weigh');
    if (testWeighBtn) {
      testWeighBtn.addEventListener('click', async () => {
        const payloadInput = document.getElementById('api-test-weigh-payload');
        const responseOutput = document.getElementById('api-test-weigh-response');
        try {
          const payload = JSON.parse(payloadInput.value);
          responseOutput.textContent = 'Mengirim request...';

          const res = await fetch('/api/weigh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          responseOutput.textContent = JSON.stringify(data, null, 2);
          SoundFX.playSuccess();
        } catch (e) {
          responseOutput.textContent = 'Error: ' + e.message;
        }
      });
    }

    // Interactive API Tester for POST /api/heartbeat
    const testHbBtn = document.getElementById('btn-test-api-hb');
    if (testHbBtn) {
      testHbBtn.addEventListener('click', async () => {
        const payloadInput = document.getElementById('api-test-hb-payload');
        const responseOutput = document.getElementById('api-test-hb-response');
        try {
          const payload = JSON.parse(payloadInput.value);
          responseOutput.textContent = 'Mengirim request...';

          const res = await fetch('/api/heartbeat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await res.json();
          responseOutput.textContent = JSON.stringify(data, null, 2);
          SoundFX.playSuccess();
        } catch (e) {
          responseOutput.textContent = 'Error: ' + e.message;
        }
      });
    }
  },

  async loadInoCode() {
    const codeDisplay = document.getElementById('ino-code-display');
    if (!codeDisplay) return;

    try {
      const res = await fetch('/downloads/SmartBin_ESP32.ino');
      const text = await res.text();
      codeDisplay.textContent = text;
    } catch (e) {
      codeDisplay.textContent = '// Gagal memuat file SmartBin_ESP32.ino';
    }
  }
};

window.ApiDocsModule = ApiDocsModule;
