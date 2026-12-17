// 5. 静的レイヤーのベイク: 動かない草花を1枚のテクスチャに描いておき、以後はそれを1回貼るだけ。

/** ベイク結果を保持するLRUキャッシュ。VRAMを使い切らないよう上限を設ける */
export class BakeCache {
  constructor(limit, bake, free) {
    this.limit = limit; this.bake = bake; this.free = free;
    this.map = new Map(); this.bakes = 0;
  }
  get(key, source) {
    let t = this.map.get(key);
    if (t) this.map.delete(key);                  // 使ったものを末尾へ移す
    else { t = this.bake(source); this.bakes++; }
    this.map.set(key, t);
    if (this.map.size > this.limit) this.drop(this.map.keys().next().value);
    return t;
  }
  /** 中身が変わった・アンロードされたときに呼ぶ */
  drop(key) {
    const t = this.map.get(key);
    if (t) { this.free(t); this.map.delete(key); }
  }
  clear() { for (const k of [...this.map.keys()]) this.drop(k); }
}
