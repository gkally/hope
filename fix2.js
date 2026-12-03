const fs = require('fs');
const file = 'src/public/admin.html';
let content = fs.readFileSync(file, 'utf8');

// Look for the prompt logic
if (content.includes("prompt('Enter admin key:')) {
  content = content.replace("const k = prompt('Enter admin key:');", "adminKey = prompt('Enter Admin Key (Default: RH-ADMIN-2024):');");
  content = content.replace("if (!k) { window.location.href = 'index.html'; }", "if (!adminKey) { window.location.href = 'index.html'; return; }");
  content = content.replace("adminKey = k;", "");
  fs.writeFileSync(file, content);
  console.log('✅ Fixed the old prompt!');
} else if (content.includes("prompt('Enter Admin Key (Default: RH-ADMIN-2024):')")) {
  console.log('✅ The correct prompt is already there. You are good to go!');
} else {
  console.log('⚠️ It looks completely different. Let me know.');
}
