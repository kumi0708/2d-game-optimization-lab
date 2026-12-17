// 世界の形。村・道・湖・畑は座標から決まる純粋な関数なので、チャンクをいつ読み込んでも同じ結果になる。
import { rng, fbm, noise, smooth } from './util.js';
import { CHUNK } from './techniques/03-tilemap.js';

export const CHUNKS = 32, WORLD = CHUNK * CHUNKS, CENTER = WORLD / 2;
/** 0番が中央の大樹の村、1〜5が灯台のある村 */
export const VILLAGES = [{ x: CENTER, y: CENTER }];
for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; VILLAGES.push({ x: Math.round(CENTER + Math.cos(a) * 2300), y: Math.round(CENTER + Math.sin(a) * 2300) }); }
export const FARMS = VILLAGES.flatMap((v, i) => [{ x: v.x - 620, y: v.y + 140 + (i % 2) * 60 }, { x: v.x + 400, y: v.y + 190 }]).map((f) => ({ ...f, w: 256, h: 192 }));

const hubs = VILLAGES.slice(1);
const roads = [...hubs.map((h) => [VILLAGES[0], h]), ...hubs.map((h, i) => [h, hubs[(i + 1) % 5]])];
function roadDistance(x, y) {
  let best = 1e9;
  for (const [a, b] of roads) {
    const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, y - a.y - dy * t));
  }
  return best;
}
export function villageDistance(x, y) { let d = 1e9; for (const v of VILLAGES) d = Math.min(d, Math.hypot(x - v.x, y - v.y)); return d; }

/** out = [水, 道, 石畳, 畑]。0.5が境界線 */
export function terrain(x, y, out) {
  const wob = (noise(x / 170, y / 170) - .5) * 150, vd = villageDistance(x, y), rd = roadDistance(x + wob, y - wob);
  out[1] = 1 - rd / 78;
  out[2] = 1 - (vd + wob * .25) / 420;
  out[0] = .5 + (fbm(x / 900 + 40, y / 900 + 11) - .605) * 6 - smooth(260, 90, rd) - smooth(1050, 700, vd) * 1.2;
  out[3] = 0;
  for (const f of FARMS) if (x >= f.x - 4 && x <= f.x + f.w + 4 && y >= f.y - 4 && y <= f.y + f.h + 4) out[3] = 1;
  return out;
}

// 建物や畑は先に全部の座標だけ決め、チャンクごとに仕分けておく
const placed = new Map();
const keyOf = (x, y) => Math.floor(y / CHUNK) * CHUNKS + Math.floor(x / CHUNK);
const place = (o) => { const k = keyOf(o.x, o.y); if (!placed.has(k)) placed.set(k, { props: [], crops: [] }); placed.get(k)[o.crop ? 'crops' : 'props'].push(o); };
export const PILES = [];
VILLAGES.forEach((v, i) => {
  const R = rng(100 + i);
  place(i ? { name: 'beacon0', x: v.x, y: v.y, r: 34, beacon: i - 1 } : { name: 'worldtree', x: v.x, y: v.y, r: 46 });
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * Math.PI * 2 + .2 + i, d = 330 + R() * 90, x = v.x + Math.cos(a) * d * 1.2, y = v.y + Math.sin(a) * d * .92 + 40;
    if (roadDistance(x, y - 30) < 105 || FARMS.some((f) => x > f.x - 110 && x < f.x + f.w + 110 && y > f.y - 20 && y < f.y + f.h + 200)) continue;
    place({ name: 'house' + (k + i) % 3, x, y, r: 62, box: true });
  }
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + .39; place({ name: 'lamp', x: v.x + Math.cos(a) * 215, y: v.y + Math.sin(a) * 180, r: 7 }); }
  place({ name: 'well', x: v.x + 130, y: v.y - 95, r: 32 });
  for (let k = 0; k < 4; k++) PILES.push({ x: v.x + Math.cos(k * 1.57 + .75) * 170, y: v.y + Math.sin(k * 1.57 + .75) * 130 + 30 });
});
for (const f of FARMS) {
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) place({ crop: true, x: f.x + 32 + i * 32, y: f.y + 34 + j * 32 });
  for (let i = 0; i < 4; i++) for (const y of [f.y - 6, f.y + f.h + 22]) place({ name: 'fence', x: f.x + 32 + i * 64, y, r: 0 });
}
for (const [a, b] of roads) { const n = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / 330); for (let i = 2; i < n - 1; i++) { const t = i / n, s = i % 2 ? 1 : -1, l = Math.hypot(b.x - a.x, b.y - a.y); place({ name: 'lamp', x: a.x + (b.x - a.x) * t - (b.y - a.y) / l * 74 * s, y: a.y + (b.y - a.y) * t + (b.x - a.x) / l * 74 * s, r: 7 }); } }
export const placedIn = (k) => placed.get(k) || { props: [], crops: [] };
export const allCrops = () => [...placed].filter(([, v]) => v.crops.length).map(([k, v]) => [k, v.crops]);

const t = [0, 0, 0, 0];
/** 1チャンクぶんの木・岩・草花を決める（シードはチャンク座標） */
export function scatter(cx, cy) {
  const R = rng(cy * 977 + cx * 131 + 7), props = [], deco = [], x0 = cx * CHUNK, y0 = cy * CHUNK;
  const forest = fbm(cx * .37 + 5, cy * .37 + 2);
  for (let i = 0; i < 46; i++) {
    const x = x0 + R() * CHUNK, y = y0 + R() * CHUNK, q = R(), pick = R(), vd = villageDistance(x, y);
    terrain(x, y, t);
    if (Math.max(...t) > .3 || x < 60 || y < 60 || x > WORLD - 60 || y > WORLD - 60) continue;
    if (vd < 520 && q > .25) continue;
    if (FARMS.some((f) => x > f.x - 60 && x < f.x + f.w + 60 && y > f.y - 30 && y < f.y + f.h + 130)) continue;
    const big = q < .25 + forest * .75 && vd > 540;
    if (props.some((p) => Math.hypot(p.x - x, (p.y - y) * 1.3) < (big && p.r > 10 ? 72 : 34))) continue;
    if (big) {
      const biome = noise(x / 1300 + 3, y / 1300 + 8);
      const set = biome < .36 ? ['pine0', 'pine1', 'pine2', 'pine0'] : biome < .52 ? ['oak0', 'oak1', 'pine0', 'oak2'] : biome < .66 ? ['oak0', 'oak1', 'sakura0', 'oak2'] : ['gold0', 'oak1', 'sakura1', 'gold0'];
      props.push({ name: set[pick * 4 | 0], x, y, r: 13, sway: 5, sc: .88 + R() * .3, flip: R() < .5 });
    } else {
      const n = ['bush0', 'bush1', 'bush2', 'tall0', 'tall1', 'tall2', 'tall0', 'rock0', 'rock1', 'rock2', 'shroom0', 'shroom1'][pick * 12 | 0];
      props.push({ name: n, x, y, r: n.startsWith('rock') ? 22 : 0, sway: n.startsWith('tall') ? 7 : n.startsWith('bush') ? 2 : 0, sc: .85 + R() * .35, flip: R() < .5 });
    }
  }
  for (let i = 0; i < 190; i++) {
    const x = x0 + 14 + R() * (CHUNK - 28), y = y0 + 12 + R() * (CHUNK - 24), pick = R(), f = noise(x / 210, y / 210);
    terrain(x, y, t);
    if (t[0] > .34 || t[3] > .2) continue;
    const hard = Math.max(t[1], t[2]) > .46;
    if (hard && pick < .82) continue;
    const n = hard || pick > .93 ? 'pebble' + (R() * 4 | 0) : f > .52 && pick < .62 ? 'flower' + (noise(x / 420 + 9, y / 420) * 8.9 | 0) % 6 : 'tuft' + (R() * 6 | 0);
    deco.push({ name: n, x, y, sc: .85 + R() * .5, flip: R() < .5 });
  }
  return { props, deco };
}
