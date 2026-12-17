// 「レンズ」: いま選んでいる手法が裏で何をしているかを、ゲーム画面に重ねて描く。
import { CHUNK, TILE } from './techniques/03-tilemap.js';
import { NEAR } from './techniques/07-update-throttling.js';
import { STAGE_TIME } from './techniques/09-catch-up.js';
import { VILLAGES } from './terrain.js';
import { HOLD } from './game.js';

const C = { on: '#5dffb0', off: '#ff6b7d', info: '#6fc8ff', warm: '#ffc861', dim: 'rgba(190,205,235,.35)' };
export function drawLens(c, g, px, t) {
  const { w, h } = g.css, cam = g.drawCam; c.setTransform(px, 0, 0, px, 0, 0); c.clearRect(0, 0, w, h); if (!cam || !g.view) return;
  const X = (x) => (x - cam.x) * cam.s + w / 2, Y = (y) => (y - cam.y) * cam.s + h / 2, Z = cam.s, V = g.view, E = g.editT > .5, L = g.lens;
  const box = (x0, y0, x1, y1, col, lw = 1.5, fill) => { if (fill) { c.fillStyle = fill; c.fillRect(X(x0), Y(y0), (x1 - x0) * Z, (y1 - y0) * Z); } c.strokeStyle = col; c.lineWidth = lw; c.strokeRect(X(x0), Y(y0), (x1 - x0) * Z, (y1 - y0) * Z); };
  const dot = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(X(x), Y(y), r, 0, 6.283); c.fill(); };
  const seen = (e) => { const x = X(e.x), y = Y(e.y); return x > -20 && x < w + 20 && y > -20 && y < h + 20; };
  const label = (s, x, y, col = '#fff', size = 12) => { c.font = `600 ${size}px ui-monospace,Menlo,monospace`; const m = c.measureText(s).width; c.fillStyle = 'rgba(8,12,26,.78)'; c.fillRect(x - 4, y - size, m + 8, size + 5); c.fillStyle = col; c.fillText(s, x, y); };
  const chunkBoxes = (fill) => { for (const ch of g.streamer.loaded.values()) { const x = ch.cx * CHUNK, y = ch.cy * CHUNK; box(x + 4, y + 4, x + CHUNK - 4, y + CHUNK - 4, 'rgba(93,255,176,.65)', 1.5, fill); if (L === 'stream') label(`${ch.cx},${ch.cy}`, X(x) + 10, Y(y) + 20, C.on, 11); } };
  c.textBaseline = 'alphabetic';
  if (E) {                                   // 未読込のチャンクを点線で示す
    c.strokeStyle = 'rgba(130,160,220,.22)'; c.lineWidth = 1; c.setLineDash([3, 5]); c.beginPath();
    for (let x = Math.ceil((cam.x - w / 2 / Z) / CHUNK) * CHUNK; X(x) < w; x += CHUNK) { c.moveTo(X(x), 0); c.lineTo(X(x), h); }
    for (let y = Math.ceil((cam.y - h / 2 / Z) / CHUNK) * CHUNK; Y(y) < h; y += CHUNK) { c.moveTo(0, Y(y)); c.lineTo(w, Y(y)); } c.stroke(); c.setLineDash([]);
    chunkBoxes(L === 'stream' ? 'rgba(93,255,176,.07)' : null);
    if (!L || L === 'anim') for (const n of g.npcs) if (seen(n)) dot(n.x, n.y - 14, 2.2, n.x > V.x0 - 60 && n.x < V.x1 + 60 && n.y > V.y0 - 60 && n.y < V.y1 + 100 || !g.cfg.anim ? C.on : C.dim);
  }
  if (L === 'culling') { const draw = new Set(g.list); for (const ch of g.streamer.loaded.values()) for (const p of ch.props) if (seen(p)) { const a = p.s.w * p.sc / 2, b = p.s.h * p.sc, on = draw.has(p); box(p.x - a, p.y - b, p.x + a, p.y, on ? C.on : 'rgba(255,107,125,.75)', on ? 1.6 : 1); } }
  if (L === 'tilemap') for (const ch of g.visChunks) { const x = ch.cx * CHUNK, y = ch.cy * CHUNK; if (g.cfg.tilemap) { box(x + 3, y + 3, x + CHUNK - 3, y + CHUNK - 3, C.on, 3); label('256 tiles / 1 draw', X(x) + 12, Y(y) + 24, C.on, 12); } else { c.strokeStyle = 'rgba(255,107,125,.6)'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i <= 16; i++) { c.moveTo(X(x + i * TILE), Y(y)); c.lineTo(X(x + i * TILE), Y(y + CHUNK)); c.moveTo(X(x), Y(y + i * TILE)); c.lineTo(X(x + CHUNK), Y(y + i * TILE)); } c.stroke(); } }
  if (L === 'bake') for (const ch of g.visChunks) { const x = ch.cx * CHUNK, y = ch.cy * CHUNK; if (g.cfg.bake) { box(x + 3, y + 3, x + CHUNK - 3, y + CHUNK - 3, C.warm, 3, 'rgba(255,200,97,.06)'); label(`${ch.deco.length} sprites → 1 texture`, X(x) + 12, Y(y) + 24, C.warm, 12); } else for (const d of ch.deco) if (seen(d)) { const s = d.s.w * d.sc / 2; box(d.x - s, d.y - s * .7, d.x + s, d.y + s * .7, 'rgba(255,107,125,.8)', 1); } }
  if (L === 'anim' && !E) for (const n of g.npcs) if (seen(n)) label('▶ ' + (n.ph & 3), X(n.x) - 12, Y(n.y - 66), C.on, 10);
  if (L === 'throttle') {
    c.strokeStyle = C.info; c.lineWidth = 2; c.setLineDash([8, 6]); c.beginPath(); c.arc(X(g.player.x), Y(g.player.y), NEAR * Z, 0, 6.283); c.stroke(); c.setLineDash([]);
    for (const n of g.npcs) if (seen(n)) { const age = g.tick - n.thought; dot(n.x, n.y - (E ? 12 : 72), E ? 3.2 : 5, age < 2 ? C.on : `rgba(150,170,220,${Math.max(.3, 1 - age / 10)})`); }
    const bw = 4, x0 = w / 2 - g.hist.length * bw / 2, y0 = h - 34; c.fillStyle = 'rgba(8,12,26,.78)'; c.fillRect(x0 - 12, y0 - 92, 90 * bw + 24, 116);
    g.hist.forEach((v, i) => { const q = v / g.npcs.length * 76; c.fillStyle = v > g.npcs.length * .6 ? C.off : C.on; c.fillRect(x0 + i * bw, y0 - q, bw - 1, q); }); c.fillStyle = '#dfe8ff'; c.font = '600 11px ui-monospace,Menlo,monospace'; c.fillText(`thinks / tick   max ${Math.max(...g.hist)}`, x0, y0 + 16);
  }
  if (L === 'sleep') for (const b of g.world.bodies) if (seen(b)) { c.strokeStyle = b.asleep ? C.info : C.warm; c.lineWidth = 2.5; c.beginPath(); c.arc(X(b.x), Y(b.y - 3), 17 * Z, 0, 6.283); c.stroke(); if (b.asleep && Z > .7) { c.fillStyle = C.info; c.font = '700 11px ui-monospace,monospace'; c.fillText('z', X(b.x) + 9, Y(b.y) - 14); } }
  if (L === 'catchup') for (const f of g.fields.values()) { const a = f.crops[0], b = f.crops[f.crops.length - 1]; if (!seen(a) && !seen(b)) continue; const live = f.loaded || !g.cfg.catchup; box(a.x - 18, a.y - 26, b.x + 18, b.y + 10, live ? C.on : C.warm, 2, live ? null : 'rgba(255,200,97,.16)'); label(live ? (f.lastGap > .1 && g.cfg.catchup ? `+${f.lastGap.toFixed(1)}s in 1 call` : 'tick') : `paused ${(g.time - f.unloadedAt).toFixed(1)}s`, X(a.x - 18), Y(a.y - 30), live ? C.on : C.warm, 12); if (Z > .7) for (const p of f.crops) { const k = p.stage === 4 ? 1 : (p.stage + p.t / STAGE_TIME) / 4; c.fillStyle = 'rgba(8,12,26,.8)'; c.fillRect(X(p.x) - 11, Y(p.y) + 4, 22, 4); c.fillStyle = k === 1 ? C.info : C.on; c.fillRect(X(p.x) - 11, Y(p.y) + 4, 22 * k, 4); } }
  if (L === 'grid') {
    const P = g.player, S = g.enemyGrid.cell, near = g.nearestEnemy(700) || P, gx = Math.floor(near.x / S), gy = Math.floor(near.y / S); c.strokeStyle = 'rgba(111,200,255,.22)'; c.lineWidth = 1; c.beginPath();
    for (let x = Math.ceil(V.x0 / S) * S; x < V.x1; x += S) { c.moveTo(X(x), Y(V.y0)); c.lineTo(X(x), Y(V.y1)); } for (let y = Math.ceil(V.y0 / S) * S; y < V.y1; y += S) { c.moveTo(X(V.x0), Y(y)); c.lineTo(X(V.x1), Y(y)); } c.stroke();
    if (g.cfg.grid) box((gx - 1) * S, (gy - 1) * S, (gx + 2) * S, (gy + 2) * S, C.on, 2, 'rgba(93,255,176,.16)');
    for (const e of g.enemies) if (e !== near && seen(e)) { const hit = !g.cfg.grid || Math.abs(Math.floor(e.x / S) - gx) < 2 && Math.abs(Math.floor(e.y / S) - gy) < 2; if (hit) { c.strokeStyle = g.cfg.grid ? C.on : 'rgba(255,107,125,.55)'; c.beginPath(); c.moveTo(X(near.x), Y(near.y)); c.lineTo(X(e.x), Y(e.y)); c.stroke(); } dot(e.x, e.y, 3, hit ? (g.cfg.grid ? C.on : C.off) : C.dim); } dot(near.x, near.y, 6, C.warm);
  }
  if (L === 'stream') { const m = g.streamer.margin; if (!E) chunkBoxes(null); c.setLineDash([8, 6]); box(V.x0 - m, V.y0 - m, V.x1 + m, V.y1 + m, C.info, 2); c.setLineDash([]); }
  if (L === 'pool') { let i = 0; const cols = 60, x0 = w / 2 - cols * 4, y0 = h - 110; c.fillStyle = 'rgba(8,12,26,.8)'; c.fillRect(x0 - 12, y0 - 26, cols * 8 + 24, 124); c.fillStyle = '#dfe8ff'; c.font = '600 11px ui-monospace,monospace'; c.fillText(`live ${g.parts.live.length + g.bullets.live.length}   free ${g.parts.free.length + g.bullets.free.length}   created ${g.parts.created + g.bullets.created} / spawned ${g.parts.spawned + g.bullets.spawned}`, x0, y0 - 9); for (const [n, col] of [[g.bullets.live.length, C.warm], [g.parts.live.length, C.on], [g.bullets.free.length + g.parts.free.length, 'rgba(150,170,220,.28)']]) { c.fillStyle = col; for (let k = 0; k < n && i < cols * 12; k++, i++) c.fillRect(x0 + (i % cols) * 8, y0 + (i / cols | 0) * 8, 6, 6); } }
  if (L === 'weather') { const a = g.area, R = g.rain; box(a.x0, a.y0, a.x1, a.y1, C.info, 2, g.cfg.weather ? 'rgba(111,200,255,.06)' : null); c.fillStyle = C.info; for (let i = 0; i < R.n; i++) { const x = X(R.x[i]), y = Y(R.y[i]); if (x > 0 && x < w && y > 0 && y < h) c.fillRect(x - 1, y - 1, 2.5, 2.5); } }
  if (L === 'dirty') { const d = g.hud, f = d.recomputes !== g._rc; g._rc = d.recomputes; if (f) g._fl = t; const k = Math.max(0, 1 - (t - (g._fl || 0)) / .5); c.strokeStyle = `rgba(255,200,97,${.25 + k * .75})`; c.lineWidth = 3; c.strokeRect(10, 10, 262, 92); label(`recompute ×${d.recomputes}`, 18, 122, C.warm, 13); }
  if (E) { box(V.x0, V.y0, V.x1, V.y1, '#fff', 2); label('CAMERA', X(V.x0) + 6, Y(V.y0) - 7, '#fff', 11); const p = g.pipRect; if (p) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(p.x, p.y, p.w, p.h); label('PLAYER VIEW', p.x + 8, p.y + 18, '#fff', 11); } return; }
  // 灯台の充填リングと、次の灯台への矢印
  if (g.near >= 0 && g.charge > 0) { const v = VILLAGES[g.near + 1]; c.lineWidth = 7; c.strokeStyle = 'rgba(8,12,26,.5)'; c.beginPath(); c.ellipse(X(v.x), Y(v.y), 110 * Z, 66 * Z, 0, 0, 6.283); c.stroke(); c.strokeStyle = C.warm; c.beginPath(); c.ellipse(X(v.x), Y(v.y), 110 * Z, 66 * Z, 0, -1.57, -1.57 + g.charge / HOLD * 6.283); c.stroke(); }
  let bd = 1e9, b = null; VILLAGES.forEach((v, i) => { if (!i || g.lit[i - 1]) return; const d = Math.hypot(v.x - g.player.x, v.y - g.player.y); if (d < bd) { bd = d; b = v; } });
  if (b && bd > 420 && !L && document.body.dataset.state === 'play') { const a = Math.atan2(b.y - g.player.y, b.x - g.player.x), x = X(g.player.x) + Math.cos(a) * 92, y = Y(g.player.y) - 24 + Math.sin(a) * 92; c.save(); c.translate(x, y); c.rotate(a); c.globalAlpha = .65 + .3 * Math.sin(t * 4); c.fillStyle = C.warm; c.shadowColor = C.warm; c.shadowBlur = 12; c.beginPath(); c.moveTo(13, 0); c.lineTo(-7, -8); c.lineTo(-2, 0); c.lineTo(-7, 8); c.fill(); c.restore(); }
}
