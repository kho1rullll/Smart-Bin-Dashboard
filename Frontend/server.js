const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const http = require('http');
const cors = require('cors');
const { WebSocketServer } = require('ws');
const db = require('./database');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const PORT = process.env.PORT || 3000;
const DEVICE_API_KEY = process.env.DEVICE_API_KEY || 'smartbin-dev-key-2026';

// Autentikasi shared secret khusus endpoint perangkat ESP32
function requireDeviceKey(req, res, next) {
  const providedKey = req.get('X-Device-Key') || '';
  const expectedBuf = Buffer.from(DEVICE_API_KEY, 'utf8');
  const providedBuf = Buffer.from(providedKey, 'utf8');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return res.status(401).json({
      success: false,
      error: 'Akses ditolak: header X-Device-Key tidak valid atau tidak disertakan.'
    });
  }
  next();
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// WebSocket Broadcast helper
function broadcast(message) {
  const data = JSON.stringify(message);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // WebSocket.OPEN
      client.send(data);
    }
  });
}

wss.on('connection', (ws) => {
  // Send initial state upon connection
  const device = db.getDevice('ESP32-PESDEKU-01');
  const stats = db.getDashboardStats('all');
  const recent = db.getRecentTransactions(10, 'all');

  ws.send(JSON.stringify({
    type: 'INIT_STATE',
    device,
    stats,
    recent,
    timestamp: new Date().toISOString()
  }));

  ws.on('message', (msg) => {
    try {
      const parsed = JSON.parse(msg);
      if (parsed.type === 'PING') {
        ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
      }
    } catch (e) {
      // ignore
    }
  });
});

// REST API Endpoints

// 1. Get Dashboard Statistics
app.get('/api/stats', (req, res) => {
  try {
    const source = req.query.source || 'all';
    const stats = db.getDashboardStats(source);
    res.json({ success: true, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Get Recent Transactions
app.get('/api/recent', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const source = req.query.source || 'all';
    const recent = db.getRecentTransactions(limit, source);
    res.json({ success: true, recent });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Get Filtered Transactions with Pagination
app.get('/api/transactions', (req, res) => {
  try {
    const { category, source, search, startDate, endDate, page, limit } = req.query;
    const result = db.getTransactionsFiltered({
      category,
      source,
      search,
      startDate,
      endDate,
      page,
      limit
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Record Weighing Transaction (Used by ESP32, Sorter, and Simulator)
app.post('/api/weigh', (req, res) => {
  try {
    const { 
      device_id, 
      category, 
      item_name, 
      weight_gram, 
      bin_level_organic, 
      bin_level_anorganic,
      is_simulated,
      classification_confidence 
    } = req.body;

    if (!category || weight_gram === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Parameter `category` dan `weight_gram` wajib diisi.'
      });
    }

    const tx = db.recordTransaction({
      device_id: device_id || 'ESP32-PESDEKU-01',
      category,
      item_name,
      weight_gram: parseFloat(weight_gram),
      bin_level_organic,
      bin_level_anorganic,
      is_simulated: is_simulated ? 1 : 0,
      classification_confidence
    });

    const device = db.getDevice(tx.device_id);
    const stats = db.getDashboardStats('all');

    // Notify connected clients via WebSocket instantly
    broadcast({
      type: 'NEW_TRANSACTION',
      transaction: tx,
      stats,
      device
    });

    // Reset servo back to neutral after 3 seconds asynchronously
    setTimeout(() => {
      try {
        db.updateDeviceStatus(tx.device_id, { servo_angle: 0, current_weight_gram: 0.0 });
        const updatedDevice = db.getDevice(tx.device_id);
        broadcast({
          type: 'SERVO_NEUTRAL',
          device: updatedDevice
        });
      } catch (err) {
        console.error('Servo reset error:', err.message);
      }
    }, 3000);

    res.status(201).json({
      success: true,
      message: 'Transaksi penimbangan berhasil dicatat ke database.',
      transaction: tx,
      device_status: {
        servo_angle: tx.servo_angle,
        organic_bin_level: tx.bin_level_organic,
        anorganic_bin_level: tx.bin_level_anorganic
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Heartbeat Endpoint for ESP32
app.post('/api/heartbeat', (req, res) => {
  try {
    const { 
      device_id = 'ESP32-PESDEKU-01', 
      wifi_rssi, 
      ip_address, 
      organic_bin_level, 
      anorganic_bin_level,
      hx711_status,
      current_weight_gram
    } = req.body;

    const device = db.updateDeviceStatus(device_id, {
      status: 'online',
      wifi_rssi: wifi_rssi !== undefined ? parseInt(wifi_rssi) : undefined,
      ip_address,
      organic_bin_level: organic_bin_level !== undefined ? parseFloat(organic_bin_level) : undefined,
      anorganic_bin_level: anorganic_bin_level !== undefined ? parseFloat(anorganic_bin_level) : undefined,
      hx711_status: hx711_status || 'normal',
      current_weight_gram: current_weight_gram !== undefined ? parseFloat(current_weight_gram) : undefined
    });

    broadcast({
      type: 'HEARTBEAT_UPDATE',
      device
    });

    res.json({
      success: true,
      message: 'Heartbeat diterima',
      timestamp: new Date().toISOString(),
      commands: {
        tare_requested: false,
        recalibrate: false
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Device Status
app.get('/api/device/status', (req, res) => {
  try {
    const deviceId = req.query.id || 'ESP32-PESDEKU-01';
    const device = db.getDevice(deviceId);
    if (!device) {
      return res.status(404).json({ success: false, error: 'Device tidak ditemukan' });
    }
    res.json({ success: true, device });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 7. Update Device Status (e.g. from Simulator)
app.post('/api/device/status', (req, res) => {
  try {
    const { device_id = 'ESP32-PESDEKU-01', ...updates } = req.body;
    const device = db.updateDeviceStatus(device_id, updates);

    broadcast({
      type: 'DEVICE_UPDATE',
      device
    });

    res.json({ success: true, device });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Tare Load Cell
app.post('/api/device/tare', (req, res) => {
  try {
    const { device_id = 'ESP32-PESDEKU-01' } = req.body;
    const result = db.tareDevice(device_id);
    const device = db.getDevice(device_id);

    broadcast({
      type: 'TARE_EVENT',
      device,
      message: result.message
    });

    res.json({ success: true, ...result, device });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Empty Bins
app.post('/api/device/empty-bin', (req, res) => {
  try {
    const { device_id = 'ESP32-PESDEKU-01' } = req.body;
    const result = db.emptyBins(device_id);
    const device = db.getDevice(device_id);
    const stats = db.getDashboardStats('all');

    broadcast({
      type: 'BINS_EMPTIED',
      device,
      stats,
      message: result.message
    });

    res.json({ success: true, ...result, device });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 10. Device Logs
app.get('/api/device/logs', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 25;
    const logs = db.getDeviceLogs(limit);
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 11. Clear Data (Simulated / All)
app.post('/api/settings/clear-data', (req, res) => {
  try {
    const { type = 'simulated' } = req.body;
    const result = db.clearData(type);
    const stats = db.getDashboardStats('all');

    broadcast({
      type: 'DATA_CLEARED',
      clearType: type,
      stats
    });

    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 12. Reset Demo Data
app.post('/api/settings/reset-demo', (req, res) => {
  try {
    const result = db.resetDemoData();
    const stats = db.getDashboardStats('all');
    const device = db.getDevice('ESP32-PESDEKU-01');

    broadcast({
      type: 'DEMO_RESET',
      stats,
      device
    });

    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 13. Export Data to CSV (With UTF-8 BOM for Microsoft Excel)
app.get('/api/export/csv', (req, res) => {
  try {
    const { category, source, search, startDate, endDate } = req.query;
    const result = db.getTransactionsFiltered({
      category,
      source,
      search,
      startDate,
      endDate,
      page: 1,
      limit: 10000 // all matched
    });

    const headers = [
      'ID Transaksi',
      'ID Perangkat',
      'Kategori',
      'Jenis Sampah',
      'Berat (Gram)',
      'Berat (Kg)',
      'Level Bak Organik (%)',
      'Level Bak Anorganik (%)',
      'Akurasi Klasifikasi (%)',
      'Sumber Data',
      'Waktu Pencatatan'
    ];

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    let csv = '\uFEFF'; // UTF-8 BOM for Excel
    csv += headers.join(';') + '\r\n';

    result.rows.forEach((r) => {
      csv += [
        escapeCsv(r.id),
        escapeCsv(r.device_id),
        escapeCsv(r.category),
        escapeCsv(r.item_name),
        escapeCsv(r.weight_gram),
        escapeCsv(r.weight_kg),
        escapeCsv(r.bin_level_organic),
        escapeCsv(r.bin_level_anorganic),
        escapeCsv(r.classification_confidence ? r.classification_confidence + '%' : '98%'),
        escapeCsv(r.is_simulated ? 'SIMULASI' : 'REAL ESP32'),
        escapeCsv(r.created_at)
      ].join(';') + '\r\n';
    });

    const filename = `Laporan_SmartBin_Pesdeku_${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).send('Gagal mengekspor data: ' + err.message);
  }
});

// 14. Export JSON
app.get('/api/export/json', (req, res) => {
  try {
    const result = db.getTransactionsFiltered({ page: 1, limit: 10000 });
    res.setHeader('Content-Disposition', `attachment; filename="smartbin_data_${Date.now()}.json"`);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 15. Get Latest Wi-Fi & Server Configuration (Dashboard UI - tanpa password mentah)
app.get('/api/wifi-config', (req, res) => {
  try {
    const config = db.getLatestNetworkConfig();
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 16. Save New Wi-Fi & Server Configuration (Dashboard UI -> antrean pending)
app.post('/api/wifi-config', (req, res) => {
  try {
    const { ssid, password, server_url } = req.body || {};

    if (typeof ssid !== 'string' || ssid.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Nama Wi-Fi (SSID) wajib diisi dan tidak boleh kosong.'
      });
    }

    const cleanSsid = ssid.trim();
    if (Buffer.byteLength(cleanSsid, 'utf8') > 32) {
      return res.status(400).json({
        success: false,
        error: 'SSID terlalu panjang (maksimal 32 byte).'
      });
    }

    const cleanPassword = password === undefined || password === null ? '' : String(password);
    if (cleanPassword.length > 64) {
      return res.status(400).json({
        success: false,
        error: 'Password Wi-Fi terlalu panjang (maksimal 64 karakter).'
      });
    }

    let cleanServerUrl = null;
    if (server_url !== undefined && server_url !== null && String(server_url).trim() !== '') {
      const candidate = String(server_url).trim().replace(/\/+$/, '');
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return res.status(400).json({
            success: false,
            error: 'Server URL harus menggunakan protokol http:// atau https://.'
          });
        }
        cleanServerUrl = candidate;
      } catch (e) {
        return res.status(400).json({
          success: false,
          error: 'Format Server URL tidak valid. Contoh: https://smartbin.domain.com'
        });
      }
    }

    const config = db.queueNetworkConfig({
      ssid: cleanSsid,
      password: cleanPassword,
      server_url: cleanServerUrl
    });

    broadcast({
      type: 'WIFI_CONFIG_UPDATED',
      config
    });

    res.status(201).json({
      success: true,
      message: 'Konfigurasi Wi-Fi berhasil disimpan dan menunggu sinkronisasi ESP32.',
      config
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 17. Polling Device Network Config (Khusus ESP32 - wajib header X-Device-Key)
app.get('/api/device-config', requireDeviceKey, (req, res) => {
  try {
    const pending = db.getPendingDeviceConfig();
    if (!pending) {
      return res.json({ has_update: false });
    }

    res.json({
      has_update: true,
      id: pending.id,
      ssid: pending.ssid,
      password: pending.password || '',
      server_url: pending.server_url || ''
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 18. Acknowledge Device Network Config (Khusus ESP32 - wajib header X-Device-Key)
app.post('/api/device-config/ack', requireDeviceKey, (req, res) => {
  try {
    const { id, status, message } = req.body || {};
    const configId = parseInt(id, 10);

    if (!Number.isInteger(configId) || configId <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Parameter `id` wajib berupa bilangan bulat positif.'
      });
    }

    if (status !== 'applied' && status !== 'failed') {
      return res.status(400).json({
        success: false,
        error: 'Parameter `status` hanya boleh bernilai "applied" atau "failed".'
      });
    }

    const updated = db.ackDeviceConfig({
      id: configId,
      status,
      message: message ? String(message) : null
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: `Konfigurasi dengan id ${configId} tidak ditemukan.`
      });
    }

    broadcast({
      type: 'WIFI_CONFIG_UPDATED',
      config: updated
    });

    res.json({
      success: true,
      message: `Status konfigurasi #${configId} diperbarui menjadi "${status}".`,
      config: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Start Server
server.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(` SMART BIN OB PESDEKU - IoT Waste Monitoring Platform `);
  console.log(` Server running on http://localhost:${PORT}`);
  console.log(` WebSocket server active on ws://localhost:${PORT}`);
  console.log(` REST API ready for ESP32 & IoT integration`);
  console.log(`====================================================`);
});
