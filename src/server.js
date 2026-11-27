require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

console.log('[boot] PUBLIC_DIR:', PUBLIC_DIR);
console.log('[boot] exists:', fs.existsSync(PUBLIC_DIR));
if (fs.existsSync(PUBLIC_DIR)) {
  console.log('[boot] files:', fs.readdirSync(PUBLIC_DIR).join(', '));
}

app.use(cors());
app.use(express.json());

// API routes first
try { app.use('/api', require('./routes/auth')); console.log('[boot] loaded auth'); } catch (e) { console.error('[boot] auth:', e.message); }
try { app.use('/api', require('./routes/user')); console.log('[boot] loaded user'); } catch (e) { console.error('[boot] user:', e.message); }
try { app.use('/api/admin', require('./routes/admin')); console.log('[boot] loaded admin'); } catch (e) { console.error('[boot] admin:', e.message); }
try { app.use('/api/news', require('./routes/news')); console.log('[boot] loaded news'); } catch (e) { console.error('[boot] news:', e.message); }
app.use('/api/verify-account', require('./routes/verify'));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    time: new Date().toISOString(),
    publicDir: PUBLIC_DIR,
    files: fs.existsSync(PUBLIC_DIR) ? fs.readdirSync(PUBLIC_DIR) : []
  });
});

// Serve static files
app.use(express.static(PUBLIC_DIR));

// Explicit page routes
const PAGES = ['index.html','register.html','login.html','dashboard.html','withdraw.html','history.html','news.html','admin.html'];
PAGES.forEach(page => {
  app.get('/' + page, (req, res) => {
    const file = path.join(PUBLIC_DIR, page);
    if (fs.existsSync(file)) return res.sendFile(file);
    res.status(404).send('Missing: ' + page);
  });
});

// Root → index.html
app.get('/', (req, res) => {
  const file = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(file)) return res.sendFile(file);
  res.status(404).send('Missing index.html in ' + PUBLIC_DIR);
});

// Final fallback
app.use((req, res) => {
  res.status(404).send('Not found: ' + req.path);
});

app.listen(PORT, () => {
  console.log('==========================================');
  console.log(' URL: http://localhost:' + PORT);
  console.log(' Public dir: ' + PUBLIC_DIR);
  console.log('==========================================');
});
