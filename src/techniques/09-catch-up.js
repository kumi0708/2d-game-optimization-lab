// 9. キャッチアップ計算: 見ていない間は更新せず、戻ってきた瞬間に経過時間ぶんを一括で進める。

export const STAGE_TIME = 18;   // 1段階育つ秒数
export const LAST_STAGE = 4;

/** 通常の毎tick更新も一括更新も、必ずこの同じ関数を通す */
export function advanceCrop(c, seconds) {
  if (c.stage >= LAST_STAGE) return;
  c.t += seconds;
  const n = Math.min(Math.floor(c.t / STAGE_TIME + 1e-9), LAST_STAGE - c.stage);
  c.stage += n;
  c.t = c.stage >= LAST_STAGE ? 0 : Math.max(0, c.t - n * STAGE_TIME);
}

/** 1チャンクぶんの畑 */
export class CropField {
  constructor(crops) { this.crops = crops; this.unloadedAt = 0; this.loaded = false; this.lastGap = 0; }
  onUnload(now) { this.unloadedAt = now; this.loaded = false; }
  onLoad(now) {
    this.lastGap = now - this.unloadedAt;
    for (const c of this.crops) advanceCrop(c, this.lastGap);
    this.loaded = true;
    return this.crops.length;
  }
  tick(dt) { for (const c of this.crops) advanceCrop(c, dt); return this.crops.length; }
}
