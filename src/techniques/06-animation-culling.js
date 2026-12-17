// 6. アニメーションカリング: 画面外のキャラはコマ送りもスクリプトも止める。

/** @returns このフレームでアニメーションを更新した数 */
export function stepAnimations(list, view, dt, enabled, margin = 60) {
  let n = 0;
  for (const e of list) {
    if (enabled && (e.x < view.x0 - margin || e.x > view.x1 + margin ||
                    e.y < view.y0 - margin || e.y > view.y1 + margin + 40)) continue;
    e.animate(dt);
    n++;
  }
  return n;
}
