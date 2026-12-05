// Empire HUD (DOM, v0.3): world-space tags projected every frame (carry bubble n/cap or MAX over the player,
// warehouse stock n/cap (red when over capacity), vitrine n/slots or a pulsing red EMPTY, pad tags with a badge,
// the upgrade name + value and a price plate that counts down while paying), the next-goal strip (top-left, after the
// onboarding), the RUN button with the next level, the floating joystick and the onboarding (state machine on
// `empire.tut`; copy in config/empireScene.ts EMPIRE_HINTS): one short hint line (top, or above the RUN button when the
// top would cover the target or the player), a bouncing DOM arrow anchored to the projected target (clamped to the
// screen edge and turned toward it when the target is off screen), and on the first visit a ghost joystick + hand
// (touch) or WASD keys (desktop) until the player moves. Money stays on the main HUD.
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

interface Tag { el: HTMLElement; key: string; num: HTMLElement | null; x: number; y: number; shown: number; text: string; far: number; tut: boolean; w: number; h: number }

type HintSlot = 'top' | 'low' | 'side';

const tagNew = (cls: string): Tag => ({ el: el('div', cls), key: '', num: null, x: -1, y: -1, shown: -1, text: '', far: -1, tut: false, w: -1, h: -1 });

/** Chunky pointing arrow (tip at the bottom centre): dark outline, yellow face, light bevel. */
const ARROW_SVG = '<svg viewBox="-5 -5 58 70" aria-hidden="true"><path d="M17 3h14a3 3 0 0 1 3 3v21h9a2.5 2.5 0 0 1 1.9 4.1L26 54a2.6 2.6 0 0 1-4 0L3.1 31.1A2.5 2.5 0 0 1 5 27h9V6a3 3 0 0 1 3-3z" fill="#3a2414" stroke="#3a2414" stroke-width="7" stroke-linejoin="round"/>' +
  '<path d="M17 3h14a3 3 0 0 1 3 3v21h9a2.5 2.5 0 0 1 1.9 4.1L26 54a2.6 2.6 0 0 1-4 0L3.1 31.1A2.5 2.5 0 0 1 5 27h9V6a3 3 0 0 1 3-3z" fill="#ffd23f"/>' +
  '<path d="M18.5 7h5v22h-5zM8 31h9l7 8z" fill="#fff6c2" opacity="0.85"/></svg>';

/** Hint icon per onboarding line. */
const HINT_ICON: Record<string, string> = { pickup: 'prod_burger', stock: 'prod_burger', earn: 'coins', upgrade: 'ui_empire', more: 'prod_burger' };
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
  private hintSlot: HintSlot = 'top';
  private hintW = 0;
  private arrow: HTMLElement;
  private arrowOn = false;
  private arrowX = -1;
  private arrowY = -1;
  private arrowA = 0;
  private ghost: HTMLElement;
  private ghostOn = false;
  /** Player start of this visit (the ghost joystick hides once he moved). */
  private start = { x: 0, z: 0 };
  private moved = false;
  /** Time (this.t) of the first sale seen in the "earn" stage; first time the "more" stage was seen. */
  private earnAt = -1;
  private moreAt = -1;
  private targetPad = -1;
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
    this.arrow = el('div', 'emp3-arrow gone', `<div class="ea-bob">${ARROW_SVG}</div>`);
    this.ghost = el('div', 'emp3-ghost gone',
      `<div class="eg-pad"><div class="town-stick eg-ring"><div class="town-knob eg-knob"></div></div><div class="eg-hand">${G.hand}</div></div>` +
      '<div class="eg-keys"><kbd class="k-w">W</kbd><kbd class="k-a">A</kbd><kbd class="k-s">S</kbd><kbd class="k-d">D</kbd></div>');
    this.root.append(this.tagsBox, this.goal, this.stickRing, this.ghost, this.arrow, this.hint, this.run);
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
    this.goalKey = ''; this.hintKey = ''; this.hintSlot = 'top';
    this.arrowOn = false; this.arrow.classList.add('gone');
    opts.setArrow(null); // the DOM arrow replaces the scene's 3D arrow
    const p0 = opts.playerPos();
    this.start.x = p0.x; this.start.z = p0.z; this.moved = false;
    this.earnAt = -1; this.moreAt = -1; this.measured = '';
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
    this.ghost.classList.add('gone'); this.ghostOn = false;
  }

  /** Places a tag at a projected point (anchored bottom-centre); returns false when off screen. */
  private place(t: Tag, x: number, y: number, z: number, W: number, H: number, sc = '', clampX = 0): boolean {
    this.opts!.project(x, y, z, this.a);
    const vis = this.a.on && this.a.x > -80 && this.a.x < W + 80 && this.a.y > 30 && this.a.y < H + 40;
    t.el.classList.toggle('gone', !vis);
    if (!vis) return false;
    let px = Math.round(this.a.x);
    const py = Math.round(this.a.y);
    if (clampX) {
      // a tag whose anchor is near the screen edge slides in so it stays readable (EMPTY at a half-visible stand)
      if (t.w < 0) t.w = t.el.offsetWidth;
      const m = (t.w * clampX) / 2 + 6;
      px = Math.max(m, Math.min(W - m, px));
    }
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
    t.w = -1; t.h = -1;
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
      if (!this.place(t, L[0], BUSINESSES[id].kind === 'big' ? 1.9 : 1.7, L[1] - 0.2, W, H, '', 1)) continue;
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
      if (!this.place(t, sl.x, 0.1, sl.z + sl.d * 0.12, W, H, padSc, compact ? EMPIRE_VIEW.padTagScaleCompact : 1)) continue;
      const left = off.cost - off.deposit;
      const draining = o.padDraining(i);
      const state = draining ? 'draining' : money >= left ? 'pad-ready' : money >= 1 ? 'pad-partial' : 'pad-broke';
      const val = off.kind === 'buy' ? 'BUY' : off.unit === '$' ? `$${off.value}` : `${off.value} ${off.unit}`;
      const key = `${off.key}|${off.level}|${state}|${off.deposit > 0 ? 1 : 0}|${v}`;
      if (key !== t.key) {
        t.key = key;
        t.el.className = `town-tag pad emp3-pad ${state}${sl.big ? ' big' : ''}${t.tut ? ' tut' : ''}${t.far === 1 ? ' far' : ''}`;
        const lv = off.kind === 'buy' ? '' : `<span class="ep-lv">${off.maxLevel > 1 ? `${off.level}/${off.maxLevel}` : ''}</span>`;
        t.el.innerHTML = `<span class="tt-badge">${this.img(this.padIcon(off))}</span><span class="ep-name"><b>${off.name}${lv}</b><i>${val}</i></span><span class="tt-plate">${COIN}<b class="num"></b>${off.deposit > 0 || draining ? '<span class="tt-cap">LEFT</span>' : ''}</span>`;
        t.num = t.el.querySelector('.tt-plate b');
        t.text = '';
        t.shown = -1;
        t.far = -1; t.h = -1;
      }
      const tut = i === this.targetPad;
      if (tut !== t.tut) { t.tut = tut; t.el.classList.toggle('tut', tut); }
      const far = compact && i !== nearI && !tut ? 1 : 0;
      if (far !== t.far) { t.far = far; t.w = -1; t.el.classList.toggle('far', far === 1); }
      if (t.num) {
        t.shown = t.shown < 0 || !draining ? left : t.shown + (left - t.shown) * ease;
        if (Math.abs(t.shown - left) < 0.5) t.shown = left;
        const txt = fmt(Math.round(t.shown));
        if (txt !== t.text) { t.text = txt; t.num.textContent = txt; }
      }
    }
    // ---- next goal strip
    // during the onboarding the hint line is the goal: the strip appears once the first purchase is done
    const g = s.tut >= TUT.more ? sim.nextGoal() : null;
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

  /** Onboarding state machine: advances on what the player did, shows one short hint + the arrow on the target. */
  private tutorial(o: EmpireUIOpts): void {
    const sim = o.sim, s = sim.state;
    const bs = s.biz.burgerStand;
    const adv = (to: number) => { if (s.tut < to) { s.tut = to; o.write(); } };
    if (s.tut === TUT.pickup && s.carried.length > 0) adv(TUT.stock);
    if (s.tut === TUT.stock && bs.vitrine > 0 && s.carried.length === 0) adv(TUT.earn);
    if (s.tut === TUT.stock && s.carried.length === 0 && s.warehouse.burger <= 0 && bs.vitrine > 0) adv(TUT.earn);
    if (s.tut === TUT.earn && sim.save.data.totalEarned > 0 && sim.cheapestAffordable() >= 0) adv(TUT.upgrade);
    if (s.tut === TUT.upgrade && this.anyBought(s)) adv(TUT.more);
    const pp = o.playerPos();
    if (!this.moved && (Math.hypot(pp.x - this.start.x, pp.z - this.start.z) > 0.8 || o.stick.on)) this.moved = true;
    const pk = DISTRICT.warehouse.pickup, L = DISTRICT.businesses.burgerStand;
    const canStock = bs.vitrine < sim.showcase('burgerStand');
    let text = '', key = '', ax: number | null = null, ay = 0, az = 0, onRun = false;
    // restock line (pickup → stock) when there is something to carry and room in the vitrine
    const restock = (): boolean => {
      if (s.carried.length > 0 && canStock) { text = EMPIRE_HINTS.stock; key = 'stock'; ax = L.stock![0]; az = L.stock![1]; return true; }
      if (s.carried.length === 0 && s.warehouse.burger > 0 && canStock) { text = EMPIRE_HINTS.pickup; key = 'pickup'; ax = pk[0]; az = pk[1]; return true; }
      return false;
    };
    this.targetPad = -1;
    switch (s.tut) {
      case TUT.pickup:
        if (s.warehouse.burger > 0) { text = EMPIRE_HINTS.pickup; key = 'pickup'; ax = pk[0]; az = pk[1]; }
        break;
      case TUT.stock:
        restock();
        break;
      case TUT.earn:
        // "Earn Money" lands with the first coin (a customer already waits); then keep the player restocking
        if (this.earnAt < 0 && sim.save.data.totalEarned > 0) this.earnAt = this.t;
        if (this.earnAt < 0 || this.t - this.earnAt < EMPIRE_VIEW.earnHintTime || !restock()) {
          text = EMPIRE_HINTS.earn; key = 'earn'; ax = L.vitrine[0]; ay = 1.6; az = L.vitrine[1];
        }
        break;
      case TUT.upgrade: {
        const i = sim.cheapestAffordable();
        if (i >= 0) { text = EMPIRE_HINTS.upgrade; key = 'upgrade'; ax = PAD_SLOTS[i].x; az = PAD_SLOTS[i].z; this.targetPad = i; }
        // nothing affordable any more (money went into another pad's deposit): back to selling until one is
        else if (!restock()) { text = EMPIRE_HINTS.earn; key = 'earn'; ax = L.vitrine[0]; ay = 1.6; az = L.vitrine[1]; }
        break;
      }
      case TUT.more: {
        // right after the first purchase, then whenever the burgers ran out: point at RUN
        if (this.moreAt < 0) this.moreAt = this.t;
        if (this.t - this.moreAt < EMPIRE_VIEW.moreHintTime || (s.warehouse.burger <= 0 && s.carried.length === 0)) { text = EMPIRE_HINTS.more; key = 'more'; onRun = true; }
        break;
      }
    }
    // no arrow on the spot the player already stands on (the zone is working)
    if (ax !== null && key !== 'earn' && Math.hypot(pp.x - ax, pp.z - az) < 1.3) ax = null;
    // a target with a tag (pad, vitrine): the arrow points at the top of the tag, never covers it
    let tag: Tag | null = null;
    if (key === 'upgrade' && this.targetPad >= 0) tag = this.pads[this.targetPad];
    else if (key === 'earn') tag = this.vit.get('burgerStand') ?? null;
    this.tagTip = -1;
    if (tag && ax !== null && !tag.el.classList.contains('gone') && tag.x >= 0) {
      if (tag.h < 0) tag.h = tag.el.offsetHeight;
      const sc = tag === this.pads[this.targetPad] && this.compact ? EMPIRE_VIEW.padTagScaleCompact : 1;
      this.tagTip = tag.y - tag.h * sc - 4; this.tagX = tag.x; this.tagBot = tag.y;
    }
    this.updateArrow(o, ax, ay, az, onRun);
    this.updateGhost(o, s.tut <= TUT.pickup && !this.moved);
    // the hint line has three slots: top-centre (phones), bottom-centre (desktop, where the district's businesses fill
    // the top row) and top-left (landscape phones; the goal strip's place, empty during the onboarding). It takes the
    // first slot in its order that covers neither the arrow (with the target under it) nor the player.
    let slot = this.hintSlot;
    if (text) {
      this.measure();
      const W = window.innerWidth, H = window.innerHeight;
      const desk = !o.touch && W > H && H >= 560;
      const order: HintSlot[] = desk ? ['low', 'top'] : W > H ? ['top', 'side', 'low'] : ['top', 'low'];
      const hw = this.hintW > 0 ? this.hintW : 260, hh = H <= 420 ? 38 : 46;
      const lowY = H - (desk ? 24 : H <= 420 ? 78 : 94) - hh, topY = this.hintBand - 8 - hh;
      const rects: Record<HintSlot, [number, number, number, number]> = {
        top: [(W - hw) / 2, topY, (W + hw) / 2, topY + hh], low: [(W - hw) / 2, lowY, (W + hw) / 2, lowY + hh], side: [8, 8, 8 + hw, 8 + hh],
      };
      o.project(pp.x, 1.0, pp.z, this.a);
      const pl = this.a.on ? [this.a.x - 30, this.a.y - 70, this.a.x + 30, this.a.y + 50] : null;
      const ar = this.arrowOn && !onRun ? (this.arrowA === 180 ? [this.arrowX - 30, this.arrowY - 50, this.arrowX + 30, this.arrowY + 84] : [this.arrowX - 30, this.arrowY - 84, this.arrowX + 30, this.arrowY]) : null;
      const hit = (r: number[], q: number[] | null) => !!q && r[0] < q[2] && q[0] < r[2] && r[1] < q[3] && q[1] < r[3];
      slot = order.find((k) => !hit(rects[k], pl) && !hit(rects[k], ar)) ?? order.find((k) => !hit(rects[k], ar)) ?? order[0];
    }
    if (key !== this.hintKey || slot !== this.hintSlot) {
      const fresh = key !== this.hintKey;
      this.hintKey = key; this.hintSlot = slot;
      this.hint.classList.toggle('gone', !text);
      this.hint.classList.toggle('low', slot === 'low');
      this.hint.classList.toggle('side', slot === 'side');
      if (text && fresh) {
        this.hint.innerHTML = `${this.img(HINT_ICON[key] ?? 'prod_burger', 96)}<span>${text}</span>`;
        this.hint.classList.remove('in'); void this.hint.offsetWidth; this.hint.classList.add('in');
        this.hintW = this.hint.offsetWidth;
      }
      this.run.classList.toggle('pulse', s.tut === TUT.more);
    }
  }

  private arrowEdge = false;
  private tagTip = -1;
  private tagX = 0;
  private tagBot = 0;
  /** Layout reads cached per viewport size: the RUN button rect and the bottom of the hint's top slot. */
  private runRect = { x: 0, y: 0, w: 0 };
  private hintBand = -1;
  private measured = '';
  private measure(): void {
    const k = `${window.innerWidth}x${window.innerHeight}`;
    if (k !== this.measured) {
      this.measured = k;
      this.run.classList.remove('pulse');
      const r = this.run.getBoundingClientRect();
      this.run.classList.toggle('pulse', this.opts?.sim.state.tut === TUT.more);
      this.runRect.x = r.left; this.runRect.y = r.top; this.runRect.w = r.width;
      this.hintBand = -1;
    }
    if (this.hintBand < 0 && this.hintSlot === 'top' && !this.hint.classList.contains('gone')) this.hintBand = this.hint.offsetTop + this.hint.offsetHeight + 8;
    if (this.hintBand < 0) this.hintBand = 130;
  }
  /** DOM arrow: tip on the projected world point (bobbing), or clamped to the safe screen rect and turned toward an
   *  off-screen target; `onRun` points at the RUN button. */
  private updateArrow(o: EmpireUIOpts, x: number | null, y: number, z: number, onRun: boolean): void {
    const on = x !== null || onRun;
    if (on !== this.arrowOn) { this.arrowOn = on; this.arrow.classList.toggle('gone', !on); this.arrowX = -1; }
    if (!on) return;
    const W = window.innerWidth, H = window.innerHeight;
    let tx: number, ty: number, vis: boolean;
    this.measure();
    const rr = this.runRect;
    if (onRun) {
      tx = rr.x + rr.w / 2; ty = rr.y - 6; vis = true;
    } else {
      o.project(x!, y + 0.2, z, this.a);
      tx = this.a.x; ty = this.a.y; vis = this.a.on;
      if (this.tagTip >= 0) { tx = this.tagX; ty = this.tagTip; }
    }
    // safe rect: below the top HUD row (money / goal), above the RUN button, off the side edges; the arrow body is
    // `len` px above its tip
    const len = 72, x0 = 34, x1 = W - 34, y0 = 50, y1 = Math.max(y0 + len + 40, (rr.y > 0 ? Math.min(rr.y, H) : H) - 12);
    let ang = 0;
    let inside = vis && tx >= x0 && tx <= x1 && ty >= y0 + len && ty <= y1;
    if (!inside && !onRun && vis && tx >= x0 && tx <= x1 && ty >= y0 - 20 && ty < y0 + len) {
      // visible but too close to the top for the body: point up at it from below (at a tag: from under the tag)
      const fy = (this.tagTip >= 0 ? this.tagBot : ty) + 6;
      if (fy + len <= y1) { ty = fy; ang = 180; inside = true; }
    }
    if (!inside && !onRun) {
      // walk from the screen centre toward the target and stop at the safe rect; the arrow turns toward it
      const cx = W / 2, cy = (y0 + y1) / 2;
      let dx = tx - cx, dy = ty - cy;
      if (!vis) { dx = -dx; dy = -dy; }
      const k = Math.min(dx > 0 ? (x1 - cx) / dx : dx < 0 ? (x0 - cx) / dx : Infinity, dy > 0 ? (y1 - cy) / dy : dy < 0 ? (y0 + len - cy) / dy : Infinity, 1);
      tx = cx + dx * k; ty = cy + dy * k;
      ang = Math.atan2(dy, dx) * 180 / Math.PI - 90;
    }
    this.arrowEdge = !inside && !onRun;
    const px = Math.round(tx), py = Math.round(ty), a = Math.round(ang);
    if (px !== this.arrowX || py !== this.arrowY || a !== this.arrowA) {
      this.arrowX = px; this.arrowY = py; this.arrowA = a;
      this.arrow.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%) rotate(${a}deg)`;
      this.arrow.classList.toggle('edge', this.arrowEdge);
    }
  }

  /** First visit: a ghost joystick with a hand (touch) or WASD keys (desktop) until the player moves. */
  private updateGhost(o: EmpireUIOpts, want: boolean): void {
    const on = want && !o.stick.on;
    if (on !== this.ghostOn) {
      this.ghostOn = on;
      this.ghost.classList.toggle('gone', !on);
      this.ghost.classList.toggle('keys', !o.touch);
    }
    if (!on || o.touch) return;
    // desktop: the WASD keys stand just left of the player (never on him), the joystick ghost sits where thumbs go
    const pp = o.playerPos();
    o.project(pp.x, 0.9, pp.z, this.a);
    if (this.a.on) this.ghost.style.transform = `translate(${Math.round(this.a.x - 110)}px, ${Math.round(this.a.y)}px) translate(-100%, -50%)`;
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
