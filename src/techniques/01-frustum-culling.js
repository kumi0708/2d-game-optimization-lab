// 1. 視錐台カリング: カメラの矩形に触れないスプライトは描画リストに積まない。

/** スプライトの外接矩形（影・揺れの余白込み）がビューに触れるか */
export function touchesView(view, e) {
  const s = e.s, hw = s.w * 0.5 * e.sc + 12, h = s.h * e.sc;
  return e.x + hw + h * 0.5 > view.x0 && e.x - hw < view.x1 &&
         e.y + h * 0.4 > view.y0 && e.y - h - 12 < view.y1;
}

/** list のうち描くべきものを out に追加する */
export function collectVisible(list, view, out, enabled) {
  for (let i = 0; i < list.length; i++) {
    if (!enabled || touchesView(view, list[i])) out.push(list[i]);
  }
}

/** 矩形同士の交差判定（チャンク単位の粗いカリング用） */
export const rectsTouch = (v, x, y, w, h) =>
  x < v.x1 && x + w > v.x0 && y < v.y1 && y + h > v.y0;
