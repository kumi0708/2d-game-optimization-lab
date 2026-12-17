// 2. テクスチャアトラス: 多数の絵を1枚に詰め、テクスチャ切り替え（=ドローコール）をなくす。

/**
 * 棚詰め（shelf packing）。高い順に並べて左から敷き詰める。
 * @param items {w,h}[] を受け取り、各要素に px,py を書き込む
 * @returns 必要な高さ
 */
export function packShelves(items, width, pad = 8) {
  let x = pad, y = pad, shelf = 0;
  for (const it of [...items].sort((a, b) => b.h - a.h)) {
    if (it.w + pad * 2 > width) throw new Error('スプライトがアトラス幅を超えています');
    if (x + it.w + pad > width) { x = pad; y += shelf + pad; shelf = 0; }
    it.px = x; it.py = y;
    x += it.w + pad;
    shelf = Math.max(shelf, it.h);
  }
  return y + shelf + pad;
}

/** 描画順のテクスチャ列から必要なドローコール数を数える */
export function countBatches(textureIds) {
  let n = 0, prev = null;
  for (const t of textureIds) if (t !== prev) { n++; prev = t; }
  return n;
}
