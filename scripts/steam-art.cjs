// Renders Deckhand's Steam library artwork into build/steam/ (run with electron, any display):
//   npx electron scripts/steam-art.cjs
// portrait 600x900, wide 920x430, hero 1920x620, logo 1280x720 (transparent), icon 256x256.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'steam');
const font = (p) => 'file://' + path.join(ROOT, 'node_modules', p);
const ICON = fs.readFileSync(path.join(ROOT, 'build', 'icon.svg'), 'utf8').replace(/<!--.*?-->/gs, '');

const CSS = `
@font-face { font-family: Lilex; src: url(${font('@fontsource-variable/lilex/files/lilex-latin-wght-normal.woff2')}); font-weight: 100 900; }
@font-face { font-family: Plex; src: url(${font('@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2')}); font-weight: 400; }
@font-face { font-family: Plex; src: url(${font('@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2')}); font-weight: 600; }
* { box-sizing: border-box; } html, body { margin: 0; }
body { width: var(--w); height: var(--h); overflow: hidden; background: #282c33; color: #dce0e5; font-family: Lilex, monospace; position: relative; }
.grid { position: absolute; inset: 0; background-image: linear-gradient(#ffffff06 1px, transparent 1px), linear-gradient(90deg, #ffffff06 1px, transparent 1px); background-size: 32px 32px; }
.glow { position: absolute; border-radius: 50%; filter: blur(80px); background: #74ade82e; }
.term { position: absolute; font-size: 22px; line-height: 1.7; color: #7d8799; white-space: pre; }
.term b { color: #74ade8; font-weight: 600; } .term g { color: #a1c181; } .term y { color: #dec184; } .term w { color: #a9afbc; }
.word { font-weight: 700; letter-spacing: -0.02em; color: #dce0e5; }
.word span { color: #74ade8; }
.tag { font-family: Plex, sans-serif; color: #a9afbc; }
.icon svg { width: 100%; height: 100%; display: block; }
`;
const LINES = `<b>❯</b> <w>make the boss slower and add a health bar</w>
<g>●</g> Update(src/enemies/boss.ts)
  <g>+ speed = BASE_SPEED * 0.66;</g>
  <g>+ this.hp = new HealthBar(this, 900);</g>
<y>●</y> Bash(npm test)  <g>✓ 48 passed</g>
<b>❯</b> <w>commit it</w>
<g>●</g> feat: slower boss with a health bar`;

const PAGES = {
  portrait: [600, 900, `<div class="grid"></div><div class="glow" style="left:60px;top:120px;width:480px;height:420px"></div>
    <div class="icon" style="position:absolute;left:170px;top:170px;width:260px;height:260px">${ICON}</div>
    <div class="word" style="position:absolute;left:0;right:0;top:470px;text-align:center;font-size:76px">deck<span>hand</span></div>
    <div class="tag" style="position:absolute;left:60px;right:60px;top:575px;text-align:center;font-size:27px;line-height:1.4">Claude Code,<br>played with a controller</div>
    <div class="term" style="left:44px;bottom:40px;font-size:17px">${LINES.split('\n').slice(0, 4).join('\n')}</div>`],
  wide: [920, 430, `<div class="grid"></div><div class="glow" style="left:40px;top:40px;width:420px;height:340px"></div>
    <div class="icon" style="position:absolute;left:70px;top:95px;width:240px;height:240px">${ICON}</div>
    <div class="word" style="position:absolute;left:350px;top:120px;font-size:96px">deck<span>hand</span></div>
    <div class="tag" style="position:absolute;left:356px;top:252px;font-size:29px">Claude Code, played with a controller</div>`],
  hero: [1920, 620, `<div class="grid"></div><div class="glow" style="left:980px;top:60px;width:760px;height:480px"></div>
    <div class="term" style="left:1010px;top:150px;font-size:26px">${LINES}</div>`],
  logo: [1280, 720, `<div class="icon" style="position:absolute;left:40px;top:240px;width:240px;height:240px">${ICON}</div>
    <div class="word" style="position:absolute;left:320px;top:262px;font-size:150px;text-shadow:0 4px 24px #0009">deck<span>hand</span></div>`],
  icon: [256, 256, `<div class="icon" style="position:absolute;inset:0">${ICON}</div>`],
};

app.on('window-all-closed', () => {}); // windows come and go one per image
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, [w, h, body]] of Object.entries(PAGES)) {
    const transparent = name === 'logo' || name === 'icon';
    const win = new BrowserWindow({ width: w, height: h, show: false, useContentSize: true, transparent, frame: false, backgroundColor: transparent ? '#00000000' : '#282c33', webPreferences: { offscreen: true } });
    const html = `<!doctype html><style>${CSS} body{--w:${w}px;--h:${h}px}${transparent ? 'body{background:transparent}' : ''}</style><body>${body}</body>`;
    const file = path.join(OUT, `.render-${name}.html`);
    fs.writeFileSync(file, html);
    await win.loadFile(file);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => 1)');
    await new Promise((r) => setTimeout(r, 500));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
    fs.writeFileSync(path.join(OUT, `${name}.png`), img.resize({ width: w, height: h }).toPNG());
    win.destroy();
    fs.rmSync(file, { force: true });
    console.log('wrote', name, w, h);
  }
  app.quit();
});
