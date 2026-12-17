// HUDとラボパネル（DOM）
import { T } from './i18n.js';
import { TECHS } from './game.js';
import { METRIC, runBench } from './bench.js';
import { terrain, VILLAGES, WORLD } from './terrain.js';

const $ = (q) => document.querySelector(q), el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; };
const GROUPS = [[0, 5], [5, 11], [11, 14]], num = (n) => Math.round(n).toLocaleString('en-US');

export class UI {
  constructor(g, lang) {
    this.g = g; this.L = T[lang]; this.lang = lang; document.documentElement.lang = lang; document.title = `${this.L.title} — 2D Game Optimization Lab`; document.body.dataset.state = 'title'; this.#title(); this.#panel(); this.#minimap(); this.wasHud = null; this.fps = [];
    $('#lang').textContent = lang === 'ja' ? 'English' : '日本語'; $('#lang').href = lang === 'ja' ? '?lang=en' : '?lang=ja';
  }
  #title() { const L = this.L; $('#t-title').textContent = L.title; $('#t-sub').textContent = L.sub; $('#t-goal').textContent = L.goal; $('#start').textContent = L.start; $('#tour').textContent = L.tour; $('#keys').replaceChildren(...L.keys.map(([k, v]) => el('span', {}, el('kbd', { textContent: k }), v))); }
  play(auto) { document.body.dataset.state = 'play'; this.g.reset(); this.setAuto(auto); if (innerWidth < 900) this.toggleLab(false); }
  toggleLab(on = document.body.dataset.lab === 'off') { document.body.dataset.lab = on ? 'on' : 'off'; $('#lab-open').setAttribute('aria-expanded', on); }
  setAuto(on) { this.g.input.auto = on; this.btnAuto.setAttribute('aria-pressed', on); }
  setEditor(on) { this.g.editor = on; this.btnEd.setAttribute('aria-pressed', on); }
  setLens(t) { this.g.lens = this.g.lens === t ? null : t; this.sync(); }
  sync() { const g = this.g; for (const t of TECHS) { const r = this.rows[t]; r.sw.checked = g.cfg[t]; r.row.classList.toggle('lens', g.lens === t); r.name.setAttribute('aria-pressed', g.lens === t); } this.stag.checked = g.cfg.stagger; }
  #panel() {
    const L = this.L, g = this.g, p = $('#lab'); this.rows = {}; const b = (txt, fn) => el('button', { textContent: txt, onclick: fn });
    this.btnEd = b(L.editor, () => this.setEditor(!g.editor)); this.btnAuto = b(L.auto, () => this.setAuto(!g.input.auto)); this.btnBench = b(L.bench, () => this.bench());
    $('#lab-open').textContent = L.lab; $('#lab-open').onclick = () => this.toggleLab();
    this.perf = el('div', { className: 'perf' }); this.graph = el('canvas', { width: 592, height: 88, ariaHidden: 'true' });
    const body = [this.perf, this.graph, el('div', { className: 'btns' }, this.btnEd, this.btnAuto, this.btnBench)];
    GROUPS.forEach(([a, z], i) => { body.push(el('h3', { textContent: L.groups[i] })); TECHS.slice(a, z).forEach((t, k) => {
      const sw = el('input', { type: 'checkbox', checked: true, ariaLabel: L.tech[t][0], onchange: () => { g.set(t, sw.checked); this.sync(); } }), v = el('b'), name = el('button', { className: 'name', onclick: () => this.setLens(t) }, el('i', { textContent: a + k + 1 }), el('span', {}, L.tech[t][0], el('small', { textContent: L.tech[t][1] })));
      const row = el('div', { className: 'row' }, name, v, el('label', { className: 'sw' }, sw, el('span'))); this.rows[t] = { row, sw, v, name }; body.push(row);
      if (t === 'throttle') { this.stag = el('input', { type: 'checkbox', checked: true, onchange: () => { g.cfg.stagger = this.stag.checked; } }); body.push(el('label', { className: 'sub' }, this.stag, L.stagger)); }
    }); });
    const range = (name, min, max, step, val, fn) => { const o = el('output', { textContent: val }), r = el('input', { type: 'range', min, max, step, value: val, oninput: () => { o.textContent = fn(+r.value) ?? r.value; } }); return el('label', { className: 'range' }, name, r, o); };
    body.push(el('div', { className: 'btns' }, b(L.allOn, () => { g.setAll(true); this.sync(); }), b(L.allOff, () => { g.setAll(false); this.sync(); })), range(L.enemies, 0, 2000, 10, g.enemyTarget, (v) => { g.enemyTarget = v; }), range(L.rain, 0, 3, .1, 1, (v) => { g.rainAmount = v; }), range(L.time, -5, 100, 5, -5, (v) => { g.tod = v < 0 ? -1 : v / 100; return v < 0 ? L.timeAuto : v; }), el('p', { className: 'hint', textContent: L.hint }));
    p.replaceChildren(...body); p.querySelectorAll('.range output')[2].textContent = L.timeAuto;
  }
  #minimap() {
    const N = 148, c = $('#map'), x = c.getContext('2d'), im = x.createImageData(N, N), t = [0, 0, 0, 0], X0 = WORLD / 2 - 3300, S = 6600 / N; c.width = c.height = N; this.mapAt = (v) => (v - X0) / S;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { terrain(X0 + i * S, X0 + j * S, t); const k = t[0] > .5 ? [44, 96, 138] : t[2] > .5 ? [156, 160, 176] : t[3] > .5 ? [126, 84, 62] : t[1] > .38 ? [176, 146, 104] : [46, 88, 72]; im.data.set([...k, 255], (j * N + i) * 4); }
    this.mapBase = im; this.mapCtx = x;
  }
  /** HUDはダーティフラグで「値オブジェクトが変わったとき」だけ描き直す */
  #hud() {
    const v = this.g.hud.value; if (!v || v === this.wasHud) return; this.wasHud = v; const L = this.L;
    $('#hp i').style.transform = `scaleX(${v.hp / 100})`; $('#stats').replaceChildren(...[[L.gems, v.gem], [L.berry, v.berry], [L.lv, v.level], [L.total, num(v.total)]].map(([a, b]) => el('span', {}, a, el('b', { textContent: b }))));
    const x = this.mapCtx; x.putImageData(this.mapBase, 0, 0); VILLAGES.forEach((p, i) => { x.fillStyle = !i ? '#f7b8cc' : v.lit[i - 1] ? '#ffd46b' : '#18233f'; x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.arc(this.mapAt(p.x), this.mapAt(p.y), i ? 5 : 4, 0, 6.3); x.fill(); x.stroke(); });
  }
  toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('show'), 3200); }
  frame(now, frameMs) {
    const g = this.g, L = this.L; this.fps.push([g.ms.update, g.ms.render, frameMs]); if (this.fps.length > 148) this.fps.shift(); this.#hud();
    const m = $('#me'); m.style.transform = `translate(${this.mapAt(g.player.x)}px,${this.mapAt(g.player.y)}px)`;
    for (const e of g.events.splice(0)) if (document.body.dataset.state === 'play') this.toast(L[e]);
    if (now - (this.t || 0) < 200) return; this.t = now;
    const A = this.fps.slice(-40), avg = (i) => A.reduce((s, a) => s + a[i], 0) / A.length;
    this.perf.replaceChildren(...[['fps', Math.round(1000 / avg(2))], [L.update + ' ms', avg(0).toFixed(2)], [L.render + ' ms', avg(1).toFixed(2)], [L.draws, num(g.m.draws)]].map(([a, b]) => el('div', {}, el('b', { textContent: b }), el('small', { textContent: a }))));
    for (const t of TECHS) { const v = METRIC[t](g); this.rows[t].v.textContent = t === 'culling' ? `${num(v)}/${num(g.m.total)}` : t === 'pool' ? `${num(v)}/${num(g.parts.spawned + g.bullets.spawned)}` : t === 'anim' ? `${num(v)}/${num(g.m.animTotal)}` : t === 'sleep' ? `${num(v)}/${num(g.m.bodies)}` : t === 'stream' ? `${v}/1,024` : t === 'overdraw' ? `${num(v / 1000)}k` : num(v); }
    const c = this.graph.getContext('2d'); c.clearRect(0, 0, 592, 88); const k = 80 / Math.max(8, ...this.fps.map((a) => a[0] + a[1]));
    this.fps.forEach((a, i) => { c.fillStyle = '#6fc8ff'; c.fillRect(i * 4, 88 - a[0] * k, 3, a[0] * k); c.fillStyle = '#ffc861'; c.fillRect(i * 4, 88 - (a[0] + a[1]) * k, 3, a[1] * k); });
  }
  async bench() {
    const L = this.L, d = $('#bench'); if (this.g.benching) return; const s = el('p', { textContent: L.benchRun }); d.replaceChildren(el('h2', { textContent: L.benchTitle }), s); d.showModal();
    const rows = await runBench(this.g, (i, n, t) => { s.textContent = `${L.benchRun}… ${i + 1}/${n}  ${L.tech[t][0]}`; }); this.sync(); window.__bench = rows;
    const tr = (tag, cells) => el('tr', {}, ...cells.map((x) => el(tag, { textContent: x })));
    d.replaceChildren(el('h2', { textContent: L.benchTitle }), el('p', { textContent: L.benchNote }), el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, tr('th', L.cols)), el('tbody', {}, ...rows.map((r) => tr('td', [...L.tech[r.t], num(r.on.value), num(r.off.value), r.on.ms.toFixed(2), r.off.ms.toFixed(2)]))))), el('button', { textContent: L.close, onclick: () => d.close() }));
  }
}
