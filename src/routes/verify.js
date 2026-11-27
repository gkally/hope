const express = require('express');
const router = express.Router();

router.get('/', async (req, res) => {
  const { account_number, bank_code } = req.query;
  if (!account_number || !bank_code) {
    return res.status(400).json({ error: 'account_number and bank_code are required.' });
  }
  const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET;
  if (!PAYSTACK_SECRET) {
    return res.status(500).json({ error: 'Verification not configured.' });
  }
  try {
    const r = await fetch(
      'https://api.paystack.co/bank/resolve?account_number=' +
      encodeURIComponent(account_number) +
      '&bank_code=' + encodeURIComponent(bank_code),
      { headers: { 'Authorization': 'Bearer ' + PAYSTACK_SECRET } }
    );
    const data = await r.json();
    if (!r.ok || !data.status || !data.data || !data.data.account_name) {
      return res.status(404).json({ error: (data && data.message) || 'Account not found.' });
    }
    res.json({ account_name: data.data.account_name });
  } catch (e) {
    res.status(500).json({ error: 'Verification failed: ' + e.message });
  }
});

module.exports = router;
