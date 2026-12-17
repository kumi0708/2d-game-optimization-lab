// README用の画像と計測値を自動で作る。
// 使い方: npm i --no-save puppeteer-core gifenc && node tools/serve.mjs &  →  node tools/capture.mjs [名前...]
import { writeFileSync, mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import gifenc from 'gifenc';

const OUT = new URL('../docs/images/', import.meta.url).pathname, only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);
const URL0 = process.env.BASE || 'http://localhost:8123/', exe = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: exe, headless: true, protocolTimeout: 600000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage(); pg.on('pageerror', (e) => console.log('ERR', e.message));
const open = async (w, h, q = '?play') => { await pg.bringToFront(); await pg.setViewport({ width: w, height: h }); await pg.goto(URL0 + q); await pg.waitForSelector('.ready'); };
const hide = (css) => pg.addStyleTag({ content: css });
const jpg = (name, o = {}) => pg.screenshot({ path: OUT + name, type: 'jpeg', quality: 88, ...o });
const C = 8192;

/** 場面を作って1枚に止める */
const stage = (o) => pg.evaluate((o) => {
  window.__hold = 1; const g = game; g.setAll(true); g.cfg.stagger = true; g.lens = null; g.editor = false; g.editT = 0; g.reset(); g.hp = 100; ui.setAuto(true); g.benching = true;
  Object.assign(g, { enemyTarget: o.enemies ?? 110, tod: o.tod ?? -1 }); if (o.day !== undefined) g.day = o.day;
  g.player.x = g.cam.x = o.x; g.player.y = g.cam.y = o.y; if (o.gem) g.bag.gem = o.gem;
  for (let i = 0; i < (o.warm ?? 260); i++) { g.hp = 100; g.step(1 / 60); } g.hurt = 0; g.shake = 0;
  g.editor = !!o.ed; g.editT = o.ed ? 1 : 0; g.lens = o.lens ?? null; window.paint();
}, o);

if (want('scenes')) {
  await open(1600, 900); await hide('#hud,#mini,#lab,#lab-open,#toast{display:none!important}');
  await stage({ x: C + 60, y: C + 190, enemies: 260, gem: 60, warm: 330 }); await jpg('hero.jpg');
  await stage({ x: C - 620, y: C - 1650, enemies: 160, gem: 60 }); await jpg('scene-forest.jpg');
  await stage({ x: C - 420, y: C + 330, enemies: 60, tod: 1, day: 1 }); await jpg('scene-day.jpg');
  await stage({ x: C + 2187, y: C - 590, enemies: 200, tod: .5, day: .5, warm: 575 }); await jpg('scene-dusk.jpg');
  await stage({ x: C - 690, y: C + 700, enemies: 90 }); await jpg('scene-lake.jpg');
  // レンダリングの途中経過（G-bufferなど）を4分割で並べる
  await stage({ x: C + 60, y: C + 190, enemies: 260, gem: 60, warm: 330 });
  const url = await pg.evaluate(() => {
    const r = game.r, gl = r.gl, T = r.main, W = T.w, H = T.h, o = new OffscreenCanvas(W, H), out = document.createElement('canvas'); out.width = 1600; out.height = 900; const c = out.getContext('2d');
    const grab = (tex, hdr) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); const p = new Uint8ClampedArray(W * H * 4);
      if (hdr) { const q = new Float32Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, q); for (let i = 0; i < q.length; i++) p[i] = i % 4 === 3 ? 255 : 255 * Math.pow(q[i] / (1 + q[i]), .7); } else { gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(p.buffer)); for (let i = 3; i < p.length; i += 4) p[i] = 255; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); const im = new ImageData(W, H); for (let y = 0; y < H; y++) im.data.set(p.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); o.getContext('2d').putImageData(im, 0, 0); return o; };
    const cell = (src, i, s) => { const x = i % 2 * 800, y = (i >> 1) * 450; c.drawImage(src, x, y, 800, 450); c.fillStyle = 'rgba(10,15,34,.85)'; c.font = '700 24px system-ui'; c.fillRect(x + 14, y + 14, c.measureText(s).width + 24, 38); c.fillStyle = '#ffc861'; c.fillText(s, x + 26, y + 41); };
    cell(grab(T.a), 0, '1  Albedo'); cell(grab(T.n), 1, '2  Normal + Emissive'); cell(grab(T.l, true), 2, '3  Point lights'); cell(r.canvas, 3, '4  Final'); c.fillStyle = '#0a0f22'; c.fillRect(798, 0, 4, 900); c.fillRect(0, 448, 1600, 4);
    return out.toDataURL('image/jpeg', .88);
  });
  writeFileSync(OUT + 'pipeline.jpg', Buffer.from(url.split(',')[1], 'base64'));
  const at = await pg.evaluate(() => { const a = game.r.atlasCanvas, o = document.createElement('canvas'); o.width = 1600; o.height = Math.round(a.height * 1600 / a.width); const c = o.getContext('2d'); c.fillStyle = '#161f3d'; c.fillRect(0, 0, o.width, o.height); c.imageSmoothingQuality = 'high'; c.drawImage(a, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', .9); });
  writeFileSync(OUT + 'atlas.jpg', Buffer.from(at.split(',')[1], 'base64'));
}

// 手法ごとの OFF / ON 比較。[名前, 場面, 数字の取り出し, 単位]
const P = { x: C + 40, y: C + 210 }, T = [
  ['culling', { ...P, ed: 1 }, (g) => g.m.drawn, 'sprites drawn'], ['atlas', P, (g) => g.m.draws, 'draw calls'], ['tilemap', { ...P, ed: 1 }, (g) => g.m.tileUp, 'tiles re-sent / frame'],
  ['overdraw', P, (g) => g.m.shaded, 'foreground px shaded'], ['bake', { x: C - 560, y: C - 420, enemies: 0 }, (g) => g.m.deco, 'decorations drawn one by one'], ['anim', { ...P, ed: 1 }, (g) => g.m.anims, 'characters animated'],
  ['throttle', { ...P, ed: 1 }, (g) => g.m.thinks, 'thinks / tick'], ['sleep', { ...P, enemies: 0 }, (g) => g.m.awake, 'bodies stepped'], ['catchup', { x: C, y: C - 620, ed: 1 }, (g) => g.m.cropTicks, 'crops ticked / tick'],
  ['dirty', { ...P, enemies: 0 }, (g) => g.hud.recomputes - g._r0, 'recomputes in 120 frames'], ['grid', { ...P, enemies: 400 }, (g) => g.m.checks, 'distance checks / tick'], ['stream', { ...P, ed: 1 }, (g) => g.m.chunks, 'chunks loaded'],
  ['pool', { ...P, enemies: 500, gem: 130 }, (g) => g.parts.created + g.bullets.created - g._c0, 'objects created in 120 frames'], ['weather', { ...P, ed: 1 }, (g) => g.m.drops, 'raindrops'],
  ['stagger', { ...P, ed: 1, lens: 'throttle' }, (g) => Math.max(...g.hist), 'worst thinks / tick'],
];
if (T.some((t) => want(t[0]))) {
  const pair = await b.newPage(); await pair.setViewport({ width: 1600, height: 490 });
  await open(1280, 720); await hide('#mini,#lab,#lab-open,#toast{display:none!important} body:not(.hud) #hud{display:none} .hud #hud{transform:scale(2.1);transform-origin:0 0}');
  for (const [name, o, val, unit] of T) {
    if (!want(name)) continue; const shots = []; await pg.bringToFront();
    for (const on of [false, true]) {
      await stage({ lens: name, ...o });
      const v = await pg.evaluate((name, on, f) => { const g = game; if (name === 'stagger') g.cfg.stagger = on; else g.set(name, on); document.body.classList.toggle('hud', name === 'dirty'); g._r0 = g.hud.recomputes; g._c0 = g.parts.created + g.bullets.created; for (let i = 0; i < 120; i++) { g.hp = 100; g.step(1 / 60); g.hurt = g.shake = 0; if (name === 'dirty' && i % 40 === 20) { g.bag.gem++; g.hud.invalidate(); } if (i > 110 || name === 'dirty') window.paint(); } return (0, eval)(f)(g); }, name, on, val.toString());
      await new Promise((r) => setTimeout(r, 200)); shots.push([await pg.screenshot({ type: 'png', encoding: 'base64', ...(name === 'dirty' ? { clip: { x: 0, y: 0, width: 800, height: 450 } } : {}) }), v]);
    }
    console.log(name, shots.map((s) => s[1]).join(' → '));
    await pair.bringToFront(); await pair.setContent(`<style>body{margin:0;display:flex;gap:8px;background:#0d1430;font:600 21px system-ui;color:#eef2ff}div{width:796px}img{width:796px;height:448px;display:block}p{margin:0;height:42px;display:flex;align-items:center;gap:12px;padding:0 12px}b{font-size:16px;padding:2px 11px;border-radius:6px;color:#0d1430}</style>` + shots.map(([s, v], i) => `<div><p><b style="background:${i ? '#5dffb0' : '#ff8d9c'}">${i ? 'ON' : 'OFF'}</b>${Math.round(v).toLocaleString('en-US')} <span style="opacity:.65;font-weight:400">${unit}</span></p><img src="data:image/png;base64,${s}"></div>`).join(''));
    await pair.screenshot({ path: `${OUT}t-${name}.jpg`, type: 'jpeg', quality: 86 });
  }
}

if (want('lab')) { for (const l of ['ja', 'en']) { await open(1440, 900, '?play=tour&lang=' + l); await new Promise((r) => setTimeout(r, 6500)); await jpg(`lab-${l}.jpg`); } }

if (want('gif')) {
  await open(1120, 630); await hide('#hud,#mini,#lab,#lab-open,#toast{display:none!important}'); await stage({ x: C + 110, y: C + 420, enemies: 150, gem: 60 });
  const { GIFEncoder, quantize, applyPalette } = gifenc, gif = GIFEncoder(), W = 560, H = 315, N = 84;
  await pg.evaluate(() => { game.benching = false; game.autoGoal = 3; });
  for (let f = 0; f < N; f++) {
    const s = await pg.evaluate((f, W, H) => { const g = game; g.editor = f > 24 && f < 72; for (let i = 0; i < 5; i++) { g.hp = 100; g.step(1 / 60); } g.hurt = g.shake = 0; for (let i = 0; i < 2; i++) window.paint(); const o = window.__o ||= new OffscreenCanvas(W, H), c = o.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; for (const id of ['game', 'overlay']) c.drawImage(document.getElementById(id), 0, 0, W, H); const d = c.getImageData(0, 0, W, H).data; let s = ''; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(s); }, f, W, H);
    const d = new Uint8Array(Buffer.from(s, 'base64')), pal = quantize(d, 128); gif.writeFrame(applyPalette(d, pal), W, H, { palette: pal, delay: 80 });
  }
  gif.finish(); writeFileSync(OUT + 'demo.gif', gif.bytes());
}

if (want('bench')) { await open(1280, 720); await pg.evaluate(() => ui.bench()); const r = await pg.evaluate(() => window.__bench); writeFileSync(new URL('../docs/bench.json', import.meta.url), JSON.stringify(r, null, 1)); console.table(r.map((x) => ({ t: x.t, on: +x.on.value.toFixed(0), off: +x.off.value.toFixed(0), msOn: +x.on.ms.toFixed(2), msOff: +x.off.ms.toFixed(2) }))); }
await b.close();
