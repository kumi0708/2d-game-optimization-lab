// 起動とメインループ
import { Renderer } from './renderer.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { drawLens } from './lens.js';

const q = new URLSearchParams(location.search), lang = q.get('lang') === 'en' ? 'en' : 'ja', $ = (s) => document.querySelector(s);
const cv = $('#game'), ov = $('#overlay'), oc = ov.getContext('2d'), keys = new Set();
let g, ui, px = 1;
function resize() {
  const w = innerWidth, h = innerHeight; px = Math.min(devicePixelRatio || 1, Math.sqrt(2.6e6 / (w * h)));
  for (const c of [cv, ov]) { c.width = Math.round(w * px); c.height = Math.round(h * px); } g.css = { w, h };
}
function boot() {
  // paintは撮影ツール(tools/capture.mjs)用
  g = new Game(new Renderer(cv)); ui = new UI(g, lang); window.game = g; window.ui = ui; window.paint = (t = g.time) => { g.render(); drawLens(oc, g, px, t); }; resize(); addEventListener('resize', resize);
  g.input.auto = true; g.autoGoal = 1;
  document.body.dataset.lab = innerWidth < 900 ? 'off' : 'on';
  $('#start').onclick = () => ui.play(false); $('#tour').onclick = () => ui.play(true);
  bindInput(); let last = performance.now(), acc = 0;
  const loop = (now) => {
    requestAnimationFrame(loop); const ms = now - last; last = now;
    if (!g.benching && !window.__hold) { acc = Math.min(acc + ms / 1000, 2 / 60); while (acc >= 1 / 60 - 1e-4) { readInput(); g.step(1 / 60); acc -= 1 / 60; } if (g.view) g.render(); drawLens(oc, g, px, now / 1000); }
    ui.frame(now, ms);
  };
  requestAnimationFrame(loop); if (q.has('play')) ui.play(q.get('play') === 'tour'); document.body.classList.add('ready');
}
const K = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] }, stick = { x: 0, y: 0 }; let mouse = null, held = false;
function readInput() {
  const I = g.input; let x = stick.x, y = stick.y; for (const k of keys) if (K[k]) { x += K[k][0]; y += K[k][1]; } I.x = x; I.y = y; I.moving = !!(x || y);
  if (!I.auto && !I.touch) { I.fire = held; if (mouse && g.drawCam) { const dx = mouse.x - ((g.player.x - g.cam.x) * g.cam.s + g.css.w / 2), dy = mouse.y - ((g.player.y - 24 - g.cam.y) * g.cam.s + g.css.h / 2), d = Math.hypot(dx, dy) || 1; I.aimX = dx / d; I.aimY = dy / d; } }
}
function bindInput() {
  addEventListener('keydown', (e) => {
    if (document.body.dataset.state !== 'play' || $('#bench').open) return;
    if (K[e.code] && e.target.type !== 'range') { keys.add(e.code); if (g.input.auto) ui.setAuto(false); e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'Space' && !/BUTTON|INPUT/.test(e.target.tagName)) { g.input.dash = true; e.preventDefault(); }
    if (e.code === 'KeyV') ui.setEditor(!g.editor); if (e.code === 'KeyL') ui.toggleLab();
  });
  addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); held = false; });
  cv.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('pointerdown', (e) => { document.activeElement?.blur(); if (e.pointerType === 'mouse') { g.input.touch = false; held = true; mouse = { x: e.clientX, y: e.clientY }; if (document.body.dataset.state === 'play') ui.setAuto(false); } });
  addEventListener('pointerup', () => { held = false; }); cv.addEventListener('contextmenu', (e) => e.preventDefault());
  // タッチ: 触れた場所が仮想スティックになる。照準と射撃は自動、2本目の指でダッシュ
  let id = null, sx = 0, sy = 0; const k = $('#stick');
  cv.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || document.body.dataset.state !== 'play') return; g.input.touch = true; ui.setAuto(false); if (id !== null) { g.input.dash = true; return; } id = e.pointerId; sx = e.clientX; sy = e.clientY; k.style.cssText = `display:block;left:${sx}px;top:${sy}px`; });
  addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const dx = e.clientX - sx, dy = e.clientY - sy, d = Math.max(50, Math.hypot(dx, dy)); stick.x = dx / d; stick.y = dy / d; k.firstElementChild.style.transform = `translate(${stick.x * 38}px,${stick.y * 38}px)`; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { if (e.pointerId === id) { id = null; stick.x = stick.y = 0; k.style.display = 'none'; } });
}
requestAnimationFrame(() => setTimeout(() => {
  try { boot(); } catch (e) { console.error(e); $('#loading').textContent = e.message === 'WebGL2' ? (lang === 'ja' ? 'このブラウザではWebGL2が使えません。' : 'This browser does not support WebGL2.') : e.message; }
}));
