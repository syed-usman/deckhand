// Regenerates docs/screenshots/*.png from preview mode (fake session, no Claude needed).
// Usage: npm run preview  (in another terminal), then:  npx electron scripts/screenshots.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const URL = process.env.PREVIEW_URL || 'http://127.0.0.1:5178/src/renderer/index.html';
const OUT = path.join(__dirname, '..', 'docs', 'screenshots');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: true, frame: false });
  await win.loadURL(URL);
  const js = (code) => win.webContents.executeJavaScript(code);
  const key = (type, k) => js(`window.dispatchEvent(new KeyboardEvent('${type}', { key: '${k}', bubbles: true }))`);
  const press = async (k) => { await key('keydown', k); await key('keyup', k); };
  const shot = async (name) => { await wait(450); fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG()); console.log('saved', name); };

  await wait(1200);
  // A fresh profile starts with the tutorial: capture step 3, then skip it with START.
  await press('Enter'); await wait(900); await press('Escape'); await wait(900); await press('ArrowUp'); await press('ArrowLeft');
  await shot('tutorial');
  await press('F4');
  await wait(600);
  await shot('home');
  await press('Enter');
  await wait(900);
  await js(`document.querySelector('.term-pane.active textarea')?.focus()`);
  win.webContents.insertText('fix the player speed');
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
  win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
  await wait(2400);
  await shot('permission');
  await key('keydown', 'F2');
  await key('keydown', 'ArrowRight');
  await shot('wheel');
  await key('keyup', 'F2');
  await wait(2200);
  await js(`(() => { const c = document.getElementById('composer'); c.hidden = false; c.classList.add('listening');
    document.getElementById('composer-text').value = 'Add a boost power-up that doubles the player speed for five seconds';
    document.querySelectorAll('#levels i').forEach((b, i) => b.style.height = (4 + Math.abs(Math.sin(i * 0.7)) * 26) + 'px'); })()`);
  await shot('voice');
  await js(`document.getElementById('composer').hidden = true`);
  await press('F1');
  await shot('controls');
  app.quit();
});
