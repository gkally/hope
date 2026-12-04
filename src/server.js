const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const JSONBIN_BIN_ID = '6b0969371b390e1b559b39ad';
const JSONBIN_MASTER_KEY = '$2a$10$yAgKMt6GKitAdLZbY864Auu79zK7L6gKzLXAL7UPEZ/fRhWJX3/tW';
const JSONBIN_URL = 'https://api.jsonbin.io/v3/b/' + JSONBIN_BIN_ID;
const ADMIN_KEY = process.env.ADMIN_KEY || 'RH-ADMIN-2024';
const PAYSTACK_SECRET = 'sk_test_999eb073fd4cb2c47a96a39d827eded3e30d5d02';
const DB_FILE = path.join(__dirname, 'users.json');
let MEMORY_BANNED = [];

app.use(cors());
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// ================= UTILS =================
function hashPin(pin) { return crypto.createHash('sha256').update(String(pin)).digest('hex'); }
function makeToken() { return crypto.randomBytes(24).toString('hex'); }
function makeTxId() { return 'TX-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(); }
function makeUserId() { return 'RH-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(); }

function requireAdmin(req, res, next) {
  if (req.headers['x-admin-key'] !== ADMIN_KEY) return res.status(401).json({ error: 'Unauthorized' });
  next();
}

// ================= DATABASE (JSONBIN + LOCAL FALLBACK) =================
async function loadData() {
  try {
    const res = await fetch(JSONBIN_URL + '/latest', { headers: { 'X-Master-Key': JSONBIN_MASTER_KEY, 'X-Bin-Meta': 'false' } });
    if (res.ok) {
      const data = await res.json();
      const record = data.record || data;
      MEMORY_BANNED = Array.isArray(record.banned) ? record.banned : [];
      return {
        users: Array.isArray(record.users) ? record.users : [],
        banned: MEMORY_BANNED
      };
    }
  } catch (e) {
    console.warn('JSONBin fetch failed, using local backup.');
  }
  
  if (!fs.existsSync(DB_FILE)) return { users: [], banned: [] };
  try {
    const local = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return { users: local.users || [], banned: local.banned || [] };
  } catch { return { users: [], banned: [] }; }
}

async function saveData(data) {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2)); } catch (e) {}
  try {
    await fetch(JSONBIN_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': JSONBIN_MASTER_KEY },
      body: JSON.stringify(data)
    });
  } catch (e) {
    console.warn('JSONBin save failed, local backup saved.');
  }
}

// ================= PUBLIC ROUTES =================

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.post('/api/register', async (req, res) => {
  try {
    const { fullname, phone, address, pin } = req.body;
    if (!fullname || !phone || !address || !pin) return res.status(400).json({ error: 'All fields required.' });
    if (MEMORY_BANNED.includes(phone)) return res.status(403).json({ error: 'You have been banned from using this service.' });
    
    const data = await loadData();
    
    // 1. CHECK BAN LIST FIRST
    if (data.banned.includes(phone)) {
      return res.status(403).json({ error: 'You have been banned from using this service.' });
    }

    // 2. CHECK IF ALREADY REGISTERED
    if (data.users.find(u => u.phone === phone)) {
      return res.status(409).json({ error: 'Phone already registered.' });
    }
    
    // 3. CREATE USER
    const user = { id: makeUserId(), fullname, phone, address, pinHash: hashPin(pin), balance: 0, transactions: [], activationCode: null };
    data.users.push(user);
    
    await saveData(data);
    res.json({ success: true, token: makeToken(), user: { id: user.id, fullname, phone, address } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/login', async (req, res) => {
  try {
    const { phone, pin } = req.body;
    if (MEMORY_BANNED.includes(phone)) return res.status(403).json({ error: 'You have been banned from using this service.' });
    const data = await loadData();
    
    // 1. CHECK BAN LIST FIRST
    if (data.banned.includes(phone)) {
      return res.status(403).json({ error: 'You have been banned from using this service.' });
    }

    // 2. CHECK LOGIN
    const user = data.users.find(u => u.phone === phone);
    if (!user) return res.status(404).json({ error: 'No account found with this phone number.' });
    if (user.pinHash !== hashPin(pin)) return res.status(401).json({ error: 'Invalid PIN.' });
    
    res.json({ success: true, token: makeToken(), user: { id: user.id, fullname: user.fullname, phone: user.phone, address: user.address } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/balance', async (req, res) => {
  const data = await loadData();
  const user = data.users.find(u => u.id === req.query.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ balance: user.balance || 0 });
});

app.get('/api/transactions', async (req, res) => {
  const data = await loadData();
  const user = data.users.find(u => u.id === req.query.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ balance: user.balance || 0, transactions: user.transactions || [] });
});

app.get('/api/verify-account', async (req, res) => {
  try {
    const { account_number, bank_code } = req.query;
    const r = await fetch(`https://api.paystack.co/bank/resolve?account_number=${account_number}&bank_code=${bank_code}`, { headers: { 'Authorization': `Bearer ${PAYSTACK_SECRET}` } });
    const data = await r.json();
    if (data.status) return res.json({ account_name: data.data.account_name });
    return res.status(400).json({ error: data.message });
  } catch (err) { res.status(500).json({ error: 'Network error.' }); }
});

app.post('/api/withdraw', async (req, res) => {
  try {
    const { userId, amount, bankCode, bankName, accountNumber, accountName, activationCode } = req.body;
    const data = await loadData();
    const user = data.users.find(u => u.id === userId);
    
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const dbCode = String(user.activationCode || '').trim();
    const inputCode = String(activationCode || '').trim();

    if (!dbCode || dbCode !== inputCode) {
      return res.status(403).json({ error: 'Invalid activation code. Please contact support.' });
    }

    const amt = Number(amount);
    if (amt > user.balance) return res.status(400).json({ error: 'Insufficient funds.' });

    user.balance -= amt;
    user.transactions.unshift({
      id: makeTxId(), type: 'withdrawal', amount: amt, bankName, bankCode, accountNumber, accountName, status: 'processing', createdAt: new Date().toISOString()
    });

    await saveData(data);
    res.json({ success: true, balance: user.balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ================= ADMIN ROUTES =================

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  const data = await loadData();
  res.json({ users: data.users });
});

app.post('/api/admin/generate-code', requireAdmin, async (req, res) => {
  const { userId } = req.body;
  const data = await loadData();
  const user = data.users.find(u => u.id === userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const newCode = String(Math.floor(100000 + Math.random() * 900000));
  user.activationCode = newCode;
  
  await saveData(data);
  res.json({ success: true, code: newCode });
});

app.post('/api/admin/credit', requireAdmin, async (req, res) => {
  const { userId, amount, description } = req.body;
  const data = await loadData();
  const user = data.users.find(u => u.id === userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const amt = Number(amount);
  user.balance += amt;
  user.transactions.unshift({ id: makeTxId(), type: 'credit', amount: amt, description, status: 'completed', createdAt: new Date().toISOString() });
  await saveData(data);
  res.json({ success: true, balance: user.balance });
});

app.post('/api/admin/debit', requireAdmin, async (req, res) => {
  const { userId, amount, description } = req.body;
  const data = await loadData();
  const user = data.users.find(u => u.id === userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const amt = Number(amount);
  user.balance -= amt;
  user.transactions.unshift({ id: makeTxId(), type: 'debit', amount: amt, description, status: 'completed', createdAt: new Date().toISOString() });
  await saveData(data);
  res.json({ success: true, balance: user.balance });
});

app.post('/api/admin/reset-pin', requireAdmin, async (req, res) => {
  const { userId, pin } = req.body;
  const data = await loadData();
  const user = data.users.find(u => u.id === userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  user.pinHash = hashPin(pin);
  await saveData(data);
  res.json({ success: true });
});

app.post('/api/admin/process-withdrawal', requireAdmin, async (req, res) => {
  const { userId, transactionId, action } = req.body;
  const data = await loadData();
  const user = data.users.find(u => u.id === userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  
  const tx = user.transactions.find(t => t.id === transactionId);
  if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
  
  if (action === 'approve') {
    tx.status = 'completed';
  } else {
    tx.status = 'failed';
    user.balance += tx.amount;
  }
  await saveData(data);
  res.json({ success: true });
});

// ================= BAN SYSTEM (DELETE ROUTE) =================
app.post('/api/admin/delete-user', requireAdmin, async (req, res) => {
  const { userId } = req.body;
  const data = await loadData();
  
  const userToBan = data.users.find(u => u.id === userId);
  
  if (userToBan) {
    // Add to ban list if not already there
    if (!data.banned.includes(userToBan.phone)) {
      data.banned.push(userToBan.phone);
    }
  }
  
  // Remove from active users
  data.users = data.users.filter(u => u.id !== userId);
  
  await saveData(data);
  res.json({ success: true });
});

// ================= SPA FALLBACK =================
app.use((req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

app.listen(PORT, () => console.log('Server running on port ' + PORT));
