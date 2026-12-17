// 4. オーバードロー削減: 透明な余白まで塗らないよう、四角形を絵の中身ぴったりに切り詰める。

/** レイヤーを描く四角形。trim=false なら全画面の透明だらけの板になる */
export function layerQuad(content, screen, trim) {
  if (!trim) return { x: 0, y: 0, w: screen.w, h: screen.h };
  const x0 = Math.max(0, content.x), y0 = Math.max(0, content.y);
  const x1 = Math.min(screen.w, content.x + content.w), y1 = Math.min(screen.h, content.y + content.h);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** フラグメントシェーダーが走るピクセル数 */
export const shadedPixels = (quads) => quads.reduce((n, q) => n + q.w * q.h, 0);
