// 11. 空間グリッド: 「近くに誰がいる？」を総当たりせず、周囲のセルだけ調べる。

const BUCKETS = 4096;
const hash = (cx, cy) => ((cx * 73856093) ^ (cy * 19349663)) & (BUCKETS - 1);

/** 毎tick作り直しても配列を確保しない、連結リスト式のハッシュグリッド */
export class SpatialGrid {
  constructor(cell) {
    this.cell = cell; this.enabled = true; this.checks = 0; this.points = [];
    this.head = new Int32Array(BUCKETS);
    this.next = new Int32Array(1024); this.cx = new Int32Array(1024); this.cy = new Int32Array(1024);
  }
  rebuild(points) {
    this.points = points;
    if (!this.enabled) return;
    const n = points.length;
    if (n > this.next.length) {
      const cap = n * 2;
      this.next = new Int32Array(cap); this.cx = new Int32Array(cap); this.cy = new Int32Array(cap);
    }
    this.head.fill(-1);
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(points[i].x / this.cell), cy = Math.floor(points[i].y / this.cell), h = hash(cx, cy);
      this.cx[i] = cx; this.cy[i] = cy;
      this.next[i] = this.head[h]; this.head[h] = i;
    }
  }
  /** 半径r以内の要素を out に詰めて返す */
  query(x, y, r, out) {
    out.length = 0;
    const p = this.points, rr = r * r;
    if (!this.enabled) {                       // 比較用: 総当たり
      for (let i = 0; i < p.length; i++) {
        const dx = p[i].x - x, dy = p[i].y - y;
        if (dx * dx + dy * dy <= rr) out.push(p[i]);
      }
      this.checks += p.length;
      return out;
    }
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      for (let i = this.head[hash(cx, cy)]; i >= 0; i = this.next[i]) {
        if (this.cx[i] !== cx || this.cy[i] !== cy) continue;   // ハッシュ衝突した別セル
        this.checks++;
        const dx = p[i].x - x, dy = p[i].y - y;
        if (dx * dx + dy * dy <= rr) out.push(p[i]);
      }
    }
    return out;
  }
}
