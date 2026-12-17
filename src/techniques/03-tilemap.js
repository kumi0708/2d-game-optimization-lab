// 3. タイルマップ: 16x16タイルを1つの静的バッファにまとめ、毎フレームの再送をゼロにする。

export const TILE = 32;          // 1タイルの大きさ（ワールド単位）
export const CHUNK_TILES = 16;   // 1チャンクの1辺のタイル数
export const CHUNK = TILE * CHUNK_TILES;
export const TILE_STRIDE = 24;   // 座標 float2 + 4隅の地形ウェイト u8x4 ×4

/**
 * チャンクのタイルをGPUにそのまま送れる形へ焼き込む。
 * terrain(x, y, out) は [水, 道, 石畳, 畑] を 0..1 で書き込む関数。
 */
export function buildTileBuffer(cx, cy, terrain) {
  const n = CHUNK_TILES + 1, corner = new Uint8Array(n * n * 4), t = [0, 0, 0, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    terrain(cx * CHUNK + i * TILE, cy * CHUNK + j * TILE, t);
    for (let k = 0; k < 4; k++) corner[(j * n + i) * 4 + k] = Math.max(0, Math.min(1, t[k])) * 255;
  }
  const buf = new ArrayBuffer(CHUNK_TILES * CHUNK_TILES * TILE_STRIDE);
  const f = new Float32Array(buf), u = new Uint8Array(buf);
  for (let j = 0, o = 0; j < CHUNK_TILES; j++) for (let i = 0; i < CHUNK_TILES; i++, o += TILE_STRIDE) {
    f[o / 4] = cx * CHUNK + i * TILE;
    f[o / 4 + 1] = cy * CHUNK + j * TILE;
    const a = (j * n + i) * 4, b = a + n * 4;
    u.set(corner.subarray(a, a + 8), o + 8);    // 左上・右上
    u.set(corner.subarray(b, b + 8), o + 16);   // 左下・右下
  }
  return u;
}

/** 比較用: タイルを1枚ずつ独立したスプライトオブジェクトとして持つ */
export function explodeTiles(bytes) {
  const f = new Float32Array(bytes.buffer), out = [];
  for (let o = 0; o < bytes.length; o += TILE_STRIDE) {
    out.push({ x: f[o / 4], y: f[o / 4 + 1], corners: bytes.slice(o + 8, o + 24) });
  }
  return out;
}
