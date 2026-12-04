// Burger Town HUD (DOM): district strip (top-left), world-space pad tags (constant size, projected every frame),
// locked-district tags, the Play stop tag, the Play button (with the next level), the floating joystick, the
// first-visit hint, the district-open banner, the BUILT! ribbon and the coin trickle from the money pill to a
// draining pad. Money + $/min stay on the main HUD (UI.ts, top-right). Styles: style.css `town-*`.

import type { BusinessId } from '../config/economy';
import { DISTRICTS, PLOTS, type DistrictId } from '../config/town';
import type { PadView } from '../game/TownScene';
import type { StickView } from '../game/town/Controls';
import type { UiIcons } from '../render/UiIcons';
import { BUSINESS_EMOJI } from '../meta/Unlocks';
import { el, fmt } from './UI';
import { G } from './glyphs';

const COIN = '<i class="coin"></i>';
const KITCHEN_OF: Record<DistrictId, string> = { oldtown: 'classic', diner: 'diner', riverside: 'premium', docks: 'factory', skyline: 'future' };
const stars = (n: number, max: number) => Array.from({ length: max }, (_, i) => `<span${i < n ? ' class="on"' : ''}>${G.star}</span>`).join('');

export interface TownUIOpts {
  pads: () => readonly PadView[];
  project: (x: number, y: number, z: number, out: { x: number; y: number; on: boolean }) => void;
  stick: StickView;
  district: () => DistrictId;
  maxLevel: () => number;
  nextLevel: () => number;
  playStop: () => { x: number; z: number };
  fenceSign: (id: DistrictId) => { x: number; z: number } | null;
  /** Visual top of a business (y) for the MAX tag. */
  plotHeight: (id: BusinessId) => number;
  touch: boolean;
  firstVisit: boolean;
  onPlay: () => void;
}

interface Tag { el: HTMLElement; key: string; num: HTMLElement | null; bar: HTMLElement | null; x: number; y: number }
interface Coin { el: HTMLElement; t: number; x0: number; y0: number; x1: number; y1: number; on: boolean }

export class TownUI {
  private root: HTMLElement;
  private strip: HTMLElement;
  private stripKey = '';
  private tagsBox: HTMLElement;
  private padTags = new Map<BusinessId, Tag>();
  private lockTags = new Map<DistrictId, Tag>();
  private stopTag: HTMLElement;
  private play: HTMLButtonElement;
  private playLv: HTMLElement;
  private stickRing: HTMLElement;
  private stickKnob: HTMLElement;
  private hint: HTMLElement;
  private banner: HTMLElement;
  private ribbon: HTMLElement;
  private fade: HTMLElement;
  private coins: Coin[] = [];
  private coinT = 0;
  private opts: TownUIOpts | null = null;
  private anchor = { x: 0, y: 0, on: false };
  private hintT = 0;

  constructor(parent: HTMLElement, private ui3d: UiIcons) {
    this.root = el('div', 'town gone');
    this.tagsBox = el('div', 'town-tags');
    this.strip = el('div', 'town-strip');
    this.stopTag = el('div', 'town-tag town-stoptag', `${G.play}<span>PLAY</span>`);
    this.tagsBox.append(this.stopTag);
    this.play = el('button', 'btn btn-play town-play', `<span class="tp-main">${G.play}<span>PLAY</span></span><span class="tp-lv">Level <b class="num">1</b></span>`);
    this.playLv = this.play.querySelector('.tp-lv b')!;
    this.play.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.play.addEventListener('click', (e) => { e.stopPropagation(); this.opts?.onPlay(); });
    this.stickRing = el('div', 'town-stick gone');
    this.stickKnob = el('div', 'town-knob');
    this.stickRing.append(this.stickKnob);
    this.hint = el('div', 'town-hint gone');
    this.banner = el('div', 'town-banner gone');
    this.ribbon = el('div', 'town-ribbon gone', '<span>BUILT!</span>');
    this.fade = el('div', 'town-fade');
    for (let i = 0; i < 18; i++) {
      const c = el('i', 'coin town-coin');
      c.style.opacity = '0';
      this.root.append(c);
      this.coins.push({ el: c, t: 1, x0: 0, y0: 0, x1: 0, y1: 0, on: false });
    }
    this.strip.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(this.tagsBox, this.strip, this.stickRing, this.hint, this.banner, this.ribbon, this.play, this.fade);
    parent.append(this.root);
  }

  private img(name: string, size = 128): string {
    const src = this.ui3d.get(name, size);
    return src ? `<img src="${src}" alt="" draggable="false">` : '';
  }
  private bizImg(id: BusinessId): string { return this.img(`biz_${id}`) || `<span class="emo">${BUSINESS_EMOJI[id] ?? '🏪'}</span>`; }

  get isOpen(): boolean { return this.opts !== null; }

  show(opts: TownUIOpts): void {
    this.opts = opts;
    this.root.classList.remove('gone');
    this.root.classList.toggle('touch', opts.touch);
    this.stripKey = '';
    for (const t of this.padTags.values()) t.key = '';
    this.playLv.textContent = `${opts.nextLevel()}`;
    this.fade.classList.remove('in');
    void this.fade.offsetWidth;
    this.fade.classList.add('in');
    this.hintT = opts.firstVisit ? 6 : 0;
    this.hint.innerHTML = opts.touch ? `<span class="hand">${G.hand}</span><span>Drag to walk</span>` : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>or hold the mouse to walk</span><kbd>SPACE</kbd><span>play</span>';
    this.hint.classList.toggle('gone', this.hintT <= 0);
    this.banner.classList.add('gone');
    this.ribbon.classList.add('gone');
    for (const c of this.coins) { c.on = false; c.el.style.opacity = '0'; }
  }

  hide(): void {
    this.opts = null;
    this.root.classList.add('gone');
    this.stickRing.classList.add('gone');
  }

  /** "DINER BOULEVARD IS OPEN!" for the district moment. */
  districtOpen(ids: DistrictId[]): void {
    const d = DISTRICTS.find((x) => x.id === ids[ids.length - 1])!;
    const plots = (Object.keys(PLOTS) as BusinessId[]).filter((b) => PLOTS[b].district === d.id).length;
    this.banner.innerHTML = `<div class="tb-title">${d.name} is open!</div><div class="tb-sub">New district · ${plots} new plot${plots > 1 ? 's' : ''}</div>`;
    this.banner.classList.remove('gone');
    this.banner.style.setProperty('--acc', d.accent);
    this.banner.animate([{ transform: 'translate(-50%, -30px) scale(.8)', opacity: 0 }, { transform: 'translate(-50%, 0) scale(1.05)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.85 }, { transform: 'translate(-50%, -10px)', opacity: 0 }], { duration: 2600, easing: 'ease-out', fill: 'forwards' });
  }

  built(): void {
    this.ribbon.classList.remove('gone');
    this.ribbon.animate([{ transform: 'translate(-50%, 0) scale(.4)', opacity: 0 }, { transform: 'translate(-50%, 0) scale(1.12)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%, -12px) scale(1)', opacity: 0 }], { duration: 1100, easing: 'ease-out', fill: 'forwards' });
  }

  /** One coin from the money pill to a pad (drain feedback); throttled to ~14/s by the caller's frame rate. */
  private coinTo(x: number, y: number): void {
    const pill = document.querySelector('.hud-top .money');
    if (!pill) return;
    const r = pill.getBoundingClientRect();
    const c = this.coins.find((k) => !k.on);
    if (!c) return;
    c.on = true; c.t = 0;
    c.x0 = r.left + 18; c.y0 = r.top + r.height / 2;
    c.x1 = x + (Math.random() - 0.5) * 24; c.y1 = y + (Math.random() - 0.5) * 10;
  }

  update(dt: number): void {
    const o = this.opts;
    if (!o) return;
    const pads = o.pads();
    this.updateStrip(o, pads);
    const W = window.innerWidth, H = window.innerHeight;
    const topMin = 92, botMax = H - (o.touch ? 150 : 110);
    let flowing: PadView | null = null;
    for (const p of pads) {
      if (p.flowing) flowing = p;
      let t = this.padTags.get(p.id);
      if (!t) {
        t = { el: el('div', 'town-tag'), key: '', num: null, bar: null, x: -1, y: -1 };
        this.tagsBox.append(t.el);
        this.padTags.set(p.id, t);
      }
      const i = p.info;
      const max = p.state === 'max';
      o.project(p.x, max ? o.plotHeight(p.id) + 0.8 : 2.5, max ? p.z - 4 : p.z, this.anchor);
      const vis = this.anchor.on && this.anchor.x > -120 && this.anchor.x < W + 120 && this.anchor.y > -80 && this.anchor.y < H + 80;
      t.el.classList.toggle('gone', !vis);
      if (!vis) continue;
      const key = `${p.state}|${i.stage}|${p.inside && !p.rearm ? 1 : 0}|${p.draining ? 1 : 0}|${i.deposit > 0 ? 1 : 0}`;
      if (key !== t.key) {
        t.key = key;
        t.el.className = `town-tag pad-${p.state}${p.draining ? ' draining' : ''}${p.inside && !p.rearm && p.state !== 'locked' ? ' on' : ''}`;
        if (p.state === 'locked') {
          t.el.innerHTML = `${G.lock}<span class="num">Level ${i.unlockLevel}</span>`;
          t.num = null; t.bar = null;
        } else if (max) {
          t.el.innerHTML = `${this.bizImg(p.id)}<span class="tt-body"><span class="tt-stars">${stars(i.stage, i.maxStage)}</span><span class="tt-max">MAX · <b class="num">$${fmt(i.incomePerMin)}/min</b></span></span>`;
          t.num = null; t.bar = null;
        } else {
          const cap = i.deposit > 0 ? '<span class="tt-cap">Remaining</span>' : `<span class="tt-stars">${stars(i.stage, i.maxStage)}</span>`;
          t.el.innerHTML = `${this.bizImg(p.id)}<span class="tt-body">${cap}<span class="tt-price">${COIN}<b class="num"></b></span>${i.deposit > 0 || p.draining ? '<span class="tt-bar"><i></i></span>' : ''}</span>`;
          t.num = t.el.querySelector('.tt-price b');
          t.bar = t.el.querySelector('.tt-bar i');
        }
      }
      if (t.num) t.num.textContent = fmt(i.remaining ?? 0);
      if (t.bar && i.nextCost) t.bar.style.setProperty('--p', `${((i.deposit / i.nextCost) * 100).toFixed(1)}%`);
      const x = Math.round(this.anchor.x), y = Math.round(Math.max(topMin, Math.min(botMax, this.anchor.y)) - (p.inside ? 18 : 0));
      if (x !== t.x || y !== t.y) { t.x = x; t.y = y; t.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`; }
    }
    // locked districts: one tag above the barrier sign
    for (const d of DISTRICTS) {
      if (d.openLevel <= o.maxLevel()) { this.lockTags.get(d.id)?.el.classList.add('gone'); continue; }
      const s = o.fenceSign(d.id);
      if (!s) continue;
      let t = this.lockTags.get(d.id);
      if (!t) {
        t = { el: el('div', 'town-tag pad-locked district', `${G.lock}<span>${d.name}</span><b class="num">Lv ${d.openLevel}</b>`), key: '', num: null, bar: null, x: -1, y: -1 };
        this.tagsBox.append(t.el);
        this.lockTags.set(d.id, t);
      }
      o.project(s.x, 4.2, s.z, this.anchor);
      const vis = this.anchor.on && this.anchor.x > -100 && this.anchor.x < W + 100 && this.anchor.y > topMin - 40 && this.anchor.y < H;
      t.el.classList.toggle('gone', !vis);
      if (vis) t.el.style.transform = `translate(${Math.round(this.anchor.x)}px, ${Math.round(Math.max(topMin, this.anchor.y))}px) translate(-50%, -100%)`;
    }
    // Play stop tag
    const ps = o.playStop();
    o.project(ps.x, 1.6, ps.z, this.anchor);
    const sv = this.anchor.on && this.anchor.y > topMin && this.anchor.y < H;
    this.stopTag.classList.toggle('gone', !sv);
    if (sv) this.stopTag.style.transform = `translate(${Math.round(this.anchor.x)}px, ${Math.round(this.anchor.y)}px) translate(-50%, -100%)`;
    // joystick
    const st = o.stick;
    this.stickRing.classList.toggle('gone', !st.on);
    if (st.on) {
      this.stickRing.style.transform = `translate(${st.ox}px, ${st.oy}px) translate(-50%, -50%)`;
      const dx = st.kx - st.ox, dy = st.ky - st.oy, d = Math.hypot(dx, dy), lim = 46;
      const k = d > lim ? lim / d : 1;
      this.stickKnob.style.transform = `translate(${dx * k}px, ${dy * k}px) translate(-50%, -50%)`;
      if (this.hintT > 0) this.hintT = Math.min(this.hintT, 0.8);
    }
    if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) this.hint.classList.add('gone'); }
    // coin trickle into the draining pad
    if (flowing) {
      this.coinT -= dt;
      if (this.coinT <= 0) {
        this.coinT = 1 / 14;
        o.project(flowing.x, 0.3, flowing.z, this.anchor);
        if (this.anchor.on) this.coinTo(this.anchor.x, this.anchor.y);
      }
    }
    for (const c of this.coins) {
      if (!c.on) continue;
      c.t += dt / 0.45;
      if (c.t >= 1) { c.on = false; c.el.style.opacity = '0'; continue; }
      const k = c.t, e = k * k;
      const x = c.x0 + (c.x1 - c.x0) * k, y = c.y0 + (c.y1 - c.y0) * e - Math.sin(k * Math.PI) * 40;
      c.el.style.opacity = `${k < 0.85 ? 1 : (1 - k) / 0.15}`;
      c.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${(1 - k * 0.45).toFixed(3)})`;
    }
  }

  private updateStrip(o: TownUIOpts, pads: readonly PadView[]): void {
    const did = o.district();
    const d = DISTRICTS.find((x) => x.id === did)!;
    let built = 0, total = 0;
    for (const p of pads) if (PLOTS[p.id].district === did) { total++; if (p.info.stage > 0) built++; }
    const lv = o.maxLevel();
    let next: (typeof DISTRICTS)[number] | null = null;
    for (const x of DISTRICTS) if (x.openLevel > lv && (!next || x.openLevel < next.openLevel)) next = x;
    const key = `${did}|${built}|${total}|${next?.id ?? ''}|${lv >= d.openLevel}`;
    if (key === this.stripKey) return;
    this.stripKey = key;
    const dots = DISTRICTS.map((x) => `<i class="${x.openLevel <= lv ? 'on' : ''}${x.id === did ? ' cur' : ''}"></i>`).join('');
    this.strip.innerHTML = `<span class="ts-ic">${this.img(`k_${KITCHEN_OF[did]}`)}</span><span class="ts-body"><span class="ts-row"><b class="ts-name">${d.name}</b><span class="ts-built num">${built}/${total}</span></span>` +
      (next ? `<span class="ts-next">${G.lock}<span>${next.name}</span><b class="num">Lv ${next.openLevel}</b></span>` : '<span class="ts-next done">Every district open</span>') +
      `<span class="ts-dots">${dots}</span></span>`;
  }
}
