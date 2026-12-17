// 1手法ずつOFFにして、数とCPU時間を測る
import { TECHS } from './game.js';
import { CENTER } from './terrain.js';

export const METRIC = {
  culling: (g) => g.m.drawn, atlas: (g) => g.m.draws, tilemap: (g) => g.m.tileUp, overdraw: (g) => g.m.shaded, bake: (g) => g.m.deco, anim: (g) => g.m.anims, throttle: (g) => g.m.thinks, sleep: (g) => g.m.awake,
  catchup: (g) => g.m.cropTicks, dirty: (g) => g.hud.recomputes, grid: (g) => g.m.checks, stream: (g) => g.m.chunks, pool: (g) => g.parts.created + g.bullets.created, weather: (g) => g.m.drops,
};
const CUMULATIVE = new Set(['dirty', 'pool']);

export async function runBench(g, onProgress, { rounds = 4, warm = 20, frames = 60, enemies = 1000 } = {}) {
  const P = g.player, keep = { target: g.enemyTarget, auto: g.input.auto, editor: g.editor, lens: g.lens, x: P.x, y: P.y, cfg: { ...g.cfg } };
  Object.assign(g, { enemyTarget: enemies, editor: false, editT: 0, lens: null, benching: true }); g.input.auto = true;
  P.x = CENTER; P.y = CENTER + 200;                  // 毎回同じ場所に立たせる
  const rest = () => new Promise((r) => requestAnimationFrame(r));
  const run = async (n, sum, key) => { for (let i = 0; i < n; i++) { g.step(1 / 60); g.render(); if (sum) { sum.update += g.ms.update; sum.render += g.ms.render; sum.value += METRIC[key](g); sum.n++; } if (i % 5 === 4) await rest(); } };
  const measure = async (key, sum) => { await run(warm); const c0 = METRIC[key](g); const v0 = sum.value; await run(frames, sum, key); if (CUMULATIVE.has(key)) sum.value = v0 + METRIC[key](g) - c0; };
  g.setAll(true); await run(240);
  const rows = [];
  for (const [i, t] of TECHS.entries()) {
    onProgress?.(i, TECHS.length, t);
    const on = { update: 0, render: 0, value: 0, n: 0 }, off = { ...on };
    for (let k = 0; k < rounds; k++) { await measure(t, on); g.set(t, false); await measure(t, off); g.set(t, true); }   // ON/OFFを交互に測り、場面の変化を打ち消す
    for (const s of [on, off]) { s.update /= s.n; s.render /= s.n; s.ms = s.update + s.render; if (!CUMULATIVE.has(t)) s.value /= s.n; }
    rows.push({ t, on, off });
  }
  g.enemyTarget = keep.target; g.input.auto = keep.auto; g.editor = keep.editor; g.lens = keep.lens; P.x = keep.x; P.y = keep.y; for (const t of TECHS) g.set(t, keep.cfg[t]); g.benching = false;
  return rows;
}
