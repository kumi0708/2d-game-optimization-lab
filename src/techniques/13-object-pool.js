// 13. オブジェクトプール: 弾や火花を捨てずに取っておき、次の発射で使い回す。

export class Pool {
  /** reset(obj, ...args) は全ての状態を初期化すること（前世の値を漏らさない） */
  constructor(make, reset) {
    this.make = make; this.reset = reset; this.enabled = true;
    this.free = []; this.live = [];
    this.created = 0; this.spawned = 0;
  }
  take(...args) {
    let o = this.enabled ? this.free.pop() : undefined;
    if (!o) { o = this.make(); this.created++; }
    this.spawned++;
    this.reset(o, ...args);
    this.live.push(o);
    return o;
  }
  /** live配列のi番目を返却する。末尾と入れ替えるのでO(1) */
  releaseAt(i) {
    const o = this.live[i], last = this.live.pop();
    if (i < this.live.length) this.live[i] = last;
    if (this.enabled) this.free.push(o);
  }
}
