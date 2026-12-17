// 8. 物理ボディのスリープ: 止まった物体は、何かが触れるまで物理計算から外す。

const CELL = 40, SLEEP_SPEED = 5, SLEEP_AFTER = 0.5;
const key = (x, y) => Math.floor(x / CELL) * 73856 + Math.floor(y / CELL);

/** 見下ろし型の円形ボディ用ミニ物理。かぼちゃと樽に使う */
export class BodyWorld {
  constructor() { this.bodies = []; this.allowSleep = true; this.stepped = 0; this.cells = new Map(); }

  add(b) {
    Object.assign(b, { vx: 0, vy: 0, still: 0, asleep: false, cell: key(b.x, b.y) });
    this.bodies.push(b); this.#insert(b);
    return b;
  }
  wake(b) { b.asleep = false; b.still = 0; }
  push(b, ix, iy) { b.vx += ix; b.vy += iy; this.wake(b); }

  /** 起きているボディだけを進める */
  step(dt) {
    this.stepped = 0;
    for (const b of this.bodies) {
      if (b.asleep) { if (this.allowSleep) continue; this.wake(b); }
      this.stepped++;
      b.x += b.vx * dt; b.y += b.vy * dt;
      const drag = Math.exp(-3.2 * dt);
      b.vx *= drag; b.vy *= drag;
      b.rot += b.vx * dt * 0.05;
      this.#collide(b);
      this.#rehash(b);
      if (b.vx * b.vx + b.vy * b.vy < SLEEP_SPEED * SLEEP_SPEED) {
        b.still += dt;
        if (this.allowSleep && b.still > SLEEP_AFTER) { b.asleep = true; b.vx = b.vy = 0; }
      } else b.still = 0;
    }
  }
  /** 円の範囲に触れるボディを列挙する */
  near(x, y, r, fn) {
    for (let cy = -1; cy <= 1; cy++) for (let cx = -1; cx <= 1; cx++) {
      const c = this.cells.get(key(x + cx * CELL, y + cy * CELL));
      if (!c) continue;
      for (const b of [...c]) {
        const dx = b.x - x, dy = b.y - y, rr = r + b.r;
        if (dx * dx + dy * dy < rr * rr) fn(b, dx, dy);
      }
    }
  }
  #collide(a) {
    this.near(a.x, a.y, a.r, (b, dx, dy) => {
      if (a === b) return;
      const d = Math.hypot(dx, dy) || 0.01, nx = dx / d, ny = dy / d, pen = a.r + b.r - d;
      if (pen < 0.4) return;                       // 微小な重なりは許容（起こし合いを防ぐ）
      a.x -= nx * pen * 0.5; a.y -= ny * pen * 0.5;
      b.x += nx * pen * 0.5; b.y += ny * pen * 0.5;
      this.#rehash(b);
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel > 0) {
        const j = rel * 0.7;
        a.vx -= nx * j; a.vy -= ny * j; b.vx += nx * j; b.vy += ny * j;
      }
      this.wake(b);                                // 触れられたら起きる
    });
  }
  #insert(b) {
    let c = this.cells.get(b.cell);
    if (!c) this.cells.set(b.cell, c = new Set());
    c.add(b);
  }
  #rehash(b) {
    const k = key(b.x, b.y);
    if (k === b.cell) return;
    const old = this.cells.get(b.cell);
    old.delete(b); if (!old.size) this.cells.delete(b.cell);
    b.cell = k; this.#insert(b);
  }
}
