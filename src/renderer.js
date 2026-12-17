// WebGL2レンダラー。流れ: G-buffer（色+法線） → 点光源 → 合成 → 手前レイヤー → ブルーム → 仕上げ
import * as S from './shaders.js';
import { spriteDefs, groundTextures, ART_SCALE } from './art.js';
import { packShelves } from './techniques/02-texture-atlas.js';
import { CHUNK, TILE_STRIDE } from './techniques/03-tilemap.js';
import { layerQuad, shadedPixels } from './techniques/04-overdraw-trim.js';

const FLOATS = 14, STRIDE = FLOATS * 4, BAKE = 768, ATLAS_W = 4096;

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2');
    this.canvas = canvas;
    this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    this.stats = { draws: 0, instances: 0, uploadedTiles: 0, shaded: 0 };
    this.useAtlas = true; this.trim = true; this.debug = 0;
    const P = (v, f) => this.#program(v, f);
    this.p = {
      sprite: P(S.SPRITE_VS, S.SPRITE_FS), tile: P(S.TILE_VS, S.TILE_FS), bake: P(S.BAKE_VS, S.BAKE_FS), normal: P(S.FULL_VS, S.NORMAL_FS),
      light: P(S.LIGHT_VS, S.LIGHT_FS), comp: P(S.FULL_VS, S.COMP_FS), layer: P(S.LAYER_VS, S.LAYER_FS), down: P(S.FULL_VS, S.DOWN_FS), up: P(S.FULL_VS, S.UP_FS), final: P(S.FULL_VS, S.FINAL_FS),
    };
    this.empty = gl.createVertexArray();
    this.#buildAtlas(); this.#buildGround();
    // スプライト用の動的バッファ
    this.cap = 8192; this.#alloc(); this.vbo = gl.createBuffer(); this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
    this.tileVbo = gl.createBuffer(); this.tileVao = this.#tileVao(this.tileVbo); this.tileTmp = new Uint8Array(0);
    this.lightData = new Float32Array(8 * 1024); this.lightN = 0; this.lightVbo = gl.createBuffer(); this.lightVao = gl.createVertexArray();
    gl.bindVertexArray(this.lightVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.lightVbo); gl.bufferData(gl.ARRAY_BUFFER, this.lightData.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
    this.main = {}; this.pip = {};
    this.begin();
  }

  // ---------- 低レベル ----------
  #program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    gl.useProgram(p); let unit = 0;
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name);
      if (a.type === gl.SAMPLER_2D || a.type === gl.SAMPLER_2D_ARRAY) { gl.uniform1i(u[a.name], unit); u['$' + a.name] = unit++; }
    }
    return { p, u };
  }
  #use(pr, tex = {}) {
    const gl = this.gl; gl.useProgram(pr.p);
    for (const k in tex) { gl.activeTexture(gl.TEXTURE0 + pr.u['$' + k]); gl.bindTexture(gl.TEXTURE_2D, tex[k]); }
    return pr.u;
  }
  #texture(w, h, hdr, mips = 1) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, mips, hdr && this.half ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  #fbo(...tex) {
    const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return f;
  }
  #quad() { this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }

  // ---------- 起動時の素材づくり ----------
  #buildAtlas() {
    const gl = this.gl, defs = spriteDefs(), pad = 8;
    const items = defs.map((d) => ({ d, w: Math.ceil(d.w * ART_SCALE), h: Math.ceil(d.h * ART_SCALE) }));
    const H = Math.ceil(packShelves(items, ATLAS_W, pad) / 64) * 64, mk = () => new OffscreenCanvas(ATLAS_W, H);
    const cc = mk(), ec = mk(), c = cc.getContext('2d'), e = ec.getContext('2d');
    for (const it of items) {
      for (const g of [c, e]) { g.save(); g.beginPath(); g.rect(it.px, it.py, it.w, it.h); g.clip(); g.translate(it.px, it.py); g.scale(ART_SCALE, ART_SCALE); }
      it.d.draw(c, e); c.restore(); e.restore();
    }
    this.atlasCanvas = cc; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const up = (src, mips) => { const t = this.#texture(ATLAS_W, H, false, mips); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); return t; };
    const color = up(cc, 4), em = up(ec, 1), normal = this.#texture(ATLAS_W, H, false, 4);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const fn = this.#fbo(normal), fc = this.#fbo(color);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fn); gl.viewport(0, 0, ATLAS_W, H); gl.clearColor(.5, .5, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const u = this.#use(this.p.normal, { uTex: color, uEm: em }); gl.bindVertexArray(this.empty); gl.enable(gl.SCISSOR_TEST);
    for (const it of items) { gl.scissor(it.px, it.py, it.w, it.h); gl.uniform4i(u.uR, it.px, it.py, it.px + it.w, it.py + it.h); this.#quad(); }
    gl.disable(gl.SCISSOR_TEST);
    this.sprites = {};
    items.forEach((it, id) => {
      const { name, w, h, ax, ay } = it.d;
      // 比較用に、同じ絵を1枚ずつバラのテクスチャとしても用意する
      const loose = [fc, fn].map((f) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); const t = this.#texture(it.w, it.h, false, Math.min(4, 1 + Math.floor(Math.log2(Math.min(it.w, it.h)))));
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, it.px, it.py, it.w, it.h); gl.generateMipmap(gl.TEXTURE_2D); return t;
      });
      this.sprites[name] = { name, id, w, h, ax, ay, loose, px: it.px, py: it.py, u0: it.px / ATLAS_W, v0: it.py / H, u1: (it.px + it.w) / ATLAS_W, v1: (it.py + it.h) / H };
    });
    for (const t of [color, normal]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.deleteTexture(em); gl.deleteFramebuffer(fn); gl.deleteFramebuffer(fc);
    this.atlas = [color, normal];
  }
  #buildGround() {
    const gl = this.gl, { size, layers } = groundTextures(), t = this.ground = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, size, size, layers.length);
    layers.forEach((l, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, l));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  // ---------- スプライトバッチ ----------
  #alloc() { const b = new ArrayBuffer(this.cap * STRIDE), f = new Float32Array(b), u = new Uint8Array(b); if (this.f) f.set(this.f); this.f = f; this.u = u; }
  begin() { this.n = 0; this.ranges = []; this.last = null; this.lightN = 0; }
  push(s, x, y, w, h, rot = 0, sway = 0, flip = false, r = 255, g = 255, b = 255, a = 255, shadow = 0, emis = 0, flash = 0, mute = 0) {
    if (this.n === this.cap) { this.cap *= 2; this.#alloc(); }
    if (this.useAtlas ? !this.last : this.last !== s) { this.ranges.push(s, this.n); this.last = s; }   // テクスチャが変わったら区切る
    const o = this.n++ * FLOATS, f = this.f, u = this.u, A = this.useAtlas;
    const u0 = A ? s.u0 : 0, u1 = A ? s.u1 : 1;
    f[o] = x; f[o + 1] = y; f[o + 2] = w; f[o + 3] = h;
    f[o + 4] = flip ? u1 : u0; f[o + 5] = A ? s.v0 : 0; f[o + 6] = flip ? u0 : u1; f[o + 7] = A ? s.v1 : 1;
    f[o + 8] = rot; f[o + 9] = sway; f[o + 10] = s.ax; f[o + 11] = s.ay;
    const c = (o + 12) * 4; u[c] = r; u[c + 1] = g; u[c + 2] = b; u[c + 3] = a; u[c + 4] = shadow; u[c + 5] = emis; u[c + 6] = flash; u[c + 7] = mute;
  }
  light(x, y, r, cr, cg, cb) {
    if (this.lightN >= 1024) return;
    const o = this.lightN++ * 8, d = this.lightData; d[o] = x; d[o + 1] = y; d[o + 2] = r; d[o + 4] = cr; d[o + 5] = cg; d[o + 6] = cb;
  }
  #upload() {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    if (this.vcap !== this.cap) { gl.bufferData(gl.ARRAY_BUFFER, this.cap * STRIDE, gl.DYNAMIC_DRAW); this.vcap = this.cap; }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.f, 0, this.n * FLOATS);
  }
  #drawBatch(cam, time, shadow, count) {
    const gl = this.gl, u = this.#use(this.p.sprite, { uTex: this.atlas[0], uNrm: this.atlas[1] });
    gl.uniform4fv(u.uCam, cam); gl.uniform1f(u.uTime, time); gl.uniform2fv(u.uSh, shadow); gl.uniform1i(u.uDbg, this.debug);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const R = this.ranges;
    for (let i = 0; i < R.length; i += 2) {
      const s = R[i], a = R[i + 1], b = i + 3 < R.length ? R[i + 3] : this.n, o = a * STRIDE;
      if (!this.useAtlas) { gl.activeTexture(gl.TEXTURE0 + u.$uTex); gl.bindTexture(gl.TEXTURE_2D, s.loose[0]); gl.activeTexture(gl.TEXTURE0 + u.$uNrm); gl.bindTexture(gl.TEXTURE_2D, s.loose[1]); }
      if (this.debug === 1) { const h = i * .618 / 2 * 6.283; gl.uniform3f(u.uBatch, .55 + .5 * Math.cos(h), .55 + .5 * Math.cos(h + 2.1), .55 + .5 * Math.cos(h + 4.2)); }
      for (let k = 0; k < 3; k++) gl.vertexAttribPointer(k, 4, gl.FLOAT, false, STRIDE, o + k * 16);
      gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, o + 48); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, STRIDE, o + 52);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b - a); if (count) this.stats.draws++;
    }
  }

  // ---------- タイル ----------
  #tileVao(vbo) {
    const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, i ? 4 : 2, i ? gl.UNSIGNED_BYTE : gl.FLOAT, !!i, TILE_STRIDE, i ? 4 + i * 4 : 0); gl.vertexAttribDivisor(i, 1); }
    return v;
  }
  /** タイルマップ: チャンクごとに1度だけ送る静的バッファ */
  createTileChunk(bytes) {
    const gl = this.gl, vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
    return { vbo, vao: this.#tileVao(vbo), n: bytes.length / TILE_STRIDE };
  }
  freeTileChunk(t) { this.gl.deleteBuffer(t.vbo); this.gl.deleteVertexArray(t.vao); }

  // ---------- 草花のベイク ----------
  bakeChunk(ch) {
    const gl = this.gl, saved = [this.n, this.ranges, this.last, this.lightN], dbg = this.debug, c = this.#texture(BAKE, BAKE, false, 3), n = this.#texture(BAKE, BAKE, false, 3), f = this.#fbo(c, n);
    if (saved[0]) throw new Error('ベイクはバッチ開始前に行うこと');
    this.begin(); this.debug = 0;
    for (const d of ch.deco) this.push(d.s, d.x, d.y, d.s.w * d.sc, d.s.h * d.sc, 0, 0, d.flip);
    this.#upload(); gl.viewport(0, 0, BAKE, BAKE); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.#drawBatch([(ch.cx + .5) * CHUNK, (ch.cy + .5) * CHUNK, 2 / CHUNK, 2 / CHUNK], 0, [0, 0], false);
    for (const t of [c, n]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.deleteFramebuffer(f); this.begin(); this.debug = dbg; return { c, n };
  }
  freeBake(t) { this.gl.deleteTexture(t.c); this.gl.deleteTexture(t.n); }

  // ---------- 描画ターゲット ----------
  #targets(T, w, h) {
    if (T.w === w && T.h === h) return T;
    const gl = this.gl; if (T.all) { T.all.forEach((t) => gl.deleteTexture(t)); T.fbos.forEach((f) => gl.deleteFramebuffer(f)); }
    T.w = w; T.h = h; T.a = this.#texture(w, h); T.n = this.#texture(w, h); T.l = this.#texture(w, h, true); T.c = this.#texture(w, h, true);
    T.fg = this.#fbo(T.a, T.n); T.fl = this.#fbo(T.l); T.fc = this.#fbo(T.c); T.b = [];
    for (let i = 1; i <= 6; i++) { const bw = Math.max(2, w >> i), bh = Math.max(2, h >> i), t = this.#texture(bw, bh, true); T.b.push({ w: bw, h: bh, t, f: this.#fbo(t) }); }
    T.all = [T.a, T.n, T.l, T.c, ...T.b.map((b) => b.t)]; T.fbos = [T.fg, T.fl, T.fc, ...T.b.map((b) => b.f)]; return T;
  }
  /** 1フレームの描画。pipがあれば同じバッチを別カメラでもう一度描く */
  frame(d) {
    const gl = this.gl; this.stats = { draws: 0, instances: this.n, uploadedTiles: 0, shaded: 0 };
    this.#upload();
    if (d.tiles) {       // 比較用: タイルを1枚ずつ詰め直して毎フレーム送る
      const need = d.tiles.length * TILE_STRIDE; if (this.tileTmp.length < need) { this.tileTmp = new Uint8Array(need); this.tileF = new Float32Array(this.tileTmp.buffer); }
      let o = 0; for (const t of d.tiles) { this.tileF[o >> 2] = t.x; this.tileF[(o >> 2) + 1] = t.y; this.tileTmp.set(t.corners, o + 8); o += TILE_STRIDE; }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tileVbo); gl.bufferData(gl.ARRAY_BUFFER, this.tileTmp.subarray(0, need), gl.STREAM_DRAW); this.stats.uploadedTiles = d.tiles.length;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lightVbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lightData, 0, this.lightN * 8);
    const W = this.canvas.width, H = this.canvas.height;
    this.#scene(this.#targets(this.main, W, H), d, d.cam, [0, 0, W, H], true, !d.pip);
    if (d.pip) { const r = d.pip.rect; this.#scene(this.#targets(this.pip, r[2], r[3]), d, d.pip.cam, r, false, true); }
  }
  #scene(T, d, cam, out, count, layers) {
    const gl = this.gl, st = this.stats, dbg = this.debug, { w, h } = T, c4 = [cam.x, cam.y, 2 * cam.s / w, 2 * cam.s / h];
    const draw = (n) => { gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); if (count) st.draws++; };
    // 1. G-buffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fg); gl.viewport(0, 0, w, h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, dbg === 2 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.clearBufferfv(gl.COLOR, 0, dbg === 2 ? [0, 0, 0, 1] : [.05, .075, .14, 1]); gl.clearBufferfv(gl.COLOR, 1, [.5, .5, .12, 1]);
    let u = this.#use(this.p.tile); gl.activeTexture(gl.TEXTURE0 + u.$uG); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.ground); gl.uniform4fv(u.uCam, c4); gl.uniform1f(u.uTime, d.time); gl.uniform1i(u.uDbg, dbg);
    if (d.tiles) { gl.bindVertexArray(this.tileVao); draw(d.tiles.length); } else for (const t of d.chunks) { gl.bindVertexArray(t.vao); draw(t.n); }
    if (d.bakes.length) { u = this.#use(this.p.bake); gl.uniform4fv(u.uCam, c4); gl.uniform1i(u.uDbg, dbg); gl.bindVertexArray(this.empty); for (const b of d.bakes) { this.#use(this.p.bake, { uTex: b.t.c, uNrm: b.t.n }); gl.uniform3f(u.uRect, b.x, b.y, CHUNK); this.#quad(); if (count) st.draws++; } }
    this.#drawBatch(c4, d.time, d.shadow, count);
    if (layers && dbg === 2) this.#layers(d, w, h);
    // 2. 点光源を加算
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fl); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]); gl.blendFunc(gl.ONE, gl.ONE);
    u = this.#use(this.p.light, { uN: T.n }); gl.uniform4fv(u.uCam, c4); gl.bindVertexArray(this.lightVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.lightN);
    // 3. 合成
    gl.bindVertexArray(this.empty); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, T.fc);
    u = this.#use(this.p.comp, { uA: T.a, uN: T.n, uL: T.l }); gl.uniform3fv(u.uAmb, d.amb); gl.uniform3fv(u.uSun, d.sun); gl.uniform3fv(u.uFog, d.fog); gl.uniform1f(u.uFogAmt, d.fogAmt);
    gl.uniform4f(u.uView, cam.x, cam.y, w / cam.s, h / cam.s); gl.uniform1f(u.uTime, d.time); gl.uniform1i(u.uDbg, dbg); this.#quad();
    if (layers && dbg !== 2) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.#layers(d, w, h); gl.disable(gl.BLEND); }
    // 4. ブルーム
    let src = T.c, sw = w, sh = h; T.b.forEach((b, i) => { u = this.#use(this.p.down, { uTex: src }); gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); gl.uniform2f(u.uPx, .5 / sw, .5 / sh); gl.uniform1f(u.uFirst, i ? 0 : 1); this.#quad(); src = b.t; sw = b.w; sh = b.h; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = T.b.length - 1; i > 0; i--) { const a = T.b[i], b = T.b[i - 1]; u = this.#use(this.p.up, { uTex: a.t }); gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); gl.uniform2f(u.uPx, 1 / a.w, 1 / a.h); this.#quad(); }
    // 5. 仕上げ（トーンマップ・周辺減光・色調）
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(...out); gl.enable(gl.SCISSOR_TEST); gl.scissor(...out);
    u = this.#use(this.p.final, { uTex: T.c, uB: T.b[0].t }); gl.uniform1f(u.uTime, d.time); gl.uniform1f(u.uHurt, d.hurt); gl.uniform1i(u.uDbg, dbg); this.#quad(); gl.disable(gl.SCISSOR_TEST);
  }
  #layers(d, w, h) {
    const gl = this.gl, k = h / d.viewH, scr = { w, h }, quads = []; gl.bindVertexArray(this.empty);
    const u = this.#use(this.p.layer, { uTex: this.atlas[0] }); gl.uniform1i(u.uDbg, this.debug);
    for (const L of d.layers) {
      const s = L.s, box = { x: L.x * k, y: L.y * k, w: s.w * L.sc * k, h: s.h * L.sc * k }, q = layerQuad(box, scr, this.trim);
      quads.push(q); if (!q.w || !q.h) continue;
      gl.viewport(Math.round(q.x), Math.round(h - q.y - q.h), Math.round(q.w), Math.round(q.h));
      gl.uniform4f(u.uBox, box.x, h - box.y - box.h, box.w, box.h); gl.uniform4f(u.uUv, L.fx ? s.u1 : s.u0, L.fy ? s.v1 : s.v0, L.fx ? s.u0 : s.u1, L.fy ? s.v0 : s.v1); gl.uniform4f(u.uTint, ...(L.tint || [1, 1, 1]), L.a); this.#quad();
    }
    gl.viewport(0, 0, w, h); this.stats.shaded = shadedPixels(quads) | 0;
  }
}
