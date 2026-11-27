const crypto = require('crypto');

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

const ADMIN_KEY = process.env.ADMIN_KEY || 'RH-ADMIN-2024';
function requireAdmin(req, res, next) {
  if (req.headers['x-admin-key'] !== ADMIN_KEY) {
    return res.status(401).json({ error: 'Unauthorized: invalid admin key.' });
  }
  next();
}

module.exports = { hashPin, makeToken, makeTxId, makeUserId, requireAdmin, ADMIN_KEY };
