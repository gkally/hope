const fs = require('fs');
const path = require('path');

const JSONBIN_BIN_ID = '6b0969371b390e1b559b39ad';
const JSONBIN_MASTER_KEY = '$2a$10$yAgKMt6GKitAdLZbY864Auu79zK7L6gKzLXAL7UPEZ/fRhWJX3/tW';
const JSONBIN_URL = 'https://api.jsonbin.io/v3/b/' + JSONBIN_BIN_ID;

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'users.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

async function loadUsers() {
  try {
    const res = await fetch(JSONBIN_URL + '/latest', {
      headers: {
        'X-Master-Key': JSONBIN_MASTER_KEY,
        'X-Bin-Meta': 'false'
      }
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
      headers: {
        'Content-Type': 'application/json',
        'X-Master-Key': JSONBIN_MASTER_KEY
      },
      body: JSON.stringify({ users })
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn('[db] JSONBin save returned', res.status, text.slice(0, 120));
    }
  } catch (e) {
    console.warn('[db] JSONBin save failed (local backup kept):', e.message);
  }
}

module.exports = { loadUsers, saveUsers };
