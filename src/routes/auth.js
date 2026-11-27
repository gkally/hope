const express = require('express');
const router = express.Router();
const { loadUsers, saveUsers } = require('../utils/db');
const { hashPin, makeToken, makeUserId } = require('../utils/helpers');

// REGISTER
router.post('/register', async (req, res) => {
  try {
    const { fullname, phone, address, pin } = req.body || {};
    if (!fullname || !phone || !address || !pin) {
      return res.status(400).json({ error: 'All fields are required.' });
    }
    if (!/^\d{6}$/.test(String(pin))) {
      return res.status(400).json({ error: 'PIN must be exactly 6 digits.' });
    }
    const users = await loadUsers();
    if (users.find(u => u.phone === phone)) {
      return res.status(409).json({ error: 'This phone number is already registered.' });
    }
    const user = {
      id: makeUserId(),
      fullname: String(fullname).trim(),
      phone: String(phone).trim(),
      address: String(address).trim(),
      pinHash: hashPin(pin),
      createdAt: new Date().toISOString(),
      balance: 0,
      monthlyAmount: 50000,
      transactions: []
    };
    users.push(user);
    await saveUsers(users);
    res.json({
      success: true,
      token: makeToken(),
      user: { id: user.id, fullname: user.fullname, phone: user.phone, address: user.address }
    });
  } catch (e) {
    res.status(500).json({ error: 'Registration failed: ' + e.message });
  }
});

// LOGIN
router.post('/login', async (req, res) => {
  try {
    const { phone, pin } = req.body || {};
    if (!phone || !pin) return res.status(400).json({ error: 'Phone and PIN are required.' });
    const users = await loadUsers();
    const user = users.find(u => u.phone === phone);
    if (!user || user.pinHash !== hashPin(pin)) {
      return res.status(401).json({ error: 'Invalid phone number or PIN.' });
    }
    res.json({
      success: true,
      token: makeToken(),
      user: { id: user.id, fullname: user.fullname, phone: user.phone, address: user.address }
    });
  } catch (e) {
    res.status(500).json({ error: 'Login failed: ' + e.message });
  }
});

module.exports = router;
