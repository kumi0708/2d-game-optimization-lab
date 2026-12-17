// 12. チャンクストリーミング: カメラ周辺のチャンクだけを読み込み、離れたら捨てる。

export class ChunkStreamer {
  constructor({ size, count, margin, load, unload }) {
    Object.assign(this, { size, count, margin, load, unload });
    this.loaded = new Map();
    this.worstMs = 0;
  }
  /** 読み込むべき範囲（チャンク座標、両端を含む） */
  range(view, enabled) {
    const last = this.count - 1;
    if (!enabled) return [0, 0, last, last];
    const c = (v) => Math.max(0, Math.min(last, Math.floor(v / this.size))), m = this.margin;
    return [c(view.x0 - m), c(view.y0 - m), c(view.x1 + m), c(view.y1 + m)];
  }
  update(view, enabled = true) {
    const t0 = performance.now();
    const [x0, y0, x1, y1] = this.range(view, enabled);
    let changed = 0;
    for (const [k, ch] of this.loaded) {
      if (ch.cx < x0 || ch.cx > x1 || ch.cy < y0 || ch.cy > y1) {
        this.unload(ch); this.loaded.delete(k); changed++;
      }
    }
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const k = cy * this.count + cx;
      if (!this.loaded.has(k)) { this.loaded.set(k, this.load(cx, cy, k)); changed++; }
    }
    if (changed) this.worstMs = Math.max(this.worstMs, performance.now() - t0);
    return changed;
  }
}
