// 7. 更新スロットリング: 近くのNPCは毎tick、遠くのNPCはNtickに1回だけ考える。

export const NEAR = 740;   // この距離（画面の半対角より少し外）までは毎tick
export const EVERY = 10;   // それより遠いと10tickに1回

/** 今のtickで考えるべきか。idを足して遠いNPCの番をばらけさせるのが肝 */
export function shouldThink(id, tick, dx, dy, enabled = true, stagger = true) {
  if (!enabled || dx * dx + dy * dy < NEAR * NEAR) return true;
  return (tick + (stagger ? id : 0)) % EVERY === 0;
}
