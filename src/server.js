const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// ====== HARDCODED JSONBIN CREDENTIALS ======
const JSONBIN_BIN_ID = '6b0969371b390e1b559b39ad';
const JSONBIN_MASTER_KEY = '$2a$10$yAgKMt6GKitAdLZbY864Auu79zK7L6gKzLXAL7UPEZ/fRhWJX3/tW';
const JSONBIN_URL = 'https://api.jsonbin.io/v3/b/' + JSONBIN_BIN_ID;

// ====== ADMIN KEY ======
const ADMIN_KEY = process.env.ADMIN_KEY || 'RH-ADMIN-2024';

// ====== PAYSTACK SECRET ======
const PAYSTACK_SECRET = 'sk_test_999eb073fd4cb2c47a96a39d827eded3e30d5d02';

// ====== LOCAL BACKUP FILE ======
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'users.json');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ====== MIDDLEWARE ======
app.use(cors());
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// ====== UTILS ======
function hashPin(pin) {
  return crypto.createHash('sha256').update(String(pin)).digest('hex');
}
function makeToken() {
  return crypto.randomBytes(24).toString('hex');
}
function makeTxId() {
  return 'TX-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}
function makeUserId() {
  return 'RH-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}
function requireAdmin(req, res, next) {
  if (req.headers['x-admin-key'] !== ADMIN_KEY) {
    return res.status(401).json({ error: 'Unauthorized: invalid admin key.' });
  }
  next();
}

// ====== JSONBIN HELPERS ======
async function loadUsers() {
  try {
    const res = await fetch(JSONBIN_URL + '/latest', {
      headers: { 'X-Master-Key': JSONBIN_MASTER_KEY, 'X-Bin-Meta': 'false' }
    });
    if (res.ok) {
      const data = await res.json();
      const record = data && (data.record !== undefined ? data.record : data);
      let users = [];
      if (Array.isArray(record)) users = record;
      else if (record && Array.isArray(record.users)) users = record.users;
      if (Array.isArray(users)) {
        try { fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2)); } catch (e) {}
        return users;
      }
    }
  } catch (e) {
    console.warn('[db] JSONBin load failed, using local backup:', e.message);
  }
  if (!fs.existsSync(DB_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { return []; }
}

async function saveUsers(users) {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(users, null, 2)); } catch (e) {}
  try {
    const res = await fetch(JSONBIN_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Master-Key': JSONBIN_MASTER_KEY },
      body: JSON.stringify({ users })
    });
    if (!res.ok) console.warn('[db] JSONBin save returned', res.status);
  } catch (e) {
    console.warn('[db] JSONBin save failed (local backup kept):', e.message);
  }
}

// ================= PUBLIC ROUTES =================

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

app.post('/api/register', async (req, res) => {
  try {
    const { fullname, phone, address, pin } = req.body || {};
    if (!fullname || !phone || !address || !pin) return res.status(400).json({ error: 'All fields are required.' });
    if (!/^\d{6}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be exactly 6 digits.' });

    const users = await loadUsers();
    if (users.find(u => u.phone === phone)) return res.status(409).json({ error: 'This phone number is already registered.' });

    const user = {
      id: makeUserId(), fullname: String(fullname).trim(), phone: String(phone).trim(), address: String(address).trim(),
      pinHash: hashPin(pin), createdAt: new Date().toISOString(), balance: 0, monthlyAmount: 50000, transactions: [], activationCode: null
    };
    users.push(user);
    await saveUsers(users);
    res.json({ success: true, token: makeToken(), user: { id: user.id, fullname: user.fullname, phone: user.phone, address: user.address } });
  } catch (e) { res.status(500).json({ error: 'Registration failed: ' + e.message }); }
});

app.post('/api/login', async (req, res) => {
  try {
    const { phone, pin } = req.body || {};
    if (!phone || !pin) return res.status(400).json({ error: 'Phone and PIN are required.' });
    const users = await loadUsers();
    const user = users.find(u => u.phone === phone);
    if (!user || user.pinHash !== hashPin(pin)) return res.status(401).json({ error: 'Invalid phone number or PIN.' });
    res.json({ success: true, token: makeToken(), user: { id: user.id, fullname: user.fullname, phone: user.phone, address: user.address } });
  } catch (e) { res.status(500).json({ error: 'Login failed: ' + e.message }); }
});

app.get('/api/balance', async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ error: 'userId is required.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json({ balance: user.balance || 0, monthlyAmount: user.monthlyAmount || 50000 });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/transactions', async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ error: 'userId is required.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json({ balance: user.balance || 0, transactions: user.transactions || [] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// WITHDRAW (Create Request & Verify Code)
app.post('/api/withdraw', async (req, res) => {
  try {
    const { userId, amount, bankCode, bankName, accountNumber, accountName, activationCode } = req.body || {};
    if (!userId || !amount || !bankCode || !accountNumber || !activationCode) return res.status(400).json({ error: 'Missing details.' });
    
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Check the activation code against the database
    if (!user.activationCode || String(user.activationCode).trim() !== String(activationCode).trim()) {
      return res.status(403).json({ error: 'Invalid activation code. Please contact support.' });
    }

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid amount.' });
    if (amt > (user.balance || 0)) return res.status(400).json({ error: 'Insufficient funds.' });

    // Deduct balance immediately
    user.balance = (user.balance || 0) - amt;
    
    // NOTE: We DO NOT clear the activation code here anymore.
    // This allows the user to use the same code for future withdrawals.

    user.transactions = user.transactions || [];
    const tx = {
      id: makeTxId(), type: 'withdrawal', amount: amt, bankName: bankName || '', bankCode: bankCode || '',
      accountNumber: accountNumber || '', accountName: accountName || '', status: 'processing', createdAt: new Date().toISOString()
    };
    user.transactions.unshift(tx);
    await saveUsers(users);
    res.json({ success: true, balance: user.balance, transaction: tx });
  } catch (e) { res.status(500).json({ error: 'Withdrawal failed: ' + e.message }); }
});

app.get('/api/verify-account', async (req, res) => {
  const { account_number, bank_code } = req.query;
  if (!account_number || !bank_code) return res.status(400).json({ error: 'Missing details.' });
  try {
    const response = await fetch(`https://api.paystack.co/bank/resolve?account_number=${account_number}&bank_code=${bank_code}`, {
      headers: { 'Authorization': `Bearer ${PAYSTACK_SECRET}` }
    });
    const data = await response.json();
    if (data.status && data.data && data.data.account_name) {
      return res.json({ account_name: data.data.account_name });
    }
    return res.status(400).json({ error: data.message || 'Account not found.' });
  } catch (err) { return res.status(500).json({ error: 'Network error.' }); }
});

app.get('/api/news', async (req, res) => {
  try {
    const r = await fetch('https://gnews.io/api/v4/top-headlines?category=general&lang=en&country=ng&max=10&apikey=demo');
    if (!r.ok) throw new Error('upstream');
    const data = await r.json();
    res.json({ articles: (data.articles || []).map(a => ({ title: a.title, description: a.description, url: a.url, source: (a.source && a.source.name) || 'News', publishedAt: a.publishedAt, urlToImage: a.image })) });
  } catch (e) { res.status(502).json({ error: 'News temporarily unavailable.', articles: [] }); }
});

// ================= ADMIN ROUTES =================

// GENERATE ACTIVATION CODE
app.post('/api/admin/generate-code', requireAdmin, async (req, res) => {
  try {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId is required.' });

    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Generate a random 6-digit code
    const newCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.activationCode = String(newCode);
    
    await saveUsers(users);
    res.json({ success: true, code: newCode });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const users = (await loadUsers()).map(u => ({
      id: u.id, fullname: u.fullname, phone: u.phone, address: u.address,
      balance: u.balance || 0, monthlyAmount: u.monthlyAmount || 50000, createdAt: u.createdAt, transactions: u.transactions || [], activationCode: u.activationCode
    }));
    res.json({ users, count: users.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/credit', requireAdmin, async (req, res) => {
  try {
    const { userId, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!userId || !Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid details.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    user.balance = Number(user.balance || 0) + amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({ id: makeTxId(), type: 'credit', amount: amt, description: description || 'Manual credit by admin', status: 'completed', createdAt: new Date().toISOString() });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/debit', requireAdmin, async (req, res) => {
  try {
    const { userId, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!userId || !Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid details.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (Number(user.balance || 0) < amt) return res.status(400).json({ error: 'User balance is lower than debit amount.' });

    user.balance = Number(user.balance || 0) - amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({ id: makeTxId(), type: 'debit', amount: amt, description: description || 'Manual debit by admin', status: 'completed', createdAt: new Date().toISOString() });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/credit-by-identifier', requireAdmin, async (req, res) => {
  try {
    const { identifier, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!identifier || !Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid details.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === identifier || u.phone === identifier);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    user.balance = Number(user.balance || 0) + amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({ id: makeTxId(), type: 'credit', amount: amt, description: description || 'Manual credit by admin', status: 'completed', createdAt: new Date().toISOString() });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance, user: { id: user.id, fullname: user.fullname, phone: user.phone } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/debit-by-identifier', requireAdmin, async (req, res) => {
  try {
    const { identifier, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!identifier || !Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid details.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === identifier || u.phone === identifier);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (Number(user.balance || 0) < amt) return res.status(400).json({ error: 'User balance is lower than debit amount.' });

    user.balance = Number(user.balance || 0) - amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({ id: makeTxId(), type: 'debit', amount: amt, description: description || 'Manual debit by admin', status: 'completed', createdAt: new Date().toISOString() });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance, user: { id: user.id, fullname: user.fullname, phone: user.phone } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/reset-pin', requireAdmin, async (req, res) => {
  try {
    const { userId, pin } = req.body || {};
    if (!userId || !pin || !/^\d{6}$/.test(String(pin))) return res.status(400).json({ error: 'Valid userId and 6-digit PIN required.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    user.pinHash = hashPin(pin);
    await saveUsers(users);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/delete-user', requireAdmin, async (req, res) => {
  try {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId required.' });
    const users = await loadUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) return res.status(404).json({ error: 'User not found.' });
    const [removed] = users.splice(idx, 1);
    await saveUsers(users);
    res.json({ success: true, removed: { id: removed.id, fullname: removed.fullname } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/bulk-credit', requireAdmin, async (req, res) => {
  try {
    const { amount, description } = req.body || {};
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Positive amount required.' });
    const users = await loadUsers();
    const now = new Date().toISOString();
    users.forEach(u => {
      u.balance = Number(u.balance || 0) + amt;
      u.transactions = u.transactions || [];
      u.transactions.unshift({ id: makeTxId(), type: 'monthly', amount: amt, description: description || 'Renewed Hope Monthly Support', status: 'completed', createdAt: now });
    });
    await saveUsers(users);
    res.json({ success: true, count: users.length, amount: amt });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/transactions', requireAdmin, async (req, res) => {
  try {
    const users = await loadUsers();
    const all = [];
    users.forEach(u => {
      (u.transactions || []).forEach(t => {
        all.push(Object.assign({}, t, { userId: u.id, userName: u.fullname, userPhone: u.phone }));
      });
    });
    all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ transactions: all, count: all.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// PROCESS WITHDRAWAL (APPROVE / DECLINE)
app.post('/api/admin/process-withdrawal', requireAdmin, async (req, res) => {
  try {
    const { userId, transactionId, action } = req.body || {};
    if (!userId || !transactionId || !action) return res.status(400).json({ error: 'Missing required details.' });

    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    user.transactions = user.transactions || [];
    const tx = user.transactions.find(t => t.id === transactionId);
    
    if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
    if (tx.status !== 'processing') return res.status(400).json({ error: 'Transaction is already ' + tx.status });

    if (action === 'approve') {
      tx.status = 'completed';
    } else if (action === 'decline') {
      tx.status = 'failed';
      user.balance = Number(user.balance || 0) + Number(tx.amount);
    } else {
      return res.status(400).json({ error: 'Invalid action.' });
    }

    await saveUsers(users);
    res.json({ success: true, status: tx.status, balance: user.balance });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ====== FALLBACK ROUTES ======
const PAGES = ['index.html','register.html','login.html','dashboard.html','withdraw.html','history.html','news.html','admin.html','claim.html','activation.html','admin-login.html'];
PAGES.forEach(page => {
  app.get('/' + page, (req, res) => {
    const file = path.join(PUBLIC_DIR, page);
    if (fs.existsSync(file)) return res.sendFile(file);
    res.status(404).send('Missing: ' + page);
  });
});

app.get('/', (req, res) => {
  const file = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(file)) return res.sendFile(file);
  res.status(404).send('Missing index.html');
});

app.use((req, res) => {
  res.status(404).send('Not found');
});

// ====== START ======
app.listen(PORT, () => {
  console.log('==========================================');
  console.log(' Renewed Hope server is running');
  console.log(' URL:        http://localhost:' + PORT);
  console.log(' Public dir: ' + PUBLIC_DIR);
  console.log(' Admin key:  ' + ADMIN_KEY);
  console.log('==========================================');
});
