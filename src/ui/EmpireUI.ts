// Empire HUD (DOM, v0.3): world-space tags projected every frame (carry bubble n/cap or MAX over the player,
// warehouse stock n/cap (red when over capacity), vitrine n/slots or a pulsing red EMPTY, pad tags with a badge,
// the upgrade name + value and a price plate that counts down while paying), the next-goal strip (top-left), the RUN
// button with the next level, the floating joystick and the onboarding hint (state machine on `empire.tut`; copy in
// config/empireScene.ts EMPIRE_HINTS; a 3D arrow in the scene marks the target). Money stays on the main HUD.
// Styles: style.css `town-*` (shared tag / joystick / play button) + empire.css `emp3-*`.

import './empire.css';
import { BUSINESSES, PRODUCTS, type BizId, type ProductId } from '../config/empire';
import { DISTRICT, PAD_SLOTS } from '../config/districtLayout';
import { EMPIRE_HINTS, EMPIRE_VIEW } from '../config/empireScene';
import type { EmpireSim, PadOffer } from '../meta/EmpireSim';
import { BIZ_IDS, PRODUCT_IDS } from '../meta/EmpireState';
import type { StickView } from '../game/town/Controls';
import type { UiIcons } from '../render/UiIcons';
import { el, fmt } from './UI';
import { G } from './glyphs';

const COIN = '<i class="coin"></i>';

/** Onboarding stages (`empire.tut`): 0 = before the first run, then one hint each, DONE = finished. */
export const TUT = { preRun: 0, pickup: 1, stock: 2, earn: 3, upgrade: 4, more: 5, done: 6 } as const;

export interface EmpireUIOpts {
  sim: EmpireSim;
  project: (x: number, y: number, z: number, out: { x: number; y: number; on: boolean }) => void;
  /** World point above the carried stack. */
  carryTop: (out: { x: number; y: number; z: number }) => void;
  padDraining: (i: number) => boolean;
  playerPos: () => { x: number; z: number };
  setArrow: (x: number | null, y?: number, z?: number) => void;
  stick: StickView;
  touch: boolean;
  nextLevel: () => number;
  onRun: () => void;
  /** Persists a tutorial step. */
  write: () => void;
}

interface Tag { el: HTMLElement; key: string; num: HTMLElement | null; x: number; y: number; shown: number; text: string; far: number }

const tagNew = (cls: string): Tag => ({ el: el('div', cls), key: '', num: null, x: -1, y: -1, shown: -1, text: '', far: -1 });
const pt = { x: 0, y: 0, z: 0 };

export class EmpireUI {
  private root: HTMLElement;
  private compact = false;
  private tagsBox: HTMLElement;
  private carry: Tag;
  private wh: Tag;
  private vit = new Map<BizId, Tag>();
  private pads: Tag[];
  private goal: HTMLElement;
  private goalKey = '';
  private run: HTMLButtonElement;
  private runLv: HTMLElement;
  private stickRing: HTMLElement;
  private stickKnob: HTMLElement;
  private hint: HTMLElement;
  private hintKey = '';
  private opts: EmpireUIOpts | null = null;
  private a = { x: 0, y: 0, on: false };
  private t = 0;

  constructor(parent: HTMLElement, private ui3d: UiIcons) {
    this.root = el('div', 'town emp3 gone');
    this.tagsBox = el('div', 'town-tags');
    this.carry = tagNew('emp3-bubble gone');
    this.wh = tagNew('emp3-stock gone');
    this.pads = PAD_SLOTS.map(() => tagNew('town-tag pad gone'));
    this.tagsBox.append(this.wh.el, ...this.pads.map((t) => t.el), this.carry.el);
    for (const id of BIZ_IDS) { const t = tagNew('emp3-stock vit gone'); this.vit.set(id, t); this.tagsBox.append(t.el); }
    this.goal = el('div', 'emp3-goal gone');
    this.run = el('button', 'btn btn-play town-play emp3-run', `<span class="tp-main">${G.play}<span>RUN</span></span><span class="tp-lv">Level <b class="num">1</b></span>`);
    this.runLv = this.run.querySelector('.tp-lv b')!;
    this.run.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.run.addEventListener('click', (e) => { e.stopPropagation(); this.opts?.onRun(); });
    this.goal.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.stickRing = el('div', 'town-stick gone');
    this.stickKnob = el('div', 'town-knob');
    this.stickRing.append(this.stickKnob);
    this.hint = el('div', 'emp3-hint gone');
    this.root.append(this.tagsBox, this.goal, this.stickRing, this.hint, this.run);
    parent.append(this.root);
  }

  get isOpen(): boolean { return this.opts !== null; }

  private img(name: string, size = 128): string {
    const src = this.ui3d.get(name, size);
    return src ? `<img src="${src}" alt="" draggable="false">` : '';
  }

  /** Badge icon of a pad offer. */
  private padIcon(o: PadOffer): string {
    const p = o.biz ? BUSINESSES[o.biz].product : 'burger';
    switch (o.track) {
      case 'saleSpeed': return 'clock';
      case 'price': return 'coins';
      case 'worker': return 'ui_empire';
      case 'autoProd': return o.biz && BUSINESSES[o.biz].product === 'burger' ? 'st_grill' : `prod_${p}`;
      case 'carry': return 'up_mult';
      default: return `prod_${p}`;
    }
  }

  show(opts: EmpireUIOpts): void {
    this.opts = opts;
    this.root.classList.remove('gone');
    this.root.classList.toggle('touch', opts.touch);
    this.goalKey = ''; this.hintKey = '';
    for (const t of [this.carry, this.wh, ...this.pads, ...this.vit.values()]) { t.key = ''; t.shown = -1; t.x = t.y = -1; }
    this.runLv.textContent = `${opts.nextLevel()}`;
    this.ui3d.warm([...PRODUCT_IDS.map((p) => `prod_${p}`), 'clock', 'coins', 'ui_empire', 'st_grill', 'up_mult'], 128);
    const s = opts.sim.state;
    if (s.tut === TUT.preRun) { s.tut = TUT.pickup; opts.write(); }
  }

  hide(): void {
    this.opts?.setArrow(null);
    this.opts = null;
    this.root.classList.add('gone');
    this.stickRing.classList.add('gone');
  }

  /** Places a tag at a projected point (anchored bottom-centre); returns false when off screen. */
  private place(t: Tag, x: number, y: number, z: number, W: number, H: number, sc = ''): boolean {
    this.opts!.project(x, y, z, this.a);
    const vis = this.a.on && this.a.x > -80 && this.a.x < W + 80 && this.a.y > 30 && this.a.y < H + 40;
    t.el.classList.toggle('gone', !vis);
    if (!vis) return false;
    const px = Math.round(this.a.x), py = Math.round(this.a.y);
    if (px !== t.x || py !== t.y) {
      // lower on screen = nearer the camera = on top (tags of close pads overlap on phones)
      if (py !== t.y) t.el.style.zIndex = String(py);
      t.x = px; t.y = py; t.el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%)${sc}`;
    }
    return true;
  }

  private setKey(t: Tag, key: string, html: () => string, cls?: string): void {
    if (t.key === key) return;
    t.key = key;
    if (cls !== undefined) t.el.className = cls;
    t.el.innerHTML = html();
  }

  update(dt: number): void {
    const o = this.opts;
    if (!o) return;
    this.t += dt;
    const sim = o.sim, s = sim.state;
    const W = window.innerWidth, H = window.innerHeight;
    const v = this.ui3d.version;
    // ---- carry bubble (over the stack): n/cap, MAX when full; hidden with empty arms outside the pickup zone
    const n = s.carried.length, cap = sim.carryCap();
    if (n > 0 || sim.zone === 0) {
      o.carryTop(pt);
      if (this.place(this.carry, pt.x, pt.y, pt.z, W, H)) this.setKey(this.carry, `${n}|${cap}`, () => n >= cap ? `<b class="num">${EMPIRE_HINTS.max}</b>` : `<b class="num">${n}/${cap}</b>`, `emp3-bubble${n >= cap ? ' max' : ''}`);
    } else this.carry.el.classList.add('gone');
    // ---- warehouse stock (products that live there and have stock or a business)
    const wcap = sim.warehouseCap();
    const R = DISTRICT.warehouse.rect;
    if (this.place(this.wh, R[0], 3.9, R[1] + R[3] / 2 - 0.5, W, H)) {
      let key = `${wcap}|${v}`;
      for (const p of PRODUCT_IDS) if (PRODUCTS[p].supply === 'warehouse') key += `|${s.warehouse[p]}`;
      this.setKey(this.wh, key, () => {
        let h = '';
        for (const p of PRODUCT_IDS) {
          if (PRODUCTS[p].supply !== 'warehouse') continue;
          const owned = BIZ_IDS.some((id) => BUSINESSES[id].product === p && s.biz[id].owned);
          if (!owned && s.warehouse[p] <= 0) continue;
          const over = s.warehouse[p] > wcap;
          h += `<span class="es-row${over ? ' over' : ''}">${this.img(`prod_${p}`, 96)}<b class="num">${fmt(s.warehouse[p])}/${fmt(wcap)}</b></span>`;
        }
        return h;
      });
    }
    // ---- vitrines
    for (const id of BIZ_IDS) {
      const t = this.vit.get(id)!, b = s.biz[id];
      if (!b.owned) { t.el.classList.add('gone'); continue; }
      const L = DISTRICT.businesses[id].vitrine, sc = sim.showcase(id);
      if (!this.place(t, L[0], BUSINESSES[id].kind === 'big' ? 1.9 : 1.7, L[1] - 0.2, W, H)) continue;
      const empty = b.vitrine <= 0;
      this.setKey(t, `${b.vitrine}|${sc}|${v}`, () => empty ? `<b>${EMPIRE_HINTS.empty}</b>` : `${this.img(`prod_${BUSINESSES[id].product}`, 96)}<b class="num">${b.vitrine}/${sc}</b>`, `emp3-stock vit${empty ? ' empty' : ''}`);
    }
    // ---- pads
    const ease = 1 - Math.exp(-dt * 10);
    const money = sim.money;
    // narrow screens: only the nearest pad (within padNameNear) shows its name line (badge + price always)
    const compact = Math.min(W, H) < EMPIRE_VIEW.padNameMinSide, pp = o.playerPos();
    if (compact !== this.compact) { this.compact = compact; this.root.classList.toggle('compact', compact); for (const t of this.pads) t.x = -1; }
    const padSc = compact ? ` scale(${EMPIRE_VIEW.padTagScaleCompact})` : '';
    let nearI = -1, nearD = EMPIRE_VIEW.padNameNear ** 2;
    if (compact) for (let i = 0; i < PAD_SLOTS.length; i++) {
      const d = (PAD_SLOTS[i].x - pp.x) ** 2 + (PAD_SLOTS[i].z - pp.z) ** 2;
      if (sim.offers[i].on && d < nearD) { nearD = d; nearI = i; }
    }
    for (let i = 0; i < this.pads.length; i++) {
      const t = this.pads[i], off = sim.offers[i], sl = PAD_SLOTS[i];
      if (!off.on) { t.el.classList.add('gone'); t.key = ''; continue; }
      if (!this.place(t, sl.x, 0.1, sl.z + sl.d * 0.12, W, H, padSc)) continue;
      const left = off.cost - off.deposit;
      const draining = o.padDraining(i);
      const state = draining ? 'draining' : money >= left ? 'pad-ready' : money >= 1 ? 'pad-partial' : 'pad-broke';
      const val = off.kind === 'buy' ? 'BUY' : off.unit === '$' ? `$${off.value}` : `${off.value} ${off.unit}`;
      const key = `${off.key}|${off.level}|${state}|${off.deposit > 0 ? 1 : 0}|${v}`;
      if (key !== t.key) {
        t.key = key;
        t.el.className = `town-tag pad emp3-pad ${state}${sl.big ? ' big' : ''}`;
        const lv = off.kind === 'buy' ? '' : `<span class="ep-lv">${off.maxLevel > 1 ? `${off.level}/${off.maxLevel}` : ''}</span>`;
        t.el.innerHTML = `<span class="tt-badge">${this.img(this.padIcon(off))}</span><span class="ep-name"><b>${off.name}${lv}</b><i>${val}</i></span><span class="tt-plate">${COIN}<b class="num"></b>${off.deposit > 0 || draining ? '<span class="tt-cap">LEFT</span>' : ''}</span>`;
        t.num = t.el.querySelector('.tt-plate b');
        t.text = '';
        t.shown = -1;
        t.far = -1;
      }
      const far = compact && i !== nearI ? 1 : 0;
      if (far !== t.far) { t.far = far; t.el.classList.toggle('far', far === 1); }
      if (t.num) {
        t.shown = t.shown < 0 || !draining ? left : t.shown + (left - t.shown) * ease;
        if (Math.abs(t.shown - left) < 0.5) t.shown = left;
        const txt = fmt(Math.round(t.shown));
        if (txt !== t.text) { t.text = txt; t.num.textContent = txt; }
      }
    }
    // ---- next goal strip
    const g = sim.nextGoal();
    const gk = g ? `${g.key}|${g.level}|${g.cost - g.deposit}|${v}` : 'none';
    if (gk !== this.goalKey) {
      this.goalKey = gk;
      this.goal.classList.toggle('gone', !g);
      if (g) this.goal.innerHTML = `<span class="eg-ic">${this.img(this.padIcon(g), 96)}</span><span class="eg-body"><span class="eg-k">NEXT</span><b>${g.name}</b></span><span class="eg-price">${COIN}<b class="num">${fmt(g.cost - g.deposit)}</b></span>`;
    }
    // ---- joystick
    const st = o.stick;
    this.stickRing.classList.toggle('gone', !st.on);
    if (st.on) {
      this.stickRing.style.transform = `translate(${st.ox}px, ${st.oy}px) translate(-50%, -50%)`;
      const dx = st.kx - st.ox, dy = st.ky - st.oy, d = Math.hypot(dx, dy), lim = 46;
      const k = d > lim ? lim / d : 1;
      this.stickKnob.style.transform = `translate(${dx * k}px, ${dy * k}px) translate(-50%, -50%)`;
    }
    this.tutorial(o);
  }

  /** Onboarding state machine: advances on what the player did, shows one short hint + the 3D arrow. */
  private tutorial(o: EmpireUIOpts): void {
    const sim = o.sim, s = sim.state;
    const bs = s.biz.burgerStand;
    const adv = (to: number) => { if (s.tut < to) { s.tut = to; o.write(); } };
    if (s.tut === TUT.pickup && s.carried.length > 0) adv(TUT.stock);
    if (s.tut === TUT.stock && bs.vitrine > 0 && s.carried.length === 0) adv(TUT.earn);
    if (s.tut === TUT.stock && s.carried.length === 0 && s.warehouse.burger <= 0 && bs.vitrine > 0) adv(TUT.earn);
    if (s.tut === TUT.earn && this.opts!.sim.save.data.totalEarned > 0 && sim.cheapestAffordable() >= 0) adv(TUT.upgrade);
    if (s.tut === TUT.upgrade && this.anyBought(s)) adv(TUT.more);
    if (s.tut === TUT.more && s.warehouse.burger <= 0 && s.carried.length === 0 && bs.vitrine <= 0) { /* stays until the next run */ }
    let text = '', ax: number | null = null, ay = 0, az = 0;
    const pk = DISTRICT.warehouse.pickup, L = DISTRICT.businesses.burgerStand;
    switch (s.tut) {
      case TUT.pickup:
        if (s.warehouse.burger > 0) { text = EMPIRE_HINTS.pickup; ax = pk[0]; az = pk[1]; }
        break;
      case TUT.stock:
        if (s.carried.length > 0) { text = EMPIRE_HINTS.stock; ax = L.stock![0]; az = L.stock![1]; }
        else if (s.warehouse.burger > 0) { text = EMPIRE_HINTS.pickup; ax = pk[0]; az = pk[1]; }
        break;
      case TUT.earn:
        text = EMPIRE_HINTS.earn; ax = L.vitrine[0]; ay = 2.2; az = L.vitrine[1];
        break;
      case TUT.upgrade: {
        const i = sim.cheapestAffordable();
        if (i >= 0) { text = EMPIRE_HINTS.upgrade; ax = PAD_SLOTS[i].x; az = PAD_SLOTS[i].z; }
        break;
      }
      case TUT.more:
        if (s.warehouse.burger <= 0 && s.carried.length === 0 && bs.vitrine <= 0) { text = EMPIRE_HINTS.more; ax = DISTRICT.runPad.pos[0]; az = DISTRICT.runPad.pos[1]; }
        break;
    }
    // no arrow on the spot the player already stands on
    if (ax !== null) {
      const p = o.playerPos();
      if (Math.hypot(p.x - ax, p.z - az) < 1.3 && s.tut !== TUT.earn) ax = null;
    }
    o.setArrow(ax, ay, az);
    const key = text;
    if (key !== this.hintKey) {
      this.hintKey = key;
      this.hint.classList.toggle('gone', !text);
      if (text) this.hint.innerHTML = `<span>${text}</span>`;
      this.run.classList.toggle('pulse', s.tut === TUT.more && !!text);
    }
  }

  private anyBought(s: EmpireSim['state']): boolean {
    for (const id of BIZ_IDS) {
      if (BUSINESSES[id].buyCost > 0 && s.biz[id].owned) return true;
      for (const k in s.biz[id].levels) if (s.biz[id].levels[k as keyof typeof s.biz.burgerStand.levels] > 0) return true;
    }
    for (const k in s.global) if (s.global[k as keyof typeof s.global] > 0) return true;
    return false;
  }

  /** After a run (results → empire): the "make more" stage completes. */
  static afterRun(s: EmpireSim['state']): boolean {
    if (s.tut === TUT.more) { s.tut = TUT.done; return true; }
    return false;
  }
}

export type { ProductId };
