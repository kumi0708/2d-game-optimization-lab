// 10. ダーティフラグ: 入力が変わったときだけ再計算し、それ以外は前回の結果を使い回す。

export class Cached {
  constructor(compute) { this.compute = compute; this.dirty = true; this.value = undefined; this.recomputes = 0; }
  invalidate() { this.dirty = true; }
  get(enabled = true) {
    if (this.dirty || !enabled) {
      this.value = this.compute();
      this.dirty = false;
      this.recomputes++;
    }
    return this.value;
  }
}
