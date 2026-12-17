// 14. カメラ追従の天候: 雨粒をマップ全体ではなく、カメラの周囲だけに降らせる。

export const AREA_PER_DROP = 2500;  // 雨粒1つが受け持つ面積
export const FALL = 320;            // 落下距離
export const MARGIN = 64;

/** 雨を降らせる範囲。下側は「まだ空中で画面内に見える粒」のぶん広げる */
export function weatherArea(view, world, local) {
  return local
    ? { x0: view.x0 - MARGIN, y0: view.y0 - MARGIN, x1: view.x1 + MARGIN, y1: view.y1 + MARGIN + FALL }
    : { x0: 0, y0: 0, x1: world, y1: world };
}

export class Rain {
  constructor(random = Math.random) { this.n = 0; this.random = random; this.x = this.y = this.z = new Float32Array(0); }

  /** 粒はワールド座標のまま。はみ出した粒だけ反対側へ回すので、カメラが動いても雨は流れない */
  update(dt, area, amount) {
    const w = area.x1 - area.x0, h = area.y1 - area.y0;
    const n = Math.round(w * h / AREA_PER_DROP * amount);
    if (n > this.x.length) {
      const grow = (a) => { const b = new Float32Array(Math.ceil(n * 1.2)); b.set(a); return b; };
      this.x = grow(this.x); this.y = grow(this.y); this.z = grow(this.z);
    }
    for (let i = this.n; i < n; i++) this.#spawn(i, area, w, h, this.random() * FALL);
    this.n = n;
    for (let i = 0; i < n; i++) {
      this.z[i] -= 620 * dt;
      if (this.z[i] < -90) this.#spawn(i, area, w, h, this.z[i] + FALL + 90);   // 負の間は波紋として表示
      const x = this.x[i], y = this.y[i];
      if (x < area.x0 || x >= area.x1) this.x[i] = area.x0 + ((x - area.x0) % w + w) % w;
      if (y < area.y0 || y >= area.y1) this.y[i] = area.y0 + ((y - area.y0) % h + h) % h;
    }
  }
  #spawn(i, a, w, h, z) { this.x[i] = a.x0 + this.random() * w; this.y[i] = a.y0 + this.random() * h; this.z[i] = z; }
}
