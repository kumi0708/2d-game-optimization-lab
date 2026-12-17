// 「最適化しても結果が変わらない」ことを手法ごとに確認する。
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectVisible } from '../src/techniques/01-frustum-culling.js';
import { packShelves, countBatches } from '../src/techniques/02-texture-atlas.js';
import { buildTileBuffer, explodeTiles } from '../src/techniques/03-tilemap.js';
import { layerQuad, shadedPixels } from '../src/techniques/04-overdraw-trim.js';
import { BakeCache } from '../src/techniques/05-static-bake.js';
import { stepAnimations } from '../src/techniques/06-animation-culling.js';
import { shouldThink } from '../src/techniques/07-update-throttling.js';
import { BodyWorld } from '../src/techniques/08-sleeping-bodies.js';
import { advanceCrop, CropField } from '../src/techniques/09-catch-up.js';
import { Cached } from '../src/techniques/10-dirty-flag.js';
import { SpatialGrid } from '../src/techniques/11-spatial-grid.js';
import { ChunkStreamer } from '../src/techniques/12-chunk-streaming.js';
import { Pool } from '../src/techniques/13-object-pool.js';
import { Rain, weatherArea } from '../src/techniques/14-camera-weather.js';

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const view = { x0: 1000, y0: 1000, x1: 2138, y1: 1640 };

test('01 カリング: 画面内の要素は1つも落とさない', () => {
  const s = { w: 20, h: 30 };
  const all = Array.from({ length: 10000 }, () => ({ x: rnd() * 4096, y: rnd() * 4096, sc: 1, s }));
  const out = []; collectVisible(all, view, out, true);
  const inside = all.filter((e) => e.x > view.x0 && e.x < view.x1 && e.y > view.y0 && e.y < view.y1);
  assert.ok(inside.every((e) => out.includes(e)));
  assert.ok(out.length < all.length / 5);
});
test('02 アトラス: 重ならず、ドローコールは1回になる', () => {
  const it = Array.from({ length: 64 }, () => ({ w: 10 + (rnd() * 90 | 0), h: 10 + (rnd() * 90 | 0) }));
  const h = packShelves(it, 512);
  for (const a of it) {
    assert.ok(a.px + a.w <= 512 && a.py + a.h <= h);
    for (const b of it) if (a !== b) assert.ok(a.px + a.w <= b.px || b.px + b.w <= a.px || a.py + a.h <= b.py || b.py + b.h <= a.py);
  }
  const order = Array.from({ length: 1000 }, () => rnd() * 64 | 0);
  assert.ok(countBatches(order) > 900);
  assert.equal(countBatches(order.map(() => 0)), 1);
});
test('03 タイルマップ: 1枚ずつ持つ場合と同じ内容', () => {
  const buf = buildTileBuffer(2, 3, (x, y, o) => { o[0] = x / 4096; o[1] = y / 4096; o[2] = o[3] = 0; });
  const t = explodeTiles(buf);
  assert.equal(t.length, 256);
  assert.deepEqual([t[0].x, t[0].y], [1024, 1536]);
  assert.deepEqual([...t[0].corners.slice(4, 8)], [...t[1].corners.slice(0, 4)]);
});
test('04 オーバードロー: 切り詰めると塗る面積が減る', () => {
  const scr = { w: 480, h: 270 }, c = { x: -20, y: 100, w: 120, h: 80 };
  assert.equal(shadedPixels([layerQuad(c, scr, false)]), 129600);
  assert.equal(shadedPixels([layerQuad(c, scr, true)]), 8000);
});
test('05 ベイク: 2回目以降は作り直さず、上限を超えたら古い順に解放', () => {
  const freed = [], c = new BakeCache(2, (s) => s * 10, (t) => freed.push(t));
  c.get('a', 1); c.get('b', 2); c.get('a', 1); c.get('c', 3);
  assert.equal(c.bakes, 3); assert.deepEqual(freed, [20]);
});
test('06 アニメーション: 画面外は止まる', () => {
  const mk = (x) => ({ x, y: 1200, f: 0, animate() { this.f++; } }), l = [mk(1500), mk(9000)];
  assert.equal(stepAnimations(l, view, 1, true), 1);
  assert.deepEqual(l.map((e) => e.f), [1, 0]);
  assert.equal(stepAnimations(l, view, 1, false), 2);
});
test('07 スロットリング: idでずらすとtickごとの回数が平らになる', () => {
  const run = (stagger) => Array.from({ length: 10 }, (_, t) => {
    let n = 0; for (let id = 0; id < 1000; id++) n += shouldThink(id, t, 9999, 0, true, stagger); return n;
  });
  assert.deepEqual(run(true), Array(10).fill(100));
  assert.equal(Math.max(...run(false)), 1000);
});
test('08 スリープ: 全員眠り、触れると起きる', () => {
  const w = new BodyWorld();
  for (let i = 0; i < 100; i++) w.add({ x: rnd() * 250, y: rnd() * 250, r: 13, rot: 0 });
  for (let i = 0; i < 1200; i++) w.step(1 / 60);
  assert.ok(w.bodies.every((b) => b.asleep)); assert.equal(w.stepped, 0);
  w.push(w.bodies[0], 200, 0); w.step(1 / 60);
  assert.ok(w.stepped >= 1);
});
test('09 キャッチアップ: 毎tick更新と一括更新が同じ結果', () => {
  const a = { stage: 0, t: 0 }, f = new CropField([{ stage: 0, t: 0 }]);
  f.onUnload(0);
  for (let i = 0; i < 50 * 60; i++) advanceCrop(a, 1 / 60);
  f.onLoad(50);
  assert.equal(a.stage, 2); assert.equal(f.crops[0].stage, 2);
  assert.ok(Math.abs(a.t - f.crops[0].t) < 1e-6);
});
test('10 ダーティフラグ: 600フレーム・3変更で4回だけ計算', () => {
  let v = 1; const c = new Cached(() => v * 2);
  for (let i = 0; i < 600; i++) { if (i % 200 === 100) { v++; c.invalidate(); } assert.equal(c.get(), v * 2); }
  assert.equal(c.recomputes, 4);
});
test('11 空間グリッド: 総当たりと同じ相手を見つける（負座標も）', () => {
  const p = Array.from({ length: 2000 }, () => ({ x: rnd() * 2000 - 1000, y: rnd() * 2000 - 1000 }));
  const g = new SpatialGrid(32), b = new SpatialGrid(32); b.enabled = false;
  g.rebuild(p); b.rebuild(p);
  for (const q of p) {
    assert.deepEqual(new Set(g.query(q.x, q.y, 32, [])), new Set(b.query(q.x, q.y, 32, [])));
  }
  assert.ok(g.checks * 50 < b.checks);
});
test('12 ストリーミング: 世界を横断しても欠けない', () => {
  const s = new ChunkStreamer({ size: 512, count: 32, margin: 256, load: (cx, cy) => ({ cx, cy }), unload() {} });
  let max = 0;
  for (let p = 0; p < 15200; p += 7) {
    const v = { x0: p, y0: p, x1: p + 1138, y1: p + 640 };
    s.update(v); max = Math.max(max, s.loaded.size);
    for (let y = p / 512 | 0; y <= Math.min(31, (p + 640) / 512 | 0); y++)
      for (let x = p / 512 | 0; x <= Math.min(31, (p + 1138) / 512 | 0); x++) assert.ok(s.loaded.has(y * 32 + x));
  }
  assert.ok(max <= 25);
});
test('13 プール: 暖まったら新しく作らず、状態も漏れない', () => {
  const p = new Pool(() => ({}), (o, x) => { o.x = x; o.age = 0; });
  for (let k = 0; k < 20; k++) {
    for (let i = 0; i < 100; i++) { const o = p.take(i); assert.equal(o.age, 0); o.age = 99; }
    while (p.live.length) p.releaseAt(0);
  }
  assert.equal(p.spawned, 2000); assert.equal(p.created, 100);
});
test('14 天候: カメラが動いても残った粒はワールドに固定', () => {
  const r = new Rain(rnd); r.update(0, weatherArea(view, 16384, true), 1);
  const bx = r.x.slice(0, r.n), moved = { x0: view.x0 + 50, x1: view.x1 + 50, y0: view.y0, y1: view.y1 };
  r.update(0, weatherArea(moved, 16384, true), 1);
  let same = 0; for (let i = 0; i < r.n; i++) same += r.x[i] === bx[i];
  assert.ok(same / r.n > 0.9);
  const g = weatherArea(view, 16384, false);
  assert.ok((g.x1 * g.y1) / 2500 / r.n > 100);
});
