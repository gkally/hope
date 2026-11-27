const express = require('express');
const router = express.Router();
const { loadUsers, saveUsers } = require('../utils/db');
const { makeTxId } = require('../utils/helpers');

// BALANCE
router.get('/balance', async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ error: 'userId is required.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json({ balance: user.balance || 0, monthlyAmount: user.monthlyAmount || 50000 });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// WITHDRAW
router.post('/withdraw', async (req, res) => {
  try {
    const { userId, amount, bankCode, bankName, accountNumber, accountName, activationCode } = req.body || {};
    if (!userId || !amount || !bankCode || !accountNumber) {
      return res.status(400).json({ error: 'Missing required withdrawal details.' });
    }
    if (activationCode !== '338989') {
      return res.status(403).json({ error: 'Incorrect activation code.' });
    }
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid amount.' });
    if (amt > (user.balance || 0)) return res.status(400).json({ error: 'Insufficient funds.' });

    user.balance = (user.balance || 0) - amt;
    user.transactions = user.transactions || [];
    const tx = {
      id: makeTxId(),
      type: 'withdrawal',
      amount: amt,
      bankName: bankName || '',
      bankCode: bankCode || '',
      accountNumber: accountNumber || '',
      accountName: accountName || '',
      status: 'processing',
      createdAt: new Date().toISOString()
    };
    user.transactions.unshift(tx);
    await saveUsers(users);
    res.json({ success: true, balance: user.balance, transaction: tx });
  } catch (e) {
    res.status(500).json({ error: 'Withdrawal failed: ' + e.message });
  }
});

// TRANSACTIONS
router.get('/transactions', async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) return res.status(400).json({ error: 'userId is required.' });
    const users = await loadUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json({ balance: user.balance || 0, transactions: user.transactions || [] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
