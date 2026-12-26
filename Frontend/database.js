const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'smartbin.db');
const db = new Database(dbPath);

// Enable WAL mode for high concurrency and performance
db.pragma('journal_mode = WAL');

// Helper format waktu WIB (UTC+7) -> "YYYY-MM-DD HH:MM:SS"
function formatWIB(date = new Date()) {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().replace('T', ' ').substring(0, 19);
}

// Initialize tables
function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      location TEXT,
      status TEXT DEFAULT 'online',
      wifi_rssi INTEGER DEFAULT -55,
      ip_address TEXT DEFAULT '192.168.1.105',
      firmware_version TEXT DEFAULT 'v2.4.0-IoT',
      organic_bin_level REAL DEFAULT 34.5,
      anorganic_bin_level REAL DEFAULT 48.2,
      hx711_status TEXT DEFAULT 'normal',
      hx711_calibration_factor REAL DEFAULT 420.5,
      current_weight_gram REAL DEFAULT 0.0,
      servo_angle INTEGER DEFAULT 0,
      last_heartbeat DATETIME DEFAULT (datetime('now', '+7 hours')),
      created_at DATETIME DEFAULT (datetime('now', '+7 hours'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      device_id TEXT NOT NULL,
      category TEXT NOT NULL,
      item_name TEXT NOT NULL,
      weight_gram REAL NOT NULL,
      weight_kg REAL NOT NULL,
      bin_level_organic REAL,
      bin_level_anorganic REAL,
      is_simulated INTEGER DEFAULT 0,
      classification_confidence REAL DEFAULT 95.0,
      created_at DATETIME DEFAULT (datetime('now', '+7 hours')),
      FOREIGN KEY (device_id) REFERENCES devices(id)
    );

    CREATE TABLE IF NOT EXISTS device_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT,
      log_type TEXT DEFAULT 'INFO',
      message TEXT NOT NULL,
      created_at DATETIME DEFAULT (datetime('now', '+7 hours'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_network_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ssid TEXT NOT NULL,
      password TEXT DEFAULT '',
      server_url TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'failed')),
      status_message TEXT,
      created_at DATETIME DEFAULT (datetime('now', '+7 hours')),
      applied_at DATETIME
    );
  `);

  // Ensure default device exists
  const deviceCheck = db.prepare('SELECT id FROM devices WHERE id = ?').get('ESP32-PESDEKU-01');
  if (!deviceCheck) {
    const nowWib = formatWIB();
    db.prepare(`
      INSERT INTO devices (id, name, location, status, wifi_rssi, ip_address, firmware_version, organic_bin_level, anorganic_bin_level, hx711_status, hx711_calibration_factor, current_weight_gram, servo_angle, last_heartbeat, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'ESP32-PESDEKU-01',
      'Smart Bin OB Pesdeku Unit 1',
      'Area Lobi Utama Pesdeku',
      'online',
      -52,
      '192.168.1.105',
      'v2.4.0-IoT',
      38.0,
      52.5,
      'normal',
      420.5,
      0.0,
      0,
      nowWib,
      nowWib
    );
  }

  // Seed sample transactions if empty
  const count = db.prepare('SELECT COUNT(*) as count FROM transactions').get().count;
  if (count === 0) {
    seedSampleData();
  }
}

function seedSampleData() {
  const insertTx = db.prepare(`
    INSERT INTO transactions (id, device_id, category, item_name, weight_gram, weight_kg, bin_level_organic, bin_level_anorganic, is_simulated, classification_confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleItems = [
    { cat: 'Organik', name: 'Sisa Nasi & Sayur', weight: 340, conf: 98.2, sim: 0 },
    { cat: 'Anorganik', name: 'Botol Plastik PET 600ml', weight: 28, conf: 99.1, sim: 0 },
    { cat: 'Organik', name: 'Kulit Buah Semangka', weight: 480, conf: 97.5, sim: 0 },
    { cat: 'Anorganik', name: 'Kardus Box Makanan Ringan', weight: 115, conf: 96.4, sim: 1 },
    { cat: 'Organik', name: 'Sisa Roti & Kue', weight: 190, conf: 98.8, sim: 0 },
    { cat: 'Anorganik', name: 'Gelas Kopi Plastik PP', weight: 35, conf: 99.4, sim: 0 },
    { cat: 'Anorganik', name: 'Kaleng Minuman Aluminium', weight: 65, conf: 97.9, sim: 1 },
    { cat: 'Organik', name: 'Daun Kering & Tangkai', weight: 140, conf: 95.8, sim: 0 },
    { cat: 'Organik', name: 'Kulit Jeruk & Apel', weight: 220, conf: 98.6, sim: 0 },
    { cat: 'Anorganik', name: 'Kantong Kresek Bening', weight: 12, conf: 94.7, sim: 1 },
    { cat: 'Organik', name: 'Ampas Kopi & Teh', weight: 310, conf: 99.0, sim: 0 },
    { cat: 'Anorganik', name: 'Kertas HVS Bekas Kantor', weight: 85, conf: 98.3, sim: 0 },
    { cat: 'Anorganik', name: 'Botol Sabun Plastik HDPE', weight: 145, conf: 97.2, sim: 1 },
    { cat: 'Organik', name: 'Sisa Potongan Melon', weight: 390, conf: 98.1, sim: 0 },
    { cat: 'Anorganik', name: 'Tutup Botol & Sedotan', weight: 18, conf: 96.0, sim: 0 },
  ];

  const now = new Date();

  sampleItems.forEach((item, index) => {
    // Generate dates staggered across the last 3 days (WIB)
    const timeOffsetMinutes = (sampleItems.length - index) * 115;
    const itemDate = new Date(now.getTime() - timeOffsetMinutes * 60 * 1000);
    const dateStr = formatWIB(itemDate);

    const txDateCode = `${dateStr.slice(0, 4)}${dateStr.slice(5, 7)}${dateStr.slice(8, 10)}`;
    const txId = `TRX-${txDateCode}-${String(index + 1).padStart(3, '0')}`;
    const weightKg = parseFloat((item.weight / 1000).toFixed(3));

    insertTx.run(
      txId,
      'ESP32-PESDEKU-01',
      item.cat,
      item.name,
      item.weight,
      weightKg,
      Math.min(95, 20 + index * 1.5),
      Math.min(95, 25 + index * 1.8),
      item.sim,
      item.conf,
      dateStr
    );
  });

  // Log initial seeding
  db.prepare(`
    INSERT INTO device_logs (device_id, log_type, message, created_at)
    VALUES (?, ?, ?, ?)
  `).run('ESP32-PESDEKU-01', 'INFO', 'Sistem SMART BIN OB PESDEKU diinisialisasi dengan data penimbangan awal', formatWIB());
}

// Queries
function getDashboardStats(filterSource = 'all') {
  let sourceFilterSql = '';

  if (filterSource === 'real') {
    sourceFilterSql = 'WHERE is_simulated = 0';
  } else if (filterSource === 'simulated') {
    sourceFilterSql = 'WHERE is_simulated = 1';
  }

  const totals = db.prepare(`
    SELECT 
      COUNT(*) as total_transactions,
      COALESCE(SUM(weight_gram), 0) as total_weight_gram,
      COALESCE(SUM(weight_kg), 0) as total_weight_kg,
      COALESCE(SUM(CASE WHEN category = 'Organik' THEN weight_gram ELSE 0 END), 0) as organic_weight_gram,
      COALESCE(SUM(CASE WHEN category = 'Organik' THEN weight_kg ELSE 0 END), 0) as organic_weight_kg,
      COALESCE(SUM(CASE WHEN category = 'Organik' THEN 1 ELSE 0 END), 0) as organic_count,
      COALESCE(SUM(CASE WHEN category = 'Anorganik' THEN weight_gram ELSE 0 END), 0) as anorganic_weight_gram,
      COALESCE(SUM(CASE WHEN category = 'Anorganik' THEN weight_kg ELSE 0 END), 0) as anorganic_weight_kg,
      COALESCE(SUM(CASE WHEN category = 'Anorganik' THEN 1 ELSE 0 END), 0) as anorganic_count
    FROM transactions ${sourceFilterSql}
  `).get();

  const realCount = db.prepare('SELECT COUNT(*) as count FROM transactions WHERE is_simulated = 0').get().count;
  const simCount = db.prepare('SELECT COUNT(*) as count FROM transactions WHERE is_simulated = 1').get().count;

  // Daily trend last 7 days (WIB)
  const dailyTrends = db.prepare(`
    SELECT 
      DATE(created_at) as date,
      COALESCE(SUM(CASE WHEN category = 'Organik' THEN weight_kg ELSE 0 END), 0) as organic_kg,
      COALESCE(SUM(CASE WHEN category = 'Anorganik' THEN weight_kg ELSE 0 END), 0) as anorganic_kg,
      COALESCE(SUM(weight_kg), 0) as total_kg,
      COUNT(*) as count
    FROM transactions
    ${sourceFilterSql ? sourceFilterSql + ' AND' : 'WHERE'} created_at >= date('now', '+7 hours', '-7 days')
    GROUP BY DATE(created_at)
    ORDER BY date ASC
  `).all();

  // Category breakdown top items
  const topItems = db.prepare(`
    SELECT item_name, category, COUNT(*) as count, SUM(weight_gram) as total_grams
    FROM transactions
    ${sourceFilterSql}
    GROUP BY item_name, category
    ORDER BY total_grams DESC
    LIMIT 6
  `).all();

  return {
    ...totals,
    realCount,
    simCount,
    dailyTrends,
    topItems
  };
}

function getRecentTransactions(limit = 10, filterSource = 'all') {
  let whereClause = '';
  if (filterSource === 'real') {
    whereClause = 'WHERE is_simulated = 0';
  } else if (filterSource === 'simulated') {
    whereClause = 'WHERE is_simulated = 1';
  }

  return db.prepare(`
    SELECT * FROM transactions 
    ${whereClause}
    ORDER BY created_at DESC 
    LIMIT ?
  `).all(limit);
}

function getTransactionsFiltered(filters = {}) {
  let conditions = [];
  let params = [];

  if (filters.category && filters.category !== 'all') {
    conditions.push('category = ?');
    params.push(filters.category);
  }

  if (filters.source && filters.source !== 'all') {
    if (filters.source === 'real') {
      conditions.push('is_simulated = 0');
    } else if (filters.source === 'simulated') {
      conditions.push('is_simulated = 1');
    }
  }

  if (filters.search) {
    conditions.push('(item_name LIKE ? OR id LIKE ?)');
    params.push(`%${filters.search}%`, `%${filters.search}%`);
  }

  if (filters.startDate) {
    conditions.push('created_at >= ?');
    params.push(filters.startDate + ' 00:00:00');
  }

  if (filters.endDate) {
    conditions.push('created_at <= ?');
    params.push(filters.endDate + ' 23:59:59');
  }

  const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

  const total = db.prepare(`SELECT COUNT(*) as count FROM transactions ${whereClause}`).get(...params).count;

  const page = parseInt(filters.page) || 1;
  const limit = parseInt(filters.limit) || 15;
  const offset = (page - 1) * limit;

  const rows = db.prepare(`
    SELECT * FROM transactions
    ${whereClause}
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return {
    rows,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    }
  };
}

function recordTransaction(data) {
  const dateStr = formatWIB();

  // Generate transaction ID berdasarkan tanggal WIB
  const todayPrefix = `TRX-${dateStr.slice(0, 4)}${dateStr.slice(5, 7)}${dateStr.slice(8, 10)}`;
  const todayCount = db.prepare(`
    SELECT COUNT(*) as count FROM transactions WHERE id LIKE ?
  `).get(`${todayPrefix}%`).count;

  const txId = data.id || `${todayPrefix}-${String(todayCount + 1).padStart(3, '0')}`;
  const deviceId = data.device_id || 'ESP32-PESDEKU-01';
  const category = data.category === 'Organik' ? 'Organik' : 'Anorganik';
  const itemName = data.item_name || (category === 'Organik' ? 'Sampah Organik Umum' : 'Sampah Anorganik Umum');
  const weightGram = parseFloat(data.weight_gram) || 0;
  const weightKg = parseFloat((weightGram / 1000).toFixed(3));
  const isSimulated = data.is_simulated ? 1 : 0;
  const confidence = parseFloat(data.classification_confidence) || 98.0;

  // Retrieve device to get current bin levels
  const device = getDevice(deviceId);
  let orgLevel = device ? device.organic_bin_level : 40.0;
  let anorgLevel = device ? device.anorganic_bin_level : 45.0;

  // If specific bin levels are passed from ESP32/Sim, use them; otherwise increment slightly based on weight
  if (data.bin_level_organic !== undefined && data.bin_level_organic !== null) {
    orgLevel = parseFloat(data.bin_level_organic);
  } else if (category === 'Organik') {
    orgLevel = Math.min(100, Math.round((orgLevel + (weightGram / 120)) * 10) / 10);
  }

  if (data.bin_level_anorganic !== undefined && data.bin_level_anorganic !== null) {
    anorgLevel = parseFloat(data.bin_level_anorganic);
  } else if (category === 'Anorganik') {
    anorgLevel = Math.min(100, Math.round((anorgLevel + (weightGram / 120)) * 10) / 10);
  }

  // Servo angle: -45 deg for organic (Left), +45 deg for anorganic (Right)
  const servoAngle = category === 'Organik' ? -45 : 45;

  // Save transaction
  db.prepare(`
    INSERT INTO transactions (id, device_id, category, item_name, weight_gram, weight_kg, bin_level_organic, bin_level_anorganic, is_simulated, classification_confidence, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    txId,
    deviceId,
    category,
    itemName,
    weightGram,
    weightKg,
    orgLevel,
    anorgLevel,
    isSimulated,
    confidence,
    dateStr
  );

  // Update device status and levels
  db.prepare(`
    UPDATE devices 
    SET organic_bin_level = ?,
        anorganic_bin_level = ?,
        current_weight_gram = ?,
        servo_angle = ?,
        last_heartbeat = ?,
        status = 'online'
    WHERE id = ?
  `).run(orgLevel, anorgLevel, weightGram, servoAngle, dateStr, deviceId);

  // Insert log
  db.prepare(`
    INSERT INTO device_logs (device_id, log_type, message, created_at)
    VALUES (?, 'WEIGH', ?, ?)
  `).run(
    deviceId,
    `Penimbangan berhasil: [${category}] ${itemName} - ${weightGram}g (${weightKg}kg) [${isSimulated ? 'SIMULASI' : 'REAL ESP32'}]`,
    dateStr
  );

  return {
    id: txId,
    device_id: deviceId,
    category,
    item_name: itemName,
    weight_gram: weightGram,
    weight_kg: weightKg,
    bin_level_organic: orgLevel,
    bin_level_anorganic: anorgLevel,
    is_simulated: isSimulated,
    classification_confidence: confidence,
    servo_angle: servoAngle,
    created_at: dateStr
  };
}

function getDevice(deviceId = 'ESP32-PESDEKU-01') {
  return db.prepare('SELECT * FROM devices WHERE id = ?').get(deviceId);
}

function updateDeviceStatus(deviceId, payload) {
  const fields = [];
  const params = [];

  if (payload.status !== undefined) {
    fields.push('status = ?');
    params.push(payload.status);
  }
  if (payload.wifi_rssi !== undefined) {
    fields.push('wifi_rssi = ?');
    params.push(payload.wifi_rssi);
  }
  if (payload.ip_address !== undefined) {
    fields.push('ip_address = ?');
    params.push(payload.ip_address);
  }
  if (payload.organic_bin_level !== undefined) {
    fields.push('organic_bin_level = ?');
    params.push(payload.organic_bin_level);
  }
  if (payload.anorganic_bin_level !== undefined) {
    fields.push('anorganic_bin_level = ?');
    params.push(payload.anorganic_bin_level);
  }
  if (payload.hx711_status !== undefined) {
    fields.push('hx711_status = ?');
    params.push(payload.hx711_status);
  }
  if (payload.hx711_calibration_factor !== undefined) {
    fields.push('hx711_calibration_factor = ?');
    params.push(payload.hx711_calibration_factor);
  }
  if (payload.current_weight_gram !== undefined) {
    fields.push('current_weight_gram = ?');
    params.push(payload.current_weight_gram);
  }
  if (payload.servo_angle !== undefined) {
    fields.push('servo_angle = ?');
    params.push(payload.servo_angle);
  }

  fields.push('last_heartbeat = ?');
  params.push(formatWIB());
  params.push(deviceId);

  db.prepare(`UPDATE devices SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  return getDevice(deviceId);
}

function tareDevice(deviceId = 'ESP32-PESDEKU-01') {
  db.prepare(`UPDATE devices SET current_weight_gram = 0.0 WHERE id = ?`).run(deviceId);
  db.prepare(`INSERT INTO device_logs (device_id, log_type, message, created_at) VALUES (?, 'TARE', 'Sensor Load Cell HX711 di-tare (dikalibrasi ke 0 gram)', ?)`).run(deviceId, formatWIB());
  return { success: true, message: 'Load Cell berhasil di-tare ke 0 gram' };
}

function emptyBins(deviceId = 'ESP32-PESDEKU-01') {
  db.prepare(`UPDATE devices SET organic_bin_level = 0.0, anorganic_bin_level = 0.0 WHERE id = ?`).run(deviceId);
  db.prepare(`INSERT INTO device_logs (device_id, log_type, message, created_at) VALUES (?, 'INFO', 'Kapasitas tempat sampah dikosongkan (Organik: 0%, Anorganik: 0%)', ?)`).run(deviceId, formatWIB());
  return { success: true, message: 'Kapasitas tempat sampah Organik & Anorganik berhasil dikosongkan' };
}

function getDeviceLogs(limit = 20) {
  return db.prepare('SELECT * FROM device_logs ORDER BY id DESC LIMIT ?').all(limit);
}

function clearData(type = 'simulated') {
  if (type === 'simulated') {
    db.prepare('DELETE FROM transactions WHERE is_simulated = 1').run();
    db.prepare(`INSERT INTO device_logs (device_id, log_type, message, created_at) VALUES ('ESP32-PESDEKU-01', 'WARN', 'Data penimbangan simulasi dihapus oleh pengguna', ?)`).run(formatWIB());
    return { success: true, message: 'Data simulasi berhasil dibersihkan' };
  } else if (type === 'all') {
    db.prepare('DELETE FROM transactions').run();
    db.prepare(`INSERT INTO device_logs (device_id, log_type, message, created_at) VALUES ('ESP32-PESDEKU-01', 'WARN', 'Semua riwayat penimbangan dibersihkan', ?)`).run(formatWIB());
    return { success: true, message: 'Semua data riwayat berhasil dibersihkan' };
  }
}

function resetDemoData() {
  db.prepare('DELETE FROM transactions').run();
  seedSampleData();
  db.prepare(`UPDATE devices SET organic_bin_level = 38.0, anorganic_bin_level = 52.5, current_weight_gram = 0.0, servo_angle = 0, last_heartbeat = ? WHERE id = 'ESP32-PESDEKU-01'`).run(formatWIB());
  return { success: true, message: 'Database berhasil di-reset dengan data demo komprehensif' };
}

function sanitizeNetworkConfig(row) {
  if (!row) return null;
  return {
    id: row.id,
    ssid: row.ssid,
    has_password: Boolean(row.password && row.password.length > 0),
    server_url: row.server_url || null,
    status: row.status,
    status_message: row.status_message || null,
    created_at: row.created_at,
    applied_at: row.applied_at || null
  };
}

function getLatestNetworkConfig() {
  const row = db.prepare(`
    SELECT id, ssid, password, server_url, status, status_message, created_at, applied_at
    FROM device_network_config
    ORDER BY id DESC
    LIMIT 1
  `).get();
  return sanitizeNetworkConfig(row);
}

function queueNetworkConfig({ ssid, password = '', server_url = null }) {
  const nowWib = formatWIB();
  const cleanUrl = server_url ? String(server_url).trim().replace(/\/+$/, '') : null;

  const insertTx = db.transaction(() => {
    db.prepare(`
      UPDATE device_network_config
      SET status = 'failed',
          status_message = 'Digantikan oleh konfigurasi baru',
          applied_at = ?
      WHERE status = 'pending'
    `).run(nowWib);

    const info = db.prepare(`
      INSERT INTO device_network_config (ssid, password, server_url, status, status_message, created_at, applied_at)
      VALUES (?, ?, ?, 'pending', 'Menunggu sinkronisasi dari ESP32', ?, NULL)
    `).run(ssid, password, cleanUrl, nowWib);

    db.prepare(`
      INSERT INTO device_logs (device_id, log_type, message, created_at)
      VALUES ('ESP32-PESDEKU-01', 'INFO', ?, ?)
    `).run(
      `Konfigurasi jaringan baru dijadwalkan untuk SSID "${ssid}"${cleanUrl ? ` (Server: ${cleanUrl})` : ''}`,
      nowWib
    );

    return db.prepare(`
      SELECT id, ssid, password, server_url, status, status_message, created_at, applied_at
      FROM device_network_config
      WHERE id = ?
    `).get(info.lastInsertRowid);
  });

  return sanitizeNetworkConfig(insertTx());
}

function getPendingDeviceConfig() {
  return db.prepare(`
    SELECT id, ssid, password, server_url
    FROM device_network_config
    WHERE status = 'pending'
    ORDER BY id DESC
    LIMIT 1
  `).get() || null;
}

function ackDeviceConfig({ id, status, message = null }) {
  const nowWib = formatWIB();
  const existing = db.prepare('SELECT id, ssid FROM device_network_config WHERE id = ?').get(id);
  if (!existing) return null;

  const finalMessage = message
    ? String(message).trim()
    : (status === 'applied' ? 'Konfigurasi berhasil diterapkan di ESP32' : 'ESP32 gagal menerapkan konfigurasi');

  db.prepare(`
    UPDATE device_network_config
    SET status = ?,
        status_message = ?,
        applied_at = ?
    WHERE id = ?
  `).run(status, finalMessage, nowWib, id);

  db.prepare(`
    INSERT INTO device_logs (device_id, log_type, message, created_at)
    VALUES ('ESP32-PESDEKU-01', ?, ?, ?)
  `).run(
    status === 'applied' ? 'INFO' : 'WARN',
    `Sinkronisasi Wi-Fi #${id} (${existing.ssid}) -> ${status.toUpperCase()}: ${finalMessage}`,
    nowWib
  );

  const updated = db.prepare(`
    SELECT id, ssid, password, server_url, status, status_message, created_at, applied_at
    FROM device_network_config
    WHERE id = ?
  `).get(id);

  return sanitizeNetworkConfig(updated);
}

// Initialize on module load
initDb();

module.exports = {
  db,
  initDb,
  getDashboardStats,
  getRecentTransactions,
  getTransactionsFiltered,
  recordTransaction,
  getDevice,
  updateDeviceStatus,
  tareDevice,
  emptyBins,
  getDeviceLogs,
  clearData,
  resetDemoData,
  getLatestNetworkConfig,
  queueNetworkConfig,
  getPendingDeviceConfig,
  ackDeviceConfig
};