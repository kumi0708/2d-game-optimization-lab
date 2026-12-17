// すべての絵をコードで描く。画像ファイルは1枚も使わない。
// 各スプライトは「色」と「発光マスク」の2枚を描き、法線マップはGPUで色から起こす。
import { rng, lerp, clamp } from './util.js';

export const ART_SCALE = 2;      // ワールド1単位あたりのテクセル数
const TAU = Math.PI * 2;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** 色の階段を滑らかに補間する */
function ramp(cols, t, a = 1) {
  t = clamp(t, 0, 0.9999) * (cols.length - 1);
  const i = t | 0, f = t - i, p = hex(cols[i]), q = hex(cols[i + 1]);
  return `rgba(${lerp(p[0], q[0], f) | 0},${lerp(p[1], q[1], f) | 0},${lerp(p[2], q[2], f) | 0},${a})`;
}
const ell = (c, x, y, rx, ry, rot = 0) => { c.beginPath(); c.ellipse(x, y, Math.max(rx, .01), Math.max(ry, .01), rot, 0, TAU); c.fill(); };
const poly = (c, pts) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); };
const grad = (c, x0, y0, x1, y1, cols) => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k)); return g;
};
function glow(c, x, y, r, col = '255,255,255', a = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(.35, `rgba(${col},${a * .45})`); g.addColorStop(1, `rgba(${col},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

const PAL = {
  oak: ['#0f2a24', '#1b4630', '#2f6b38', '#5a9440', '#9cc152', '#dfe07c'],
  moss: ['#10302f', '#1a4c45', '#2c7058', '#4f9a68', '#8cc57d', '#d3e8a0'],
  gold: ['#43201c', '#7a3a1f', '#b8612a', '#e08f38', '#f5bf57', '#ffe9a0'],
  sakura: ['#4a1f46', '#7d3564', '#b85686', '#e386a8', '#f8b7c8', '#ffe7ea'],
  pine: ['#0b2329', '#113a3a', '#1c5549', '#317459', '#5c9a6c', '#a3c98c'],
  bark: ['#22140f', '#3d271b', '#604029', '#8a623f', '#b58c5d'],
  stone: ['#2a2d3a', '#454a5a', '#676d7c', '#8f95a0', '#b9bcc0', '#dcdcd6'],
};

/** 葉の塊。暗い下地の上に、光の当たり具合で色を変えた葉を何百枚も重ねる */
function foliage(c, R, clusters, pal, leaf = 4, density = 1) {
  const leaves = [];
  for (const [x, y, r] of clusters) {
    c.fillStyle = ramp(pal, 0.06); ell(c, x, y, r * .93, r * .88);
    const n = (r * r / (leaf * leaf)) * 2.6 * density | 0;
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * r, dx = Math.cos(a) * d, dy = Math.sin(a) * d * .95;
      const lit = .42 - (dx * .42 + dy * .72) / r * .55 + (R() - .5) * .26;
      leaves.push([x + dx, y + dy, lit * lerp(.72, 1.08, clamp(1 - y / 260, 0, 1)), a, y]);
    }
  }
  leaves.sort((p, q) => p[2] - q[2]);
  for (const [x, y, l, a] of leaves) {
    c.fillStyle = ramp(pal, l);
    ell(c, x, y, leaf * (.75 + R() * .6), leaf * (.42 + R() * .25), a + R());
  }
}
function trunk(c, R, x, base, top, w) {
  c.fillStyle = grad(c, x - w, 0, x + w, 0, ['#8a623f', '#604029', '#2b1a13']);
  c.beginPath();
  c.moveTo(x - w * 1.9, base); c.quadraticCurveTo(x - w * .8, base - 14, x - w * .65, top);
  c.lineTo(x + w * .65, top); c.quadraticCurveTo(x + w * .8, base - 14, x + w * 1.9, base);
  c.quadraticCurveTo(x, base + 5, x - w * 1.9, base); c.fill();
  c.lineWidth = 1.1;
  for (let i = 0; i < 16; i++) {
    const px = x + (R() - .5) * w * 1.2, py = lerp(top, base, R());
    c.strokeStyle = ramp(PAL.bark, R(), .6);
    c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + 2, py + 7, px - 1, py + 13); c.stroke();
  }
}
function tree(seed, pal, w, h, spread = 1) {
  return (c) => {
    const R = rng(seed), x = w / 2, cy = h * .4, r = w * .25;
    trunk(c, R, x, h - 5, cy, w * .055);
    c.strokeStyle = '#3d271b'; c.lineWidth = 5; c.lineCap = 'round';
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x, h * .68); c.quadraticCurveTo(x + s * w * .1, h * .58, x + s * w * .2, h * .5); c.stroke(); }
    const cl = [];
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * TAU + R() * .5, k = (.55 + R() * .35) * spread;
      cl.push([x + Math.cos(a) * w * .27 * k * 1.15, cy + Math.sin(a) * h * .23 * k, r * (.62 + R() * .34)]);
    }
    cl.push([x, cy - h * .07, r]);
    cl.sort((p, q) => q[1] - p[1]);
    foliage(c, R, cl, pal, 3.6);
  };
}
function pine(seed, w, h, snow) {
  return (c) => {
    const R = rng(seed), x = w / 2; trunk(c, R, x, h - 5, h * .5, w * .05);
    const N = 8;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), y = lerp(h * .86, h * .1, t), rw = lerp(w * .46, w * .1, t), dep = lerp(h * .2, h * .13, t);
      c.fillStyle = ramp(PAL.pine, .08);
      poly(c, [[x, y - dep], [x - rw * .95, y + 2], [x, y + 7], [x + rw * .95, y + 2]]); c.fill();
      const n = 170;
      for (let j = 0; j < n; j++) {
        const u = R() * 2 - 1, v = R(), px = x + u * rw * v, py = y - dep + v * dep + Math.abs(u) * 2;
        const lit = .38 - u * .28 - v * .16 + t * .16 + R() * .24;
        c.strokeStyle = snow && v < .55 && R() < .7 ? ramp(['#7f9bb8', '#e8f2ff'], lit + .3) : ramp(PAL.pine, lit);
        c.lineWidth = 1.4; c.beginPath(); c.moveTo(px, py); c.lineTo(px + u * 8, py + 5 + R() * 4); c.stroke();
      }
    }
  };
}
function bush(seed, pal, berries) {
  return (c, e) => {
    const R = rng(seed);
    foliage(c, R, [[18, 26, 13], [42, 27, 13], [30, 21, 16], [30, 31, 14]], pal, 3);
    if (berries) for (let i = 0; i < 12; i++) {
      const x = 12 + R() * 36, y = 14 + R() * 22;
      c.fillStyle = berries; ell(c, x, y, 2, 2); c.fillStyle = '#fff'; ell(c, x - .6, y - .7, .6, .6);
      e.fillStyle = 'rgba(255,255,255,.35)'; ell(e, x, y, 2, 2);
    }
  };
}
function rock(seed, w, h, moss) {
  return (c) => {
    const R = rng(seed), n = 11, pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU, k = .84 + R() * .16; pts.push([w / 2 + Math.cos(a) * w * .46 * k, h * .55 + Math.sin(a) * h * .4 * k]); }
    poly(c, pts); c.fillStyle = grad(c, 0, 0, w * .7, h, ['#c3c6c9', '#7d8392', '#2f3342']); c.fill();
    c.save(); c.clip();
    const top = [w * .42, h * .42];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % n], l = clamp(.55 - ((p[0] + q[0]) / 2 - w / 2) / w * .7 - ((p[1] + q[1]) / 2 - h / 2) / h * .9, 0, 1);
      poly(c, [top, p, q]); c.fillStyle = ramp(PAL.stone, l, .75); c.fill();
    });
    for (let i = 0; i < w * h / 12; i++) { c.fillStyle = ramp(PAL.stone, R(), .35); ell(c, R() * w, R() * h, .5 + R() * 1.3, .5 + R()); }
    if (moss) for (let i = 0; i < 190; i++) { const x = R() * w, y = h * (.08 + R() * R() * .5); c.fillStyle = ramp(PAL.moss, .25 + R() * .6, .85); ell(c, x, y, 1.6, 1.1); }
    c.restore();
  };
}
function mushroom(seed, cols, core) {
  return (c, e) => {
    const R = rng(seed);
    for (const [x, y, s] of [[12, 37, .7], [33, 38, .6], [22, 35, 1.15]]) {
      c.fillStyle = grad(c, x - 4, 0, x + 4, 0, ['#f2e6d8', '#b7a0a8']);
      c.beginPath(); c.moveTo(x - 2.5 * s, y - 12 * s); c.lineTo(x - 3.6 * s, y); c.quadraticCurveTo(x, y + 2, x + 3.6 * s, y); c.lineTo(x + 2.5 * s, y - 12 * s); c.fill();
      for (const g of [c, e]) {
        g.fillStyle = g === c ? grad(c, 0, y - 25 * s, 0, y - 10 * s, cols) : 'rgba(255,255,255,.75)';
        g.beginPath(); g.moveTo(x - 11 * s, y - 10 * s); g.bezierCurveTo(x - 10 * s, y - 27 * s, x + 10 * s, y - 27 * s, x + 11 * s, y - 10 * s); g.quadraticCurveTo(x, y - 6 * s, x - 11 * s, y - 10 * s); g.fill();
      }
      c.fillStyle = core; for (let i = 0; i < 5; i++) ell(c, x + (R() - .5) * 13 * s, y - (13 + R() * 7) * s, 1.4 * s, 1.1 * s);
    }
  };
}
function house(seed, roof, w = 190, h = 190) {
  return (c, e) => {
    const R = rng(seed), bx = 24, bw = w - 48, by = h - 72, bh = 66;
    // 石の基礎と漆喰の壁
    c.fillStyle = grad(c, bx, 0, bx + bw, 0, ['#e6d3ac', '#c8ac83', '#8a7159']); c.fillRect(bx, by, bw, bh);
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${R() < .5 ? '90,60,40' : '255,240,210'},.09)`; ell(c, bx + R() * bw, by + R() * bh, 1 + R() * 4, 1 + R() * 2); }
    for (let x = bx; x < bx + bw; x += 11) for (let k = 0; k < 2; k++) { c.fillStyle = ramp(PAL.stone, .25 + R() * .5); c.beginPath(); c.roundRect(x + (k ? 4 : 0), by + bh - 14 + k * 7, 10, 6.4, 2); c.fill(); }
    // 木組み
    const beam = (x, y, ww, hh) => { c.fillStyle = grad(c, x, y, x + ww, y + hh, ['#7a5233', '#452b1c']); c.fillRect(x, y, ww, hh); c.fillStyle = 'rgba(255,220,170,.2)'; c.fillRect(x, y, ww, 1); };
    for (const t of [0, .31, .65, .96]) beam(bx + bw * t, by, 6, bh - 12);
    beam(bx, by + 22, bw, 5);
    // ドア
    const dx = bx + bw * .4;
    c.fillStyle = '#2a1811'; c.beginPath(); c.roundRect(dx - 3, by + 12, 32, bh - 11, [16, 16, 0, 0]); c.fill();
    c.fillStyle = grad(c, dx, 0, dx + 26, 0, ['#9a5d34', '#6b3d24']); c.beginPath(); c.roundRect(dx, by + 15, 26, bh - 14, [13, 13, 0, 0]); c.fill();
    c.strokeStyle = 'rgba(30,15,10,.6)'; c.lineWidth = 1; for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(dx + i * 5.2, by + 17); c.lineTo(dx + i * 5.2, by + bh); c.stroke(); }
    c.fillStyle = '#f5c866'; ell(c, dx + 21, by + 42, 2, 2);
    // 灯りのともる窓
    for (const x of [bx + 15, bx + bw - 37]) {
      c.fillStyle = '#4d2f1f'; c.fillRect(x - 3, by + 11, 28, 32);
      const g = c.createRadialGradient(x + 11, by + 30, 2, x + 11, by + 27, 20); g.addColorStop(0, '#fff6cf'); g.addColorStop(.5, '#ffc965'); g.addColorStop(1, '#e27c2e');
      c.fillStyle = g; c.fillRect(x, by + 14, 22, 26); e.fillStyle = '#fff'; e.fillRect(x, by + 14, 22, 26);
      c.fillStyle = '#4d2f1f'; c.fillRect(x + 10, by + 14, 2.4, 26); c.fillRect(x, by + 26, 22, 2);
      e.clearRect(x + 10, by + 14, 2.4, 26); e.clearRect(x, by + 26, 22, 2);
      c.fillStyle = '#6b4329'; c.fillRect(x - 4, by + 42, 30, 6);
      for (let i = 0; i < 46; i++) { c.fillStyle = R() < .45 ? ['#ff7f9f', '#ffd76a', '#c99bff', '#ffffff'][R() * 4 | 0] : ramp(PAL.oak, .3 + R() * .5); ell(c, x - 3 + R() * 28, by + 38 + R() * 6, 1.9, 1.6); }
    }
    c.fillStyle = grad(c, 0, by, 0, by + 20, ['rgba(20,10,30,.65)', 'rgba(20,10,30,0)']); c.fillRect(bx, by, bw, 20);
    // 煙突
    c.fillStyle = grad(c, w - 66, 0, w - 42, 0, ['#9a8d8c', '#544c56']); c.fillRect(w - 66, 8, 24, 52);
    for (let i = 0; i < 20; i++) { c.fillStyle = ramp(PAL.stone, .2 + R() * .6); c.fillRect(w - 66 + R() * 15, 10 + R() * 44, 9, 5); }
    c.fillStyle = '#6a6270'; c.fillRect(w - 69, 5, 30, 7);
    // 屋根板を下から重ねる
    const ry0 = 22, ry1 = by + 10, rows = 13;
    for (let r = rows - 1; r >= 0; r--) {
      const t = r / (rows - 1), y = lerp(ry0, ry1 - 6, t), hw = lerp(w * .3, w * .47, t), sw = 11;
      for (let x = -hw; x < hw - 2; x += sw) {
        const px = w / 2 + x + (r % 2 ? 0 : -3), l = .62 - (x / w) * .62 - t * .12 + (R() - .5) * .25;
        c.fillStyle = ramp(roof, l); c.beginPath(); c.roundRect(px, y, sw - .7, 14, [1, 1, 5, 5]); c.fill();
        c.fillStyle = 'rgba(15,8,25,.25)'; c.fillRect(px, y + 11, sw - .7, 1.6);
      }
      c.fillStyle = 'rgba(10,5,25,.22)'; c.fillRect(w / 2 - hw, y - 1, hw * 2, 2.2);
    }
    c.fillStyle = ramp(roof, .85); c.beginPath(); c.roundRect(w * .19, ry0 - 5, w * .62, 8, 4); c.fill();
    for (let i = 0; i < 130; i++) { c.fillStyle = ramp(PAL.moss, .2 + R() * .6, .8); ell(c, w * .14 + R() * w * .25, ry1 - 2 - R() * R() * 55, 2, 1.4); }
  };
}
function lamp(c, e) {
  c.fillStyle = grad(c, 13, 0, 20, 0, ['#8b8aa0', '#34344a']); c.fillRect(14.5, 26, 4, 58); c.beginPath(); c.roundRect(10, 80, 13, 6, 2); c.fill(); c.fillRect(12, 40, 9, 2.5);
  c.fillStyle = '#35354a'; poly(c, [[7, 11], [16.5, 2], [26, 11]]); c.fill(); c.fillRect(9, 25, 15, 3);
  for (const g of [c, e]) { g.fillStyle = g === c ? grad(c, 0, 11, 0, 26, ['#fff8d8', '#ffbf57']) : '#fff'; g.fillRect(10, 11, 13, 14); }
  c.fillStyle = '#35354a'; c.fillRect(9, 11, 1.6, 15); c.fillRect(22.4, 11, 1.6, 15); c.fillRect(16, 11, 1.1, 15);
}
function well(c) {
  const R = rng(5);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 8; i++) { c.fillStyle = ramp(PAL.stone, .75 - i * .07 - r * .06 + R() * .15); c.beginPath(); c.roundRect(10 + i * 7.6 + (r % 2) * 2 - 2, 50 + r * 7.5, 7.2, 7, 2); c.fill(); }
  c.fillStyle = '#9ea3ad'; ell(c, 40, 50, 31, 10); c.fillStyle = '#122238'; ell(c, 40, 50, 24, 7); c.fillStyle = '#4b8bb0'; ell(c, 34, 51, 9, 1.5);
  c.fillStyle = '#6b4429'; c.fillRect(13, 18, 5, 36); c.fillRect(62, 18, 5, 36);
  for (let r = 4; r >= 0; r--) for (let i = 0; i < 9; i++) { c.fillStyle = ramp(['#4b1f28', '#8f3b35', '#d4734a', '#f3b06d'], .8 - i * .07 - r * .05 + R() * .2); c.beginPath(); c.roundRect(5 + i * 7.8, 4 + r * 4.5, 7.3, 8, [1, 1, 4, 4]); c.fill(); }
}
function fence(c) {
  const R = rng(9);
  for (const y of [13, 23]) { c.fillStyle = grad(c, 0, y, 0, y + 5, ['#ad845a', '#5f412a']); c.fillRect(0, y, 64, 5); }
  for (const x of [5, 26, 47]) { c.fillStyle = grad(c, x, 0, x + 9, 0, ['#c29a6c', '#674730']); poly(c, [[x, 38], [x, 8], [x + 4.5, 3], [x + 9, 8], [x + 9, 38]]); c.fill(); for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(40,20,10,.35)'; c.fillRect(x + R() * 8, 8 + R() * 24, .9, 6); } }
}
function pumpkin(seed) {
  return (c) => {
    const R = rng(seed), o = ['#5c2312', '#a8451a', '#e0762a', '#ffa94a', '#ffd98a'];
    for (const [dx, rx, l] of [[-9, 6.5, .5], [9, 6.5, .22], [-5, 7, .68], [5, 7, .42], [0, 6.5, .62]]) { const g = c.createRadialGradient(16 + dx - 2, 14, 1, 16 + dx, 20, 13); g.addColorStop(0, ramp(o, l + .3)); g.addColorStop(1, ramp(o, l - .18)); c.fillStyle = g; ell(c, 16 + dx, 19, rx, 10.5); }
    c.strokeStyle = '#527a3b'; c.lineWidth = 3.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(16, 10); c.quadraticCurveTo(16, 5, 20, 4); c.stroke();
    c.fillStyle = '#79a64d'; ell(c, 11 - R() * 2, 8, 4.5, 2.3, -.4);
  };
}
function barrel(c) {
  c.save(); c.beginPath(); c.roundRect(4, 4, 24, 28, 7); c.clip();
  for (let i = 0; i < 6; i++) { c.fillStyle = ramp(PAL.bark, .95 - i * .13); c.fillRect(4 + i * 4, 4, 3.8, 28); }
  for (const y of [10, 24]) { c.fillStyle = grad(c, 4, 0, 28, 0, ['#c9ced8', '#4a5063']); c.fillRect(4, y, 24, 3.2); }
  c.restore(); c.fillStyle = '#c09263'; ell(c, 16, 7, 11, 4); c.fillStyle = '#8c6039'; ell(c, 16, 7, 8.5, 2.7);
}
function beacon(lit) {
  return (c, e) => {
    const R = rng(21);
    for (const [y, w, h] of [[150, 84, 16], [138, 66, 14]]) { c.fillStyle = grad(c, 50 - w / 2, 0, 50 + w / 2, 0, ['#c9ced6', '#858c9e', '#3e4356']); c.beginPath(); c.roundRect(50 - w / 2, y, w, h, 4); c.fill(); for (let i = 0; i < w; i += 13) { c.fillStyle = 'rgba(20,20,40,.3)'; c.fillRect(50 - w / 2 + i, y + 3, 1, h - 4); } }
    poly(c, [[30, 140], [37, 62], [63, 62], [70, 140]]); c.fillStyle = grad(c, 30, 0, 70, 0, ['#dfe2e4', '#9ba2b2', '#474d63']); c.fill();
    for (let i = 0; i < 120; i++) { c.fillStyle = ramp(PAL.stone, R(), .25); c.fillRect(34 + R() * 30, 64 + R() * 74, 3 + R() * 5, 1.4); }
    for (let i = 0; i < 70; i++) { c.fillStyle = ramp(PAL.moss, .3 + R() * .5, .85); ell(c, 30 + R() * 22, 140 - R() * R() * 40, 2, 1.5); }
    // 刻まれたルーン
    for (const g of [c, e]) { g.strokeStyle = g === c ? (lit ? '#ffe79a' : '#4d6a8c') : lit ? '#fff' : 'rgba(255,255,255,.12)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(50, 74); g.lineTo(50, 130); g.moveTo(43, 82); g.lineTo(50, 90); g.lineTo(57, 82); g.moveTo(43, 104); g.lineTo(50, 97); g.lineTo(57, 104); g.lineTo(50, 112); g.lineTo(43, 104); g.stroke(); }
    c.fillStyle = grad(c, 28, 0, 72, 0, ['#e3c069', '#8a5b2c']); c.beginPath(); c.roundRect(29, 55, 42, 8, 3); c.fill();
    for (const x of [33, 63]) { c.beginPath(); c.roundRect(x, 24, 4, 33, 2); c.fill(); } poly(c, [[26, 26], [50, 6], [74, 26]]); c.fill();
    const g = c.createRadialGradient(47, 38, 1, 50, 41, 13);
    (lit ? ['#ffffff', '#ffe9a3', '#ff9b3d'] : ['#a9c4dd', '#5b7a9d', '#2b3c5c']).forEach((k, i) => g.addColorStop(i / 2, k));
    c.fillStyle = g; ell(c, 50, 41, 11.5, 13.5); e.fillStyle = lit ? '#fff' : 'rgba(255,255,255,.1)'; ell(e, 50, 41, 11.5, 13.5);
  };
}
function worldTree(c, e) {
  const R = rng(77), w = 330, h = 350, x = w / 2;
  c.fillStyle = grad(c, x - 40, 0, x + 45, 0, ['#a87d62', '#6a4637', '#2a1820']);
  c.beginPath(); c.moveTo(x - 82, h - 10); c.quadraticCurveTo(x - 30, h - 40, x - 26, h * .52); c.lineTo(x + 26, h * .52); c.quadraticCurveTo(x + 32, h - 40, x + 86, h - 8); c.quadraticCurveTo(x, h + 6, x - 82, h - 10); c.fill();
  c.lineCap = 'round';
  for (const [tx, ty, lw] of [[60, 150, 20], [270, 145, 20], [110, 95, 17], [220, 90, 17]]) { c.strokeStyle = '#5c3b31'; c.lineWidth = lw; c.beginPath(); c.moveTo(x, h * .62); c.quadraticCurveTo(lerp(x, tx, .5), h * .5, tx, ty); c.stroke(); }
  for (let i = 0; i < 90; i++) { const t = R(), y = lerp(h * .5, h - 12, t), ww = lerp(22, 60, t * t); const px = x + (R() - .5) * 2 * ww; c.strokeStyle = ramp(PAL.bark, R(), .5); c.lineWidth = 1.6; c.beginPath(); c.moveTo(px, y); c.quadraticCurveTo(px + 3, y + 10, px + (px - x) * .13, y + 20); c.stroke(); }
  const cl = []; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU * 2 + R(), k = .4 + R() * .6; cl.push([x + Math.cos(a) * 112 * k, 112 + Math.sin(a) * 62 * k, 32 + R() * 18]); }
  cl.push([x, 88, 52]); cl.sort((p, q) => q[1] - p[1]); foliage(c, R, cl, PAL.sakura, 4.2);
  for (let i = 0; i < 60; i++) { const a = R() * TAU, k = Math.sqrt(R()), px = x + Math.cos(a) * 130 * k, py = 112 + Math.sin(a) * 84 * k; glow(e, px, py, 6, '255,255,255', .9); c.fillStyle = '#fff3d6'; ell(c, px, py, 1.8, 1.8); }
  for (let i = 0; i < 13; i++) { const px = 46 + R() * 238, y0 = 150 + R() * 25, l = 18 + R() * 42; c.strokeStyle = 'rgba(255,210,225,.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(px, y0); c.lineTo(px, y0 + l); c.stroke(); c.fillStyle = '#ffe6a6'; ell(c, px, y0 + l, 3, 4); e.fillStyle = '#fff'; ell(e, px, y0 + l, 3, 4); }
}

/** 村人と主人公。dir: 0=正面 1=背面 2=横、f: 歩行4コマ */
function person(dir, f, p, hero) {
  return (c, e) => {
    const ph = f / 4 * TAU, s = Math.sin(ph), bob = Math.abs(Math.cos(ph)) * 1.6, x = 24, y = 62 - bob, side = dir === 2;
    // 足
    for (const k of [-1, 1]) {
      const lx = side ? x + s * k * 5.5 : x + k * 4.4, ly = 62 - Math.max(0, s * k) * 3.5;
      c.fillStyle = '#2c1d22'; c.beginPath(); c.roundRect(lx - 3, ly - 9, 6, 9, 2.5); c.fill(); c.fillStyle = '#6d4630'; c.beginPath(); c.roundRect(lx - 3.2, ly - 3.6, side ? 8 : 6.4, 4, 2); c.fill();
    }
    // 外套
    const sw = side ? s * 2.4 : 0, b = c.createLinearGradient(x - 13, 0, x + 13, 0);
    p.coat.forEach((k, i) => b.addColorStop(i / (p.coat.length - 1), k));
    c.fillStyle = b; c.beginPath(); c.moveTo(x - 7, y - 33); c.bezierCurveTo(x - 12, y - 22, x - 13 - sw, y - 12, x - 13.5 - sw, y - 6); c.quadraticCurveTo(x, y - 1.5, x + 13.5 - sw, y - 6); c.bezierCurveTo(x + 12, y - 14, x + 11, y - 24, x + 7, y - 33); c.fill();
    c.strokeStyle = 'rgba(10,5,30,.3)'; c.lineWidth = 1.1; for (const k of [-6, 0, 6]) { c.beginPath(); c.moveTo(x + k * .5, y - 27); c.quadraticCurveTo(x + k, y - 14, x + k * 1.25 - sw, y - 5); c.stroke(); }
    c.strokeStyle = p.trim; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 13 - sw, y - 7); c.quadraticCurveTo(x, y - 2.8, x + 13 - sw, y - 7); c.stroke();
    if (dir === 0) { c.fillStyle = p.trim; c.fillRect(x - .9, y - 30, 1.8, 24); c.fillStyle = '#ffe08a'; ell(c, x, y - 30, 2.2, 2.2); }
    // 顔
    c.fillStyle = '#f0c39c'; if (dir !== 1) { ell(c, x + (side ? 2 : 0), y - 39, 7.2, 7.4); c.fillStyle = 'rgba(200,90,80,.35)'; ell(c, x + (side ? 5 : -4), y - 36.5, 1.8, 1.1); if (!side) ell(c, x + 4, y - 36.5, 1.8, 1.1); c.fillStyle = '#231a2c'; if (side) ell(c, x + 5.4, y - 39, 1.1, 1.8); else { ell(c, x - 2.8, y - 39, 1.1, 1.8); ell(c, x + 2.8, y - 39, 1.1, 1.8); } }
    c.fillStyle = p.hair; c.beginPath(); if (dir === 1) c.ellipse(x, y - 39, 8, 8.2, 0, 0, TAU); else if (side) { c.moveTo(x + 8, y - 43); c.quadraticCurveTo(x - 1, y - 43, x - 1, y - 33); c.quadraticCurveTo(x - 11, y - 34, x - 8, y - 43); c.quadraticCurveTo(x, y - 52, x + 8, y - 43); } else { c.moveTo(x - 8, y - 35); c.quadraticCurveTo(x - 10, y - 50, x, y - 49); c.quadraticCurveTo(x + 10, y - 50, x + 8, y - 35); c.quadraticCurveTo(x + 6, y - 43, x, y - 43.5); c.quadraticCurveTo(x - 6, y - 43, x - 8, y - 35); } c.fill();
    // 帽子
    if (p.hat) {
      c.fillStyle = grad(c, x - 14, 0, x + 14, 0, p.hat); ell(c, x, y - 44, 15, 4.6); c.beginPath(); c.moveTo(x - 9, y - 45);
      if (hero) c.bezierCurveTo(x - 6, y - 56, x - 4, y - 60, x - 8 - sw, y - 63); else c.quadraticCurveTo(x - 8, y - 54, x, y - 54);
      if (hero) c.bezierCurveTo(x + 4, y - 61, x + 7, y - 54, x + 9, y - 45); else c.quadraticCurveTo(x + 8, y - 54, x + 9, y - 45);
      c.fill(); c.strokeStyle = p.trim; c.lineWidth = 2.2; c.beginPath(); c.moveTo(x - 9, y - 46.5); c.quadraticCurveTo(x, y - 43.5, x + 9, y - 46.5); c.stroke();
    }
    c.fillStyle = '#f0c39c';
    if (hero) {
      const hx = x + (side ? 11 : 14); c.strokeStyle = '#8a5f3a'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(hx, y - 1); c.lineTo(hx, y - 44); c.quadraticCurveTo(hx, y - 50, hx + 5, y - 49); c.stroke();
      c.fillStyle = '#f0c39c'; ell(c, hx, y - 20, 2.6, 2.6);
      c.fillStyle = '#fff2b8'; ell(c, hx + 5, y - 43, 3.6, 4.4); e.fillStyle = '#fff'; ell(e, hx + 5, y - 43, 3.6, 4.4); c.strokeStyle = '#c08a3a'; c.lineWidth = 1.1; c.strokeRect(hx + 1.6, y - 47.4, 6.8, 8.8);
    } else { ell(c, x - 11 + (side ? 11 + s * 5 : 0), y - 17, 2.4, 2.4); if (!side) ell(c, x + 11, y - 17, 2.4, 2.4); }
  };
}
function sheep(f) {
  return (c) => {
    const R = rng(31), s = Math.sin(f / 4 * TAU);
    c.fillStyle = '#3b3038'; for (const [x, k] of [[14, 1], [19, -1], [32, 1], [37, -1]]) c.fillRect(x + s * k * 2.5, 27, 3.4, 11);
    foliage(c, R, [[17, 20, 9], [34, 20, 9], [25, 16, 11], [25, 24, 10]], ['#7d7690', '#a9a3b4', '#d4cdd2', '#f3ece6', '#ffffff'], 2.6);
    c.fillStyle = '#4b3d46'; ell(c, 43, 17, 5, 6.3, .35); ell(c, 38.5, 14, 4, 1.8, -.5); c.fillStyle = '#fff'; ell(c, 44.5, 15.5, 1.3, 1.3); c.fillStyle = '#111'; ell(c, 45, 15.6, .7, .8);
  };
}
/** 影の魔物。暗い体に光る目と縁取り */
function shade(f, cols, eye) {
  return (c, e) => {
    const s = Math.sin(f / 4 * TAU), w = 17 + s * 1.8, h = 25 - s * 3, x = 22, y = 41, R = rng(3);
    const body = (g) => { g.beginPath(); g.moveTo(x - w, y - 2); g.bezierCurveTo(x - w, y - h * 1.1, x - 8, y - h * 1.35, x, y - h * 1.35); g.bezierCurveTo(x + 8, y - h * 1.35, x + w, y - h * 1.1, x + w, y - 2); for (let i = 4; i >= -4; i--) g.lineTo(x + i * w / 4.6, y + (i % 2 ? 2 : -3)); g.closePath(); };
    const g = c.createRadialGradient(x - 5, y - h, 2, x, y - h * .5, w * 1.5); cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k));
    body(c); c.fillStyle = g; c.fill(); c.strokeStyle = cols[0]; c.lineWidth = 1.6; c.stroke(); body(e); e.strokeStyle = 'rgba(255,255,255,.5)'; e.lineWidth = 1.8; e.stroke();
    c.save(); body(c); c.clip(); for (let i = 0; i < 24; i++) { c.fillStyle = `rgba(255,255,255,${R() * .12})`; ell(c, x + (R() - .5) * 30, y - R() * 30, 2 + R() * 3, 1.5); } c.restore();
    for (const k of [c, e]) { k.fillStyle = k === c ? eye : '#fff'; ell(k, x - 6, y - h * .72, 3.3, 4.4, .25); ell(k, x + 6, y - h * .72, 3.3, 4.4, -.25); }
    c.fillStyle = '#1a0a22'; ell(c, x - 5.4, y - h * .7, 1.2, 2.2); ell(c, x + 5.4, y - h * .7, 1.2, 2.2); c.beginPath(); c.moveTo(x - 5, y - h * .4); c.quadraticCurveTo(x, y - h * .25, x + 5, y - h * .4); c.quadraticCurveTo(x, y - h * .33, x - 5, y - h * .4); c.fill();
    c.fillStyle = cols[1]; poly(c, [[x - 12, y - h * 1.1], [x - 14, y - h * 1.5], [x - 5, y - h * 1.28]]); c.fill(); poly(c, [[x + 12, y - h * 1.1], [x + 14, y - h * 1.5], [x + 5, y - h * 1.28]]); c.fill();
  };
}
function crop(stage) {
  return (c, e) => {
    const R = rng(60 + stage), n = [3, 5, 8, 11, 12][stage], hh = [6, 12, 19, 25, 27][stage];
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) { const a = (i / (n - 1) - .5) * 1.9, tx = 18 + Math.sin(a) * hh * .6, ty = 37 - Math.cos(a) * hh; c.strokeStyle = ramp(PAL.moss, .3 + R() * .4); c.lineWidth = 1.5; c.beginPath(); c.moveTo(18, 37); c.quadraticCurveTo(18, ty + 8, tx, ty); c.stroke(); c.fillStyle = ramp(PAL.moss, .45 + R() * .5); ell(c, tx, ty, 4.4, 2.1, a + 1.3); }
    if (stage >= 3) for (const [x, y] of [[11, 18], [25, 17], [18, 11], [18, 24]]) { const g = c.createRadialGradient(x - 1, y - 1, 0, x, y, 5); (stage === 4 ? ['#ffffff', '#9ff4ff', '#3a8cf0'] : ['#c8e6d0', '#7cae8c', '#42705c']).forEach((k, i) => g.addColorStop(i / 2, k)); c.fillStyle = g; ell(c, x, y, stage === 4 ? 4.4 : 2.8, stage === 4 ? 4.6 : 3); if (stage === 4) { e.fillStyle = 'rgba(255,255,255,.5)'; ell(e, x, y, 4.4, 4.6); } }
  };
}
function grassTall(seed, pal) {
  return (c) => { const R = rng(seed); c.lineCap = 'round'; for (let i = 0; i < 34; i++) { const x = 8 + R() * 28, h = 14 + R() * 20, b = (R() - .5) * 13; c.strokeStyle = ramp(pal, .18 + R() * .62 + h / 160); c.lineWidth = 1.1 + R() * 1.1; c.beginPath(); c.moveTo(x, 40); c.quadraticCurveTo(x, 40 - h * .6, x + b, 40 - h); c.stroke(); } };
}
function flower(seed, col, mid) {
  return (c, e) => { const R = rng(seed); c.lineCap = 'round'; for (let i = 0; i < 5; i++) { const x = 4 + R() * 16, y = 6 + R() * 9; c.strokeStyle = ramp(PAL.oak, .35 + R() * .3); c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 1, y + 8); c.stroke(); for (let k = 0; k < 5; k++) { c.fillStyle = col; const a = k / 5 * TAU + R() * .4; ell(c, x + Math.cos(a) * 2, y + Math.sin(a) * 1.7, 1.7, 1.3, a); } c.fillStyle = mid; ell(c, x, y, 1.1, 1); e.fillStyle = 'rgba(255,255,255,.16)'; ell(e, x, y, 2.4, 2.2); } };
}
function tuft(seed, pal) {
  return (c) => { const R = rng(seed); c.lineCap = 'round'; for (let i = 0; i < 13; i++) { const x = 5 + R() * 18; c.strokeStyle = ramp(pal, .25 + R() * .5, .9); c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, 16); c.quadraticCurveTo(x, 10, x + (R() - .5) * 9, 4 + R() * 6); c.stroke(); } };
}
function pebbles(seed) {
  return (c) => { const R = rng(seed); for (let i = 0; i < 5; i++) { const x = 5 + R() * 18, y = 5 + R() * 8, r = 1.2 + R() * 2.6; c.fillStyle = 'rgba(10,15,25,.35)'; ell(c, x + .7, y + .9, r, r * .7); c.fillStyle = ramp(PAL.stone, .4 + R() * .5); ell(c, x, y, r, r * .72); c.fillStyle = 'rgba(255,255,255,.3)'; ell(c, x - r * .3, y - r * .25, r * .4, r * .25); } };
}

const people = [
  { coat: ['#e27d60', '#a3423f', '#54203a'], trim: '#ffd98f', hair: '#4a2a22', hat: null },
  { coat: ['#8fc1a9', '#3f7f76', '#1f3f4f'], trim: '#e9f2c9', hair: '#c98a4b', hat: ['#f0d59a', '#c49a5a', '#7d5a38'] },
  { coat: ['#f1cf83', '#c08a3f', '#693f2b'], trim: '#7c3f33', hair: '#20202c', hat: null },
  { coat: ['#b7a4e3', '#6b58a8', '#332c63'], trim: '#ffcbdc', hair: '#e8e2da', hat: ['#8d74c9', '#594394', '#2f2557'] },
];
const heroPal = { coat: ['#62b6f2', '#2c63bd', '#1b2a6b'], trim: '#ffd977', hair: '#e8a659', hat: ['#4f9be6', '#2a55ad', '#182360'] };
const shades = [[['#b48cff', '#5b3aa6', '#21134a'], '#fff3a1'], [['#6ff0e0', '#1f7f8c', '#0d2b45'], '#eaffff'], [['#ff8f8f', '#a82d4f', '#3a0d2e'], '#ffe28a']];

/** スプライト定義。[名前, 幅, 高さ, 描画関数, 原点x, 原点y] */
export function spriteDefs() {
  const d = [];
  const add = (name, w, h, draw, ax = .5, ay = .95) => d.push({ name, w, h, draw, ax, ay });
  add('oak0', 150, 170, tree(1, PAL.oak, 150, 170)); add('oak1', 165, 180, tree(2, PAL.moss, 165, 180, 1.05)); add('oak2', 130, 150, tree(8, PAL.oak, 130, 150));
  add('gold0', 150, 165, tree(4, PAL.gold, 150, 165)); add('sakura0', 155, 168, tree(6, PAL.sakura, 155, 168)); add('sakura1', 130, 145, tree(16, PAL.sakura, 130, 145));
  add('pine0', 104, 178, pine(1, 104, 178)); add('pine1', 88, 150, pine(2, 88, 150)); add('pine2', 110, 190, pine(3, 110, 190, true));
  add('bush0', 60, 46, bush(1, PAL.oak), .5, .9); add('bush1', 60, 46, bush(2, PAL.moss, '#ff6f91'), .5, .9); add('bush2', 60, 46, bush(3, PAL.gold), .5, .9);
  add('rock0', 64, 48, rock(1, 64, 48, true), .5, .85); add('rock1', 44, 36, rock(2, 44, 36), .5, .85); add('rock2', 84, 70, rock(3, 84, 70, true), .5, .88);
  add('shroom0', 46, 42, mushroom(1, ['#b7fff4', '#37c6d0', '#1c6f9c'], '#e9ffff')); add('shroom1', 46, 42, mushroom(2, ['#ffd0f4', '#d964d8', '#7a329c'], '#fff0ff'));
  add('house0', 190, 190, house(1, ['#3a1420', '#7c2b33', '#b84a3e', '#e27f55', '#f7b98a'])); add('house1', 190, 190, house(2, ['#15213f', '#28477a', '#4475a8', '#79a9cb', '#c0dcea'])); add('house2', 190, 190, house(3, ['#142f2d', '#25584b', '#3f8465', '#78b182', '#c9dfa8']));
  add('lamp', 33, 88, lamp, .5, .97); add('well', 80, 84, well, .5, .9); add('fence', 64, 40, fence);
  add('pumpkin0', 32, 32, pumpkin(1), .5, .68); add('pumpkin1', 32, 32, pumpkin(2), .5, .68); add('barrel', 32, 36, barrel, .5, .75);
  add('beacon0', 100, 170, beacon(false)); add('beacon1', 100, 170, beacon(true)); add('worldtree', 330, 350, worldTree, .5, .95);
  for (let i = 0; i < 3; i++) add('tall' + i, 44, 42, grassTall(i + 1, i === 1 ? PAL.moss : PAL.oak));
  for (const [dir, n] of ['f', 'b', 's'].entries()) for (let f = 0; f < 4; f++) {
    add(`hero_${n}${f}`, 48, 66, person(dir, f, heroPal, true)); people.forEach((p, i) => add(`man${i}_${n}${f}`, 48, 66, person(dir, f, p, false)));
  }
  for (let f = 0; f < 4; f++) { add(`sheep${f}`, 52, 40, sheep(f)); shades.forEach((s, i) => add(`shade${i}_${f}`, 44, 48, shade(f, s[0], s[1]), .5, .88)); }
  for (let i = 0; i < 5; i++) add('crop' + i, 36, 40, crop(i));
  const fl = [['#ff8fae', '#ffe08a'], ['#ffffff', '#ffcf4a'], ['#b79bff', '#fff0b0'], ['#ffd75e', '#e0762a'], ['#7fd6ff', '#ffffff'], ['#ff6f61', '#ffe08a']];
  fl.forEach((k, i) => add('flower' + i, 26, 24, flower(i + 1, ...k), .5, .5));
  for (let i = 0; i < 6; i++) add('tuft' + i, 28, 18, tuft(i + 1, i % 2 ? PAL.moss : PAL.oak), .5, .5);
  for (let i = 0; i < 4; i++) add('pebble' + i, 28, 18, pebbles(i + 1), .5, .5);
  // エフェクト
  add('orb', 28, 28, (c, e) => { glow(c, 14, 14, 14, '255,255,255', .9); glow(e, 14, 14, 14, '255,255,255', 1); c.fillStyle = e.fillStyle = '#fff'; ell(c, 14, 14, 5, 5); ell(e, 14, 14, 5, 5); }, .5, .5);
  add('glow', 64, 64, (c, e) => { glow(c, 32, 32, 32, '255,255,255', .8); glow(e, 32, 32, 32); }, .5, .5);
  add('smoke', 64, 64, (c) => { const R = rng(4); for (let i = 0; i < 22; i++) { const a = R() * TAU, r = R() * 16; glow(c, 32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 16, '235,235,250', .16); } }, .5, .5);
  add('petal', 10, 8, (c) => { c.fillStyle = grad(c, 0, 0, 10, 8, ['#fff0f3', '#f59ab8']); c.beginPath(); c.moveTo(0, 4); c.quadraticCurveTo(5, -2, 10, 3); c.quadraticCurveTo(6, 9, 0, 4); c.fill(); }, .5, .5);
  add('gem', 18, 22, (c, e) => { for (const [p, k] of [[[[9, 0], [1, 8], [9, 21]], '#d8fff2'], [[[9, 0], [17, 8], [9, 21]], '#43c9a5'], [[[9, 0], [5, 8], [9, 21], [13, 8]], '#92f5d4']]) { poly(c, p); c.fillStyle = k; c.fill(); poly(e, p); e.fillStyle = 'rgba(255,255,255,.8)'; e.fill(); } }, .5, .8);
  add('rain', 4, 44, (c, e) => { for (const [g, a] of [[c, .62], [e, .16]]) { g.fillStyle = grad(g, 0, 0, 0, 44, ['rgba(200,225,255,0)', `rgba(225,240,255,${a})`]); g.fillRect(1.2, 0, 1.5, 44); } }, .5, 1);
  add('ripple', 32, 18, (c) => { c.strokeStyle = 'rgba(220,240,255,.8)'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(16, 9, 13, 6.5, 0, 0, TAU); c.stroke(); }, .5, .5);
  // 画面手前のレイヤー（オーバードロー比較に使う）
  for (let k = 0; k < 2; k++) add('fg' + k, 300, 200, (c) => {
    const R = rng(90 + k); c.filter = 'blur(3px)'; c.lineCap = 'round';
    for (let i = 0; i < 24; i++) { const a = R() * 1.5 + .03, l = 80 + R() * 165, ex = Math.cos(a) * l * 1.05, ey = Math.sin(a) * l * .68; c.strokeStyle = '#091421'; c.lineWidth = 3; c.beginPath(); c.moveTo(-10, -10); c.quadraticCurveTo(ex * .5, ey * .25, ex, ey); c.stroke(); for (let j = 3; j < 14; j++) { const t = j / 13, px = ex * t, py = lerp(ey * .25 * 2 * t * (1 - t) + ey * t * t, ey * t, .3); for (const s of [-1, 1]) { c.fillStyle = ramp(['#07111d', '#10263a', '#1c3d4c'], R()); ell(c, px + s * 6, py + s * 5, 13 * (1.15 - t * .6), 4.2, a + s * .8); } } }
    c.filter = 'none';
  }, 0, 0);
  add('mist', 300, 130, (c) => { const R = rng(12); for (let i = 0; i < 46; i++) { const t = R(), x = 55 + t * 190, r = 24 + R() * 28; glow(c, x, 65 + (R() - .5) * 34, r, '190,212,245', .085); } }, 0, 0);
  add('shaft', 220, 220, (c) => { c.filter = 'blur(6px)'; for (const [x, w, a] of [[150, 24, .17], [105, 13, .13], [180, 10, .12], [75, 8, .08]]) { c.fillStyle = grad(c, x, 0, x - 60, 205, [`rgba(190,215,255,${a})`, 'rgba(190,215,255,0)']); poly(c, [[x, 6], [x + w, 6], [x - 48 + w * 1.5, 205], [x - 62, 205]]); c.fill(); } c.filter = 'none'; }, 0, 0);
  return d;
}

/** 継ぎ目なく並ぶ512x512の地面テクスチャ。アルファには高さを入れる */
export function groundTextures() {
  const N = 512, out = [];
  const make = (seed, base, paint) => {
    const cv = new OffscreenCanvas(N, N), c = cv.getContext('2d', { willReadFrequently: true }), R = rng(seed);
    c.fillStyle = base; c.fillRect(0, 0, N, N);
    const wrap = (x, y, r, fn) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) if (x + ox > -r && x + ox < N + r && y + oy > -r && y + oy < N + r) { c.save(); c.translate(x + ox, y + oy); fn(); c.restore(); } };
    paint(c, R, wrap); const im = c.getImageData(0, 0, N, N), p = im.data;
    for (let i = 0; i < p.length; i += 4) p[i + 3] = clamp((p[i] * .3 + p[i + 1] * .55 + p[i + 2] * .15) * 1.25, 1, 255);
    out.push(new Uint8Array(p.buffer));
  };
  const spots = (c, R, wrap, n, cols, r0, r1, a) => { for (let i = 0; i < n; i++) { const r = lerp(r0, r1, R()), col = ramp(cols, R(), a), q = R() * 3; wrap(R() * N, R() * N, r * 1.2, () => { c.fillStyle = col; ell(c, 0, 0, r, r * .65, q); }); } };
  make(1, '#3f7042', (c, R, wrap) => {
    spots(c, R, wrap, 240, ['#2c5a3c', '#4d8246', '#658f47'], 14, 46, .16);
    for (let i = 0; i < 7500; i++) { const l = 5 + R() * 9, b = (R() - .5) * 7, col = ramp(['#24513a', '#3d7342', '#5f9449', '#8db55a'], R() * .62 + i / 7500 * .38, .75); wrap(R() * N, R() * N, 18, () => { c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0, -l * .6, b, -l); c.stroke(); }); }
  });
  make(2, '#9a7650', (c, R, wrap) => { spots(c, R, wrap, 420, ['#7a5a3e', '#a98458', '#c19e6d'], 8, 40, .2); spots(c, R, wrap, 2600, ['#5e4330', '#8f6d4a', '#cfb083'], .8, 3, .55); spots(c, R, wrap, 150, ['#857b76', '#b4aaa0'], 2.5, 6, .85); });
  make(3, '#4a4d5a', (c, R, wrap) => {
    const g = 32; for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) { const x = i * 64 + (j % 2) * 32 + 32 + (R() - .5) * 5, y = j * g + 16, w = 55 + R() * 5, h = 25 + R() * 3, l = .35 + R() * .42; wrap(x, y, 50, () => { c.fillStyle = grad(c, -w / 2, -h / 2, w / 2, h / 2, [ramp(PAL.stone, l + .2), ramp(PAL.stone, l - .08)]); c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 9); c.fill(); c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-w / 2 + 8, -h / 2 + 1); c.lineTo(w / 2 - 8, -h / 2 + 1); c.stroke(); }); }
    spots(c, R, wrap, 1500, ['#33363f', '#c9c9c4'], .6, 2, .3); spots(c, R, wrap, 160, ['#37634a', '#58844f'], 2, 7, .3);
  });
  make(4, '#5b3b2b', (c, R, wrap) => { for (let y = 0; y < N; y += 32) { c.fillStyle = grad(c, 0, y, 0, y + 32, ['#3a2219', '#7d5539', '#8b6142', '#3a2219']); c.fillRect(0, y, N, 32); } spots(c, R, wrap, 3600, ['#341f17', '#6d4831', '#a47a55'], 1, 3.6, .5); });
  return { size: N, layers: out };
}
