// Regenerates docs/screenshots/*.png from preview mode (fake session, no Claude needed).
// Usage: npm run preview  (in another terminal), then:  npx electron scripts/screenshots.cjs
// Each shot is a ?s=<state> demo of the renderer (see demoScreen() in src/renderer/js/app.js).
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const URL = process.env.PREVIEW_URL || 'http://127.0.0.1:5178/src/renderer/index.html';
const OUT = path.join(__dirname, '..', 'docs', 'screenshots');
const SHOTS = { home: 1800, permission: 5000, ring: 1800, voice: 1800, changes: 1800, controls: 1800, tutorial: 1800 };
const STATE = { permission: 'ask', controls: 'help', tutorial: 'tour' };

// A fresh profile each run, so the shots show the defaults (theme, size), not saved choices.
app.setPath('userData', fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'deckhand-shots-')));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: false });
  for (const [name, wait] of Object.entries(SHOTS)) {
    await win.loadURL(`${URL}?s=${STATE[name] || name}`);
    await new Promise((r) => setTimeout(r, wait));
    fs.writeFileSync(path.join(OUT, `${name}.png`), (await win.webContents.capturePage()).toPNG());
    console.log('saved', name);
  }
  app.quit();
});
