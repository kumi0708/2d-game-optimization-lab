// ゲームの中身。各手法は cfg のスイッチで個別にON/OFFできる。
import { rng, clamp, lerp } from './util.js';
import { terrain, scatter, placedIn, allCrops, VILLAGES, PILES, WORLD, CHUNKS } from './terrain.js';
import { collectVisible, rectsTouch } from './techniques/01-frustum-culling.js';
import { CHUNK, buildTileBuffer, explodeTiles } from './techniques/03-tilemap.js';
import { BakeCache } from './techniques/05-static-bake.js';
import { stepAnimations } from './techniques/06-animation-culling.js';
import { shouldThink } from './techniques/07-update-throttling.js';
import { BodyWorld } from './techniques/08-sleeping-bodies.js';
import { CropField, LAST_STAGE } from './techniques/09-catch-up.js';
import { Cached } from './techniques/10-dirty-flag.js';
import { SpatialGrid } from './techniques/11-spatial-grid.js';
import { ChunkStreamer } from './techniques/12-chunk-streaming.js';
import { Pool } from './techniques/13-object-pool.js';
import { Rain, weatherArea, FALL } from './techniques/14-camera-weather.js';

export const TECHS = ['culling', 'atlas', 'tilemap', 'overdraw', 'bake', 'anim', 'throttle', 'sleep', 'catchup', 'dirty', 'grid', 'stream', 'pool', 'weather'];
export const VIEW_H = 640, NPCS = 2000, HOLD = 3;
const DIRS = ['f', 'b', 's'], tmp = [0, 0, 0, 0], found = [];
const V1 = [[180, 140, 255], [90, 235, 220], [255, 110, 130]];

/** 歩く者の共通部分（村人・羊・主人公） */
class Walker {
  constructor(g, id, name, x, y, home, speed) { Object.assign(this, { g, id, name, x, y, home, speed, sc: 1, vx: 0, vy: 0, wait: 0, tx: x, ty: y, dir: 0, flip: false, ph: id % 4, last: 0, thought: -99, sway: 0 }); this.setFrame(); }
  setFrame() { const f = this.ph & 3; this.s = this.g.r.sprites[this.name === 'sheep' ? 'sheep' + f : `${this.name}_${DIRS[this.dir]}${f}`]; }
  face() {
    const ax = Math.abs(this.vx), ay = Math.abs(this.vy);
    if (ax + ay < 2) return;
    this.dir = this.name === 'sheep' || ax > ay * .8 ? 2 : this.vy > 0 ? 0 : 1;
    this.flip = this.dir === 2 && this.vx < 0;
  }
  animate(dt) { const v = Math.hypot(this.vx, this.vy); if (v > 3) this.ph += dt * (4 + v * .035); else this.ph = 0; this.setFrame(); }
  /** 行き先選び・敵からの逃走・移動。遠いNPCは経過時間ぶんをまとめて進む */
  think(dt, time) {
    this.wait -= dt;
    const foes = this.g.enemyGrid.query(this.x, this.y, 110, found);
    if (foes.length) { const e = foes[0], d = Math.hypot(this.x - e.x, this.y - e.y) || 1; this.vx = (this.x - e.x) / d * 95; this.vy = (this.y - e.y) / d * 95; this.wait = .5; this.tx = this.x + this.vx; this.ty = this.y + this.vy; }
    else {
      const dx = this.tx - this.x, dy = this.ty - this.y, d = Math.hypot(dx, dy);
      if (d < 8 || this.wait < -12) {
        if (this.vx || this.vy) { this.wait = 1 + this.g.rand() * 4; this.vx = this.vy = 0; this.tx = this.x; this.ty = this.y; }
        else if (this.wait <= 0) {
          const a = this.g.rand() * 6.283, q = Math.sqrt(this.g.rand()) * this.home.r, x = this.home.x + Math.cos(a) * q, y = this.home.y + Math.sin(a) * q;
          if (terrain(x, y, tmp)[0] < .4 && tmp[3] < .5) { this.tx = x; this.ty = y; this.vx = 1; } else this.wait = .2;
        }
      } else if (this.wait <= 0 || d > 8) { this.vx = dx / d * this.speed; this.vy = dy / d * this.speed; }
    }
    this.x += this.vx * dt; this.y += this.vy * dt; this.g.collide(this, 9); this.face();
  }
}

export class Game {
  constructor(renderer) {
    this.r = renderer; this.rand = rng(4242);
    this.cfg = Object.fromEntries(TECHS.map((t) => [t, true])); this.cfg.stagger = true;
    this.enemyTarget = 110; this.rainAmount = 1; this.tod = -1;     // tod<0 は自動
    this.input = { x: 0, y: 0, aimX: 1, aimY: 0, fire: false, dash: false, auto: false };
    this.tick = 0; this.time = 0; this.alpha = 0; this.ms = { update: 0, render: 0 }; this.m = {}; this.hist = [];
    this.editor = false; this.editT = 0; this.lens = null; this.css = { w: 1280, h: 720 }; this.shake = 0; this.hurt = 0; this.events = [];
    // 畑
    this.fields = new Map(allCrops().map(([k, list]) => [k, new CropField(list.map((c, i) => ({ x: c.x, y: c.y, sc: 1, sway: 1.5, stage: (i * 7 + k) % 5, t: (i * 5) % 17 })))]));
    // 物理
    this.world = new BodyWorld(); const PR = rng(9);
    for (const p of PILES) for (let i = 0; i < 15; i++) { const a = PR() * 6.28, q = Math.sqrt(PR()) * 62; this.world.add({ x: p.x + Math.cos(a) * q, y: p.y + Math.sin(a) * q * .8, r: 13, rot: 0, sc: 1, s: renderer.sprites[['pumpkin0', 'pumpkin1', 'barrel'][PR() * 3 | 0]] }); }
    // 住民
    this.npcs = [];
    for (let i = 0; i < NPCS; i++) {
      const wild = i % 5 > 1, v = VILLAGES[i % 6], home = wild ? { x: 500 + this.rand() * (WORLD - 1000), y: 500 + this.rand() * (WORLD - 1000), r: 260 } : { x: v.x, y: v.y + 60, r: 900 };
      const a = this.rand() * 6.283, q = Math.sqrt(this.rand()) * home.r;
      this.npcs.push(new Walker(this, i, wild ? 'sheep' : 'man' + (i >> 1) % 4, home.x + Math.cos(a) * q, home.y + Math.sin(a) * q, home, wild ? 20 : 36));
    }
    this.enemies = []; this.enemyGrid = new SpatialGrid(40);
    this.bullets = new Pool(() => ({}), (b, x, y, vx, vy, hue) => { b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.life = 1.25; b.hue = hue; });
    this.parts = new Pool(() => ({}), (p, name, x, y, vx, vy, life, sc, col, grow, emis) => { p.s = this.r.sprites[name]; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.sc = sc; p.col = col; p.grow = grow; p.emis = emis; });
    this.gems = []; this.rain = new Rain();
    this.flies = Array.from({ length: 46 }, (_, i) => ({ x: Math.random() * 2000, y: Math.random() * 1200, p: i * 1.7 }));
    this.petals = Array.from({ length: 34 }, (_, i) => ({ x: Math.random() * 2000, y: Math.random() * 1200, p: i * 2.3 }));
    this.bakes = new BakeCache(24, (c) => renderer.bakeChunk(c), (t) => renderer.freeBake(t));
    this.streamer = new ChunkStreamer({ size: CHUNK, count: CHUNKS, margin: 256, load: (x, y, k) => this.loadChunk(x, y, k), unload: (c) => this.unloadChunk(c) });
    this.catchups = 0;
    this.hud = new Cached(() => this.computeHud());
    this.reset();
  }

  reset() {
    this.bag = { gem: 0, berry: 0, kill: 0 }; this.hp = 100; this.lit = [0, 0, 0, 0, 0]; this.charge = 0; this.won = false; this.cool = 0; this.dashT = 0; this.dashCool = 0;
    this.player = new Walker(this, 0, 'hero', VILLAGES[0].x, VILLAGES[0].y + 150, { x: 0, y: 0, r: 0 }, 225);
    this.enemies.length = 0; this.gems.length = 0; this.cam = { x: this.player.x, y: this.player.y, s: 1 }; this.autoGoal = 1;
    for (const c of this.streamer.loaded.values()) for (const p of c.props) if (p.beacon !== undefined) p.s = this.r.sprites.beacon0;
    this.hud.invalidate();
  }
  /** HUDに出す合計値。ダーティフラグの対象 */
  computeHud() { return { ...this.bag, hp: Math.ceil(this.hp), total: this.bag.gem * 10 + this.bag.berry * 25 + this.bag.kill * 5 + this.lit.filter(Boolean).length * 1000, lit: [...this.lit], level: this.level }; }
  get level() { return 1 + Math.min(4, this.bag.gem / 25 | 0); }

  // ---------- チャンク ----------
  loadChunk(cx, cy, key) {
    const S = this.r.sprites, { props, deco } = scatter(cx, cy), all = [...placedIn(key).props, ...props], lights = [];
    const ch = { cx, cy, key, deco, bytes: buildTileBuffer(cx, cy, terrain), tiles: null, gpu: null, lights };
    for (const d of deco) d.s = S[d.name];
    ch.props = all.map((p) => {
      const lit = p.beacon !== undefined && this.lit[p.beacon];
      const o = { sc: 1, sway: 0, ...p, s: S[lit ? 'beacon1' : p.name] }, n = p.name;
      if (n === 'lamp') lights.push({ x: p.x, y: p.y - 50, r: 230, c: [1.3, .72, .28], f: 1 });
      else if (n.startsWith('house')) for (const s of [-60, 60]) lights.push({ x: p.x + s, y: p.y - 22, r: 170, c: [1.35, .68, .25], f: .6 });
      else if (n === 'shroom0') lights.push({ x: p.x, y: p.y - 14, r: 120, c: [.12, .75, .85], f: .3 });
      else if (n === 'shroom1') lights.push({ x: p.x, y: p.y - 14, r: 120, c: [.8, .22, .85], f: .3 });
      else if (n === 'worldtree') lights.push({ x: p.x, y: p.y - 150, r: 520, c: [.75, .36, .55], f: .2 }, { x: p.x, y: p.y + 25, r: 330, c: [.4, .22, .25], f: .2 });
      else if (n === 'beacon0') lights.push({ x: p.x, y: p.y - 110, r: 620, c: [1.35, .85, .34], f: .25, beacon: p.beacon });
      return o;
    });
    const f = this.fields.get(key);
    if (f) { ch.field = f; if (this.cfg.catchup) this.catchups += f.onLoad(this.time); else f.loaded = true; }
    return ch;
  }
  unloadChunk(c) { if (c.gpu) this.r.freeTileChunk(c.gpu); this.bakes.drop(c.key); if (c.field) c.field.onUnload(this.time); }
  /** スイッチ切り替え。途中で切り替えても結果が変わらないよう状態を引き継ぐ */
  set(name, on) {
    if (this.cfg[name] === on) return;
    if (name === 'catchup') for (const f of this.fields.values()) if (!f.loaded) { if (on) f.unloadedAt = this.time; else { f.onLoad(this.time); f.loaded = false; } }
    this.cfg[name] = on;
    if (name === 'bake' && !on) this.bakes.clear();
    if (name === 'pool') { this.bullets.enabled = this.parts.enabled = on; this.bullets.free.length = this.parts.free.length = 0; }
    if (name === 'weather') this.rain.n = 0;
    if (name === 'sleep' && !on) for (const b of this.world.bodies) this.world.wake(b);
    // この3つを同時に切ると1フレーム約19万ドローコールになりブラウザごと固まるので、ストリーミングだけは残す
    if (!this.cfg.stream && !this.cfg.atlas && !this.cfg.culling) { this.set('stream', true); this.events.push('guard'); }
  }
  setAll(on) { for (const t of TECHS) this.set(t, on); }

  /** 木・建物・水との当たり判定 */
  collide(e, r) {
    const ch = this.streamer.loaded.get(Math.floor(e.y / CHUNK) * CHUNKS + Math.floor(e.x / CHUNK));
    if (!ch) return;
    const near = this.streamer.loaded.get(Math.floor((e.y + 60) / CHUNK) * CHUNKS + Math.floor(e.x / CHUNK));
    for (const c of near && near !== ch ? [ch, near] : [ch]) for (const p of c.props) {
      if (!p.r) continue;
      const rx = (p.box ? 84 : p.r) + r, ry = (p.box ? 36 : p.r * .6) + r * .6, dx = (e.x - p.x) / rx, dy = (e.y - p.y + (p.box ? 28 : 4)) / ry, d = Math.hypot(dx, dy);
      if (d < 1 && d > 0) { e.x += dx / d * (1 - d) * rx; e.y += dy / d * (1 - d) * ry; }
    }
  }

  // ---------- 更新 ----------
  burst(x, y, col, n, speed, sc = .5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (.3 + Math.random()); this.parts.take('orb', x, y, Math.cos(a) * v, Math.sin(a) * v * .8, .35 + Math.random() * .5, sc * (.4 + Math.random() * .6), col, -.8, 255); } }
  shoot(x, y, a, hue) { this.bullets.take(x, y, Math.cos(a) * 520, Math.sin(a) * 520, hue); }
  nearestEnemy(r) { let best = null, bd = r * r; for (const e of this.enemies) { const d = (e.x - this.player.x) ** 2 + (e.y - this.player.y) ** 2; if (d < bd) { bd = d; best = e; } } return best; }

  step(dt) {
    const t0 = performance.now(), { cfg, input: I, player: P } = this; this.tick++; this.time += dt;
    this.#player(dt, I, P);
    // カメラ。streamingやカリングは必ず「プレイヤーが見る矩形」を基準にする
    const s = Math.min(Math.max(this.css.h / VIEW_H, this.css.w / 1280), this.css.w / 520); this.cam.s = s;
    this.cam.x = lerp(this.cam.x, P.x + I.aimX * 46, 1 - Math.exp(-6 * dt)); this.cam.y = lerp(this.cam.y, P.y - 24 + I.aimY * 34, 1 - Math.exp(-6 * dt));
    const hw = this.css.w / s / 2, hh = this.css.h / s / 2; this.cam.x = clamp(this.cam.x, hw, WORLD - hw); this.cam.y = clamp(this.cam.y, hh, WORLD - hh);
    const V = this.view = { x0: this.cam.x - hw, y0: this.cam.y - hh, x1: this.cam.x + hw, y1: this.cam.y + hh };
    this.streamer.update(V, cfg.stream);
    // 畑: ONなら読み込み中のチャンクだけ、OFFなら世界中の作物を毎tick進める
    let cropTicks = 0; for (const f of this.fields.values()) if (f.loaded || !cfg.catchup) cropTicks += f.tick(dt);
    this.#populate(); this.enemyGrid.enabled = cfg.grid; this.enemyGrid.checks = 0; this.enemyGrid.rebuild(this.enemies);
    // NPCの思考
    let thinks = 0;
    for (const n of this.npcs) if (shouldThink(n.id, this.tick, n.x - P.x, n.y - P.y, cfg.throttle, cfg.stagger)) { n.think(Math.min(.5, (this.tick - n.last) * dt), this.time); n.last = this.tick; n.thought = this.tick; thinks++; }
    this.hist.push(thinks); if (this.hist.length > 90) this.hist.shift();
    this.#enemies(dt, P); this.#bullets(dt);
    this.world.allowSleep = cfg.sleep; this.world.step(dt);
    for (let i = this.parts.live.length - 1; i >= 0; i--) { const p = this.parts.live[i]; p.life -= dt; if (p.life <= 0) { this.parts.releaseAt(i); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .96; p.vy *= .96; p.sc = Math.max(.02, p.sc + p.grow * dt * p.sc); }
    for (let i = this.gems.length - 1; i >= 0; i--) { const g = this.gems[i], dx = P.x - g.x, dy = P.y - 16 - g.y, d = Math.hypot(dx, dy); if (d < 130) { g.x += dx / d * 330 * dt; g.y += dy / d * 330 * dt; } if (d < 18) { this.gems[i] = this.gems[this.gems.length - 1]; this.gems.pop(); this.bag.gem++; this.hud.invalidate(); } }
    const anims = stepAnimations(this.npcs, V, dt, cfg.anim) + stepAnimations(this.enemies, V, dt, cfg.anim); P.animate(dt);
    this.area = weatherArea(V, WORLD, cfg.weather); this.rain.update(dt, this.area, this.rainAmount);
    this.#drift(dt, V); this.#beacons(dt, P);
    this.shake *= Math.exp(-9 * dt); this.hurt *= Math.exp(-3.5 * dt);
    Object.assign(this.m, { thinks, anims, animTotal: this.npcs.length + this.enemies.length, cropTicks, checks: this.enemyGrid.checks, awake: this.world.stepped, bodies: this.world.bodies.length, drops: this.rain.n, chunks: this.streamer.loaded.size });
    this.ms.update = performance.now() - t0;
  }
  #player(dt, I, P) {
    let { x, y } = I;
    if (I.auto && !I.moving && !this.benching) {           // オートツアー: 灯台を順に巡る
      const b = VILLAGES[this.autoGoal], dx = b.x - P.x, dy = b.y + 75 - P.y, d = Math.hypot(dx, dy);
      if (d > 30) {
        x = dx / d; y = dy / d;
        // 進めていなければ障害物を横へ回り込む
        if (Math.hypot(P.x - (this.ax ?? 0), P.y - (this.ay ?? 0)) < 1.5) this.stuck = .55; this.ax = P.x; this.ay = P.y;
        if ((this.stuck = (this.stuck || 0) - dt) > 0) [x, y] = [x * .25 - y, y * .25 + x];
      } else if (this.lit[this.autoGoal - 1] || this.won) this.autoGoal = this.autoGoal % 5 + 1;
    }
    if (I.auto || I.touch) { const e = this.nearestEnemy(430); I.fire = !!e; if (e) { const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy) || 1; I.aimX = dx / d; I.aimY = dy / d; } else if (x || y) { I.aimX = lerp(I.aimX, x, .1); I.aimY = lerp(I.aimY, y, .1); } }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    this.dashCool -= dt; if (I.dash && this.dashCool <= 0 && l) { this.dashT = .17; this.dashCool = .8; } I.dash = false; this.dashT -= dt;
    const v = this.dashT > 0 ? 780 : P.speed; P.vx = x * v; P.vy = y * v;
    const ox = P.x, oy = P.y; P.x += P.vx * dt; if (terrain(P.x, P.y, tmp)[0] > .52 && !I.auto) P.x = ox; P.y += P.vy * dt; if (terrain(P.x, P.y, tmp)[0] > .52 && !I.auto) P.y = oy;
    this.collide(P, 11); P.x = clamp(P.x, 80, WORLD - 80); P.y = clamp(P.y, 80, WORLD - 80); P.face();
    if (this.dashT > 0) this.parts.take('glow', P.x, P.y - 22, 0, 0, .35, .7, [90, 160, 255], -1, 160);
    this.world.near(P.x, P.y, 14, (b, dx, dy) => { const d = Math.hypot(dx, dy) || 1, k = (b.r + 14 - d); b.x += dx / d * k; b.y += dy / d * k; this.world.push(b, dx / d * (18 + v * .12), dy / d * (18 + v * .12)); });
    this.cool -= dt;
    if (I.fire && this.cool <= 0) {
      this.cool = .105; const a = Math.atan2(I.aimY, I.aimX), n = this.level;
      for (let i = 0; i < n; i++) this.shoot(P.x + I.aimX * 18, P.y - 24 + I.aimY * 14, a + (i - (n - 1) / 2) * .13, 0);
    }
    const f = this.streamer.loaded.get(Math.floor(P.y / CHUNK) * CHUNKS + Math.floor(P.x / CHUNK))?.field;
    if (f) for (const c of f.crops) if (c.stage === LAST_STAGE && Math.abs(c.x - P.x) < 26 && Math.abs(c.y - P.y) < 22) { c.stage = 0; c.t = 0; this.bag.berry++; this.hp = Math.min(100, this.hp + 6); this.hud.invalidate(); this.burst(c.x, c.y - 16, [110, 220, 255], 14, 110); }
  }
  /** 敵の数を目標に合わせる。グリッドを作り直す前に呼ぶこと */
  #populate() {
    const E = this.enemies, g = this;
    while (E.length < this.enemyTarget) E.push({ g, sc: 1, sway: 0, animate(dt) { this.ph += dt * 7; this.s = this.g.r.sprites[`shade${this.kind}_${this.ph & 3}`]; }, x: 1e9, y: 0, hp: 0 });
    if (E.length > this.enemyTarget) E.length = this.enemyTarget;
  }
  #enemies(dt, P) {
    const E = this.enemies;
    for (const e of E) {
      let dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
      if (d > 1250 || e.hp <= 0) {        // 画面外の輪から湧く
        const a = Math.random() * 6.283, q = 780 + Math.random() * 330; e.x = P.x + Math.cos(a) * q; e.y = P.y + Math.sin(a) * q;
        e.kind = Math.random() * 3 | 0; e.hp = e.max = 2 + e.kind; e.sc = .85 + e.kind * .13; e.speed = 88 - e.kind * 14 + Math.random() * 18; e.ph = Math.random() * 4; e.vx = e.vy = 0; e.flash = 0; e.cool = 0; e.animate(0);
        continue;
      }
      let ax = dx / d * e.speed, ay = dy / d * e.speed;
      const list = this.enemyGrid.query(e.x, e.y, 32, found);
      for (const o of list) if (o !== e) { const ox = e.x - o.x, oy = e.y - o.y, q = Math.hypot(ox, oy) || 1; const k = (32 - q) * 5; ax += ox / q * k; ay += oy / q * k; }
      e.vx = lerp(e.vx, ax, .12); e.vy = lerp(e.vy, ay, .12); e.x += e.vx * dt; e.y += e.vy * dt; e.flip = e.vx < 0; e.flash *= .82; e.cool -= dt;
      if (d < 28 && e.cool <= 0 && this.dashT <= 0) { e.cool = .9; if (!this.input.auto) this.hp -= 5; this.hurt = 1; this.shake = 6; this.hud.invalidate(); if (this.hp <= 0) this.#die(P); }
    }
  }
  #die(P) { this.hp = 100; this.bag.gem = this.bag.gem / 2 | 0; this.burst(P.x, P.y - 20, [120, 190, 255], 60, 300, .9); P.x = VILLAGES[0].x; P.y = VILLAGES[0].y + 150; this.cam.x = P.x; this.cam.y = P.y; for (const e of this.enemies) e.hp = 0; this.events.push('down'); this.hud.invalidate(); }
  kill(e) { const c = V1[e.kind]; this.burst(e.x, e.y - 16, c, 12, 170, .65); this.parts.take('smoke', e.x, e.y - 12, 0, -20, .6, .6, [90, 70, 130], 1.4, 0); if (this.gems.length < 300) this.gems.push({ x: e.x, y: e.y, p: Math.random() * 6 }); this.bag.kill++; this.hud.invalidate(); e.hp = 0; }
  #bullets(dt) {
    const L = this.bullets.live;
    for (let i = L.length - 1; i >= 0; i--) {
      const b = L[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; let dead = b.life <= 0;
      if (!dead) { for (const e of this.enemyGrid.query(b.x, b.y + 14, 24, found)) if (e.hp > 0) { e.hp--; e.flash = 1; e.vx += b.vx * .35; e.vy += b.vy * .35; dead = true; if (e.hp <= 0) this.kill(e); else this.burst(b.x, b.y, [255, 220, 150], 4, 90, .4); break; } }
      if (!dead) this.world.near(b.x, b.y + 12, 4, (o) => { this.world.push(o, b.vx * .5, b.vy * .5); dead = true; });
      if (!dead && (this.tick + i) % 3 === 0) this.parts.take('orb', b.x, b.y, b.vx * .05, b.vy * .05, .28, .42, b.hue ? [255, 200, 90] : [110, 190, 255], -2, 255);
      if (dead) this.bullets.releaseAt(i);
    }
  }
  /** ホタルと花びら。雨と同じくカメラの周りだけを巡回させる */
  #drift(dt, V) {
    const w = V.x1 - V.x0 + 160, h = V.y1 - V.y0 + 160, wrap = (p) => { p.x = V.x0 - 80 + (((p.x - V.x0 + 80) % w) + w) % w; p.y = V.y0 - 80 + (((p.y - V.y0 + 80) % h) + h) % h; };
    for (const f of this.flies) { f.x += Math.sin(this.time * .7 + f.p * 3) * 22 * dt; f.y += Math.cos(this.time * .9 + f.p * 5) * 18 * dt; wrap(f); }
    for (const p of this.petals) { p.x += (34 + Math.sin(this.time + p.p) * 24) * dt; p.y += (24 + Math.cos(this.time * 1.3 + p.p) * 12) * dt; wrap(p); }
  }
  #beacons(dt, P) {
    const i = VILLAGES.findIndex((v, k) => k && Math.hypot(v.x - P.x, v.y - P.y) < 125) - 1;
    this.near = i; if (i < 0 || this.lit[i]) this.charge = Math.max(0, this.charge - dt * 2);
    else if ((this.charge += dt) >= HOLD) {
      this.charge = 0; this.lit[i] = 1; const v = VILLAGES[i + 1]; this.shake = 12;
      for (const c of this.streamer.loaded.values()) for (const p of c.props) if (p.beacon === i) p.s = this.r.sprites.beacon1;
      this.burst(v.x, v.y - 110, [255, 205, 110], 160, 480, 1.1); for (const e of this.enemies) if (Math.hypot(e.x - v.x, e.y - v.y) < 700) this.kill(e);
      this.hp = 100; this.hud.invalidate(); this.events.push('lit'); if (this.lit.every(Boolean)) { this.won = true; this.events.push('win'); }
    }
    // 灯った灯台は光の弾をばらまく（弾幕=プールの出番）
    if (this.tick % 100 === 0) this.lit.forEach((l, k) => { const v = VILLAGES[k + 1]; if (l && Math.hypot(v.x - P.x, v.y - P.y) < 900) for (let n = 0; n < 48; n++) this.shoot(v.x, v.y - 60, n / 48 * 6.283 + this.tick * .01, 1); });
  }

  // ---------- 描画 ----------
  render() {
    const t0 = performance.now(), { r, cfg, cam, view: V, time } = this, S = r.sprites; r.useAtlas = cfg.atlas; r.trim = cfg.overdraw;
    r.debug = this.lens === 'atlas' ? 1 : this.lens === 'overdraw' ? 2 : 0; r.begin();
    const loaded = [...this.streamer.loaded.values()], vis = cfg.culling ? loaded.filter((c) => rectsTouch(V, c.cx * CHUNK, c.cy * CHUNK, CHUNK, CHUNK)) : loaded; this.visChunks = vis;
    const chunks = [], bakes = []; let tiles = null;
    if (cfg.tilemap) for (const c of vis) chunks.push(c.gpu ||= r.createTileChunk(c.bytes)); else { tiles = []; for (const c of vis) { c.tiles ||= explodeTiles(c.bytes); for (const t of c.tiles) tiles.push(t); } }
    let deco = 0;
    if (cfg.bake) for (const c of vis) if (rectsTouch(V, c.cx * CHUNK, c.cy * CHUNK, CHUNK, CHUNK)) bakes.push({ x: c.cx * CHUNK, y: c.cy * CHUNK, t: this.bakes.get(c.key, c) });
    r.begin();
    if (!cfg.bake) for (const c of vis) for (const d of c.deco) if (!cfg.culling || (d.x > V.x0 - 30 && d.x < V.x1 + 30 && d.y > V.y0 - 30 && d.y < V.y1 + 30)) { r.push(d.s, d.x, d.y, d.s.w * d.sc, d.s.h * d.sc, 0, 0, d.flip); deco++; }
    // 描くものを集めて奥から手前へ並べる
    const L = this.list ||= []; L.length = 0; let total = 0;
    const add = (a) => { total += a.length; collectVisible(a, V, L, cfg.culling); };
    for (const c of loaded) { add(c.props); if (c.field) { for (const p of c.field.crops) p.s = S['crop' + p.stage]; add(c.field.crops); } }
    add(this.npcs); add(this.enemies); add(this.world.bodies); L.push(this.player); total++; L.sort((a, b) => a.y - b.y);
    const sun = this.light();
    for (const e of L) { const s = e.s; if (s.name.startsWith('crop')) continue; r.push(s, e.x, e.y - 1, s.w * e.sc, s.h * e.sc, 0, e.sway, e.flip, 255, 255, 255, 255, 255); }
    const P = this.player;
    for (const e of L) {
      const s = e.s, h = s.h * e.sc; let a = 255;
      if (h > 110 && e.y > P.y && e.y - h * .9 < P.y - 30 && Math.abs(e.x - P.x) < s.w * e.sc * .42) a = 120;   // 木や家の裏に入ったら透かす
      r.push(s, e.x, e.y, s.w * e.sc, h, e.rot || 0, e.sway, e.flip, 255, 255, 255, a, 0, 0, e.flash ? e.flash * 255 : 0, e === P ? 0 : sun.mute);
      if (e.flash !== undefined && e.x > V.x0 && e.x < V.x1 && e.y > V.y0 && e.y < V.y1) { const c = V1[e.kind]; r.light(e.x, e.y - 14, 74, c[0] / 420, c[1] / 420, c[2] / 420); }
    }
    // 光るもの
    for (const g of this.gems) { const y = g.y - 4 + Math.sin(time * 4 + g.p) * 3; r.push(S.gem, g.x, y, 13, 16); r.light(g.x, y, 60, .1, .5, .38); }
    for (const p of this.parts.live) { const c = p.col, k = p.life / p.max; r.push(p.s, p.x, p.y, p.s.w * p.sc, p.s.h * p.sc, 0, 0, false, c[0], c[1], c[2], Math.min(255, k * (p.emis ? 420 : 150)), 0, p.emis); }
    for (const b of this.bullets.live) { const a = Math.atan2(b.vy, b.vx), c = b.hue ? [255, 205, 100] : [125, 200, 255]; r.push(S.orb, b.x, b.y, 46, 26, a, 0, false, c[0], c[1], c[2], 255, 0, 255); r.light(b.x, b.y, 130, c[0] / 480, c[1] / 480, c[2] / 480); }
    const night = 1 - sun.day;
    if (night > .2) for (const f of this.flies) { const k = Math.max(0, Math.sin(time * 1.6 + f.p * 4)) * night; if (k < .05) continue; r.push(S.orb, f.x, f.y, 12, 12, 0, 0, false, 225, 255, 130, k * 255, 0, 255); r.light(f.x, f.y, 70, .32 * k, .42 * k, .1 * k); }
    for (const p of this.petals) r.push(S.petal, p.x, p.y, 9 * Math.cos(time * 2 + p.p), 7, time + p.p, 0, false, 255, 255, 255, 220);
    this.#rain(r, S, V, time);
    // 灯り
    for (const c of loaded) for (const l of c.lights) { if (l.x < V.x0 - l.r || l.x > V.x1 + l.r || l.y < V.y0 - l.r || l.y > V.y1 + l.r || (l.beacon !== undefined && !this.lit[l.beacon])) continue; const k = (1 + Math.sin(time * 9 + l.x) * .05 * l.f + Math.sin(time * 23 + l.y) * .035 * l.f) * (.25 + .75 * night); r.light(l.x, l.y, l.r, l.c[0] * k, l.c[1] * k, l.c[2] * k); }
    for (const c of vis) if (c.field) for (const p of c.field.crops) if (p.stage === LAST_STAGE) r.light(p.x, p.y - 18, 62, .03 * night, .18 * night, .3 * night);
    r.light(P.x + (P.dir === 2 ? (P.flip ? -16 : 16) : 19), P.y - 40, 330, 1.25 * night + .1, .88 * night + .06, .5 * night);
    // カメラ（エディタ視点では引いた絵 + 小窓にゲーム画面）
    this.editT = lerp(this.editT, this.editor ? 1 : 0, .14); if (Math.abs(this.editT - (this.editor ? 1 : 0)) < .002) this.editT = this.editor ? 1 : 0;
    const px = r.canvas.width / this.css.w, sx = (Math.random() - .5) * this.shake, sy = (Math.random() - .5) * this.shake, z = lerp(1, .29, this.editT);
    this.drawCam = { x: cam.x + sx * (1 - this.editT), y: cam.y + sy * (1 - this.editT), s: cam.s * z };
    let pip = null;
    if (this.editT > .5) { const w = Math.min(430, this.css.w * .3), h = w * this.css.h / this.css.w; this.pipRect = { x: 16, y: this.css.h - h - 16, w, h }; pip = { cam: { x: cam.x, y: cam.y, s: cam.s * w / this.css.w * px }, rect: [16 * px, 16 * px, w * px, h * px].map(Math.round) }; } else this.pipRect = null;
    const vw = V.x1 - V.x0, vh = V.y1 - V.y0, k = Math.max(1, vh / 640), dr = (i, sp) => ((time * sp + i * 613) % (vw + 620)) - 460, dark = lerp(1, .55, sun.day);
    const layers = [
      { s: S.mist, x: dr(0, 13), y: vh * .12, sc: 1.5, a: .6 }, { s: S.mist, x: dr(1, 19), y: vh * .5, sc: 1.8, a: .5 }, { s: S.mist, x: dr(2.2, 9), y: vh * .74, sc: 1.6, a: .6 }, { s: S.shaft, x: vw * .52, y: -10, sc: 2.1 * k, a: .75 + Math.sin(time * .4) * .2, tint: sun.shaft },
      { s: S.fg0, x: -46 + Math.sin(time * .6) * 5, y: -46, sc: .92, a: .95 * dark }, { s: S.fg1, x: vw - 230 + Math.sin(time * .5) * 5, y: -50, sc: .92, a: .95 * dark, fx: 1 }, { s: S.fg1, x: -60 + Math.sin(time * .7) * 6, y: vh - 130, sc: .9, a: .95 * dark, fy: 1 }, { s: S.fg0, x: vw - 215 + Math.sin(time * .55) * 6, y: vh - 130, sc: .9, a: .95 * dark, fx: 1, fy: 1 },
    ];
    r.frame({ cam: { x: this.drawCam.x, y: this.drawCam.y, s: this.drawCam.s * px }, pip, chunks, tiles, bakes, time, shadow: sun.shadow, amb: sun.amb, sun: sun.sun, fog: sun.fog, fogAmt: sun.fogAmt * (1 - this.editT * .8), hurt: this.hurt * (1 - this.editT), layers, viewH: vh });
    this.r.gl.flush(); this.hud.get(cfg.dirty);
    Object.assign(this.m, { drawn: L.length, total, draws: r.stats.draws, tileUp: r.stats.uploadedTiles, deco, baked: bakes.length, shaded: r.stats.shaded, instances: r.stats.instances });
    this.ms.render = performance.now() - t0;
  }
  #rain(r, S, V, time) {
    const R = this.rain, cull = this.cfg.culling;
    // 雨粒→波紋の順に絵ごとにまとめて積み、テクスチャの切り替えを増やさない
    for (let i = 0; i < R.n; i++) {
      const z = R.z[i], x = R.x[i] + z * .16, y = R.y[i] - z; if (z <= 0 || (cull && (x < V.x0 - 20 || x > V.x1 + 20 || y < V.y0 - 20 || y > V.y1 + 30))) continue;
      r.push(S.rain, x, y, 2.6, 34, .16, 0, false, 205, 225, 255, Math.min(1, (FALL - z) / 60) * 190, 0, 14);
    }
    for (let i = 0; i < R.n; i++) {
      const z = R.z[i], x = R.x[i], y = R.y[i], k = -z / 90; if (z > 0 || (cull && (x < V.x0 - 20 || x > V.x1 + 20 || y < V.y0 - 20 || y > V.y1 + 20))) continue;
      r.push(S.ripple, x, y, 5 + k * 17, 3 + k * 9, 0, 0, false, 200, 225, 255, (1 - k) * 130);
    }
  }
  /** 時間帯ごとの光。0=夜 .5=夕暮れ/夜明け 1=昼。灯台をともすほど夜明けに近づく */
  light() {
    const auto = this.won ? .8 : this.lit.filter(Boolean).length * .07 + .06, goal = this.tod < 0 ? auto : this.tod; this.day = this.day === undefined ? goal : lerp(this.day, goal, .02);
    const K = [{ amb: [.17, .22, .42], sun: [.22, .32, .6], fog: [.1, .15, .3], f: .34, sh: [.55, .3], shaft: [.8, .95, 1.25] }, { amb: [.42, .33, .42], sun: [1.05, .55, .38], fog: [.5, .32, .36], f: .3, sh: [.95, .32], shaft: [1.6, .95, .6] }, { amb: [.5, .56, .62], sun: [.95, .86, .68], fog: [.72, .8, .86], f: .13, sh: [.5, .34], shaft: [1.2, 1.1, .8] }];
    const t = clamp(this.day, 0, 1) * 2, i = Math.min(1, t | 0), q = t - i, a = K[i], b = K[i + 1], m = (p, n) => p.map((v, j) => lerp(v, n[j], q));
    return { amb: m(a.amb, b.amb), sun: m(a.sun, b.sun), fog: m(a.fog, b.fog), fogAmt: lerp(a.f, b.f, q), shadow: m(a.sh, b.sh), shaft: m(a.shaft, b.shaft), day: clamp(this.day, 0, 1), mute: clamp(this.day, 0, 1) * 170 };
  }
}
