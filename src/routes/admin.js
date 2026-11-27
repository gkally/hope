const express = require('express');
const router = express.Router();
const { loadUsers, saveUsers } = require('../utils/db');
const { hashPin, makeTxId, requireAdmin } = require('../utils/helpers');

router.use(requireAdmin);

// LIST USERS
router.get('/users', async (req, res) => {
  try {
    const users = (await loadUsers()).map(u => ({
      id: u.id, fullname: u.fullname, phone: u.phone, address: u.address,
      balance: u.balance || 0, monthlyAmount: u.monthlyAmount || 50000,
      createdAt: u.createdAt, transactions: u.transactions || []
    }));
    res.json({ users, count: users.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CREDIT
router.post('/credit', async (req, res) => {
  try {
    const { userId, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!userId || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'userId and a positive amount are required.' });
    }
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    user.balance = Number(user.balance || 0) + amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({
      id: makeTxId(), type: 'credit', amount: amt,
      description: description || 'Manual credit by admin',
      status: 'completed', createdAt: new Date().toISOString()
    });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// DEBIT
router.post('/debit', async (req, res) => {
  try {
    const { userId, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!userId || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'userId and a positive amount are required.' });
    }
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (Number(user.balance || 0) < amt) {
      return res.status(400).json({ error: 'User balance is lower than debit amount.' });
    }
    user.balance = Number(user.balance || 0) - amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({
      id: makeTxId(), type: 'debit', amount: amt,
      description: description || 'Manual debit by admin',
      status: 'completed', createdAt: new Date().toISOString()
    });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CREDIT BY IDENTIFIER
router.post('/credit-by-identifier', async (req, res) => {
  try {
    const { identifier, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!identifier || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'identifier and a positive amount are required.' });
    }
    const users = await loadUsers();
    const user = users.find(u => u.id === identifier || u.phone === identifier);
    if (!user) return res.status(404).json({ error: 'User not found by that ID or phone.' });
    user.balance = Number(user.balance || 0) + amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({
      id: makeTxId(), type: 'credit', amount: amt,
      description: description || 'Manual credit by admin',
      status: 'completed', createdAt: new Date().toISOString()
    });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance,
      user: { id: user.id, fullname: user.fullname, phone: user.phone } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// DEBIT BY IDENTIFIER
router.post('/debit-by-identifier', async (req, res) => {
  try {
    const { identifier, amount, description } = req.body || {};
    const amt = Number(amount);
    if (!identifier || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'identifier and a positive amount are required.' });
    }
    const users = await loadUsers();
    const user = users.find(u => u.id === identifier || u.phone === identifier);
    if (!user) return res.status(404).json({ error: 'User not found by that ID or phone.' });
    if (Number(user.balance || 0) < amt) {
      return res.status(400).json({ error: 'User balance is lower than debit amount.' });
    }
    user.balance = Number(user.balance || 0) - amt;
    user.transactions = user.transactions || [];
    user.transactions.unshift({
      id: makeTxId(), type: 'debit', amount: amt,
      description: description || 'Manual debit by admin',
      status: 'completed', createdAt: new Date().toISOString()
    });
    await saveUsers(users);
    res.json({ success: true, balance: user.balance,
      user: { id: user.id, fullname: user.fullname, phone: user.phone } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// RESET PIN
router.post('/reset-pin', async (req, res) => {
  try {
    const { userId, pin } = req.body || {};
    if (!userId || !pin) return res.status(400).json({ error: 'userId and pin are required.' });
    if (!/^\d{6}$/.test(String(pin))) return res.status(400).json({ error: 'PIN must be exactly 6 digits.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    user.pinHash = hashPin(pin);
    await saveUsers(users);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// DELETE USER
router.post('/delete-user', async (req, res) => {
  try {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId is required.' });
    const users = await loadUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx === -1) return res.status(404).json({ error: 'User not found.' });
    const [removed] = users.splice(idx, 1);
    await saveUsers(users);
    res.json({ success: true, removed: { id: removed.id, fullname: removed.fullname } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// BULK CREDIT
router.post('/bulk-credit', async (req, res) => {
  try {
    const { amount, description } = req.body || {};
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'A positive amount is required.' });
    }
    const users = await loadUsers();
    const now = new Date().toISOString();
    users.forEach(u => {
      u.balance = Number(u.balance || 0) + amt;
      u.transactions = u.transactions || [];
      u.transactions.unshift({
        id: makeTxId(), type: 'monthly', amount: amt,
        description: description || 'Renewed Hope Monthly Support',
        status: 'completed', createdAt: now
      });
    });
    await saveUsers(users);
    res.json({ success: true, count: users.length, amount: amt });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ALL TRANSACTIONS
router.get('/transactions', async (req, res) => {
  try {
    const users = await loadUsers();
    const all = [];
    users.forEach(u => {
      (u.transactions || []).forEach(t => {
        all.push(Object.assign({}, t, {
          userId: u.id, userName: u.fullname, userPhone: u.phone
        }));
      });
    });
    all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ transactions: all, count: all.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
