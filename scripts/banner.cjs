// Renders docs/art/banner.html to docs/art/banner.png (README, 2x) and docs/art/social.png
// (GitHub social preview, 1280×640). Usage: npx electron scripts/banner.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'docs', 'art');
app.whenReady().then(async () => {
  // Run with --force-device-scale-factor=2 for a sharp README banner; the preview is scaled down.
  const win = new BrowserWindow({ width: 1280, height: 640, useContentSize: true, show: false });
  await win.loadFile(path.join(DIR, 'banner.html'));
  await new Promise((r) => setTimeout(r, 800));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(DIR, 'banner.png'), img.toPNG());
  fs.writeFileSync(path.join(DIR, 'social.png'), img.resize({ width: 1280, height: 640, quality: 'best' }).toPNG());
  console.log('saved', img.getSize());
  app.quit();
});
