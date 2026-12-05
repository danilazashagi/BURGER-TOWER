// Burger Plaza HUD (DOM): zone strip (top-left), world-space pad tags (constant size, projected every frame: a
// business badge over a price plate sitting on the pad, the price counts down smoothly while paying), MAX tags over
// finished businesses, lock tags at the gate of each closed zone, the Play stop tag, the Play button (with the next
// level), the floating joystick, the first-visit hint, the "NEW ZONE!" banner and the BUILT ribbon. The coins are
// 3D (TownScene `PadCoins`). Money + $/min stay on the main HUD (UI.ts, top-right). Styles: style.css `town-*`.

import type { BusinessId } from '../config/economy';
import { BUSINESSES } from '../config/economy';
import { ZONES, type ZoneId } from '../config/town';
import type { PadView } from '../game/TownScene';
import type { StickView } from '../game/town/Controls';
import type { UiIcons } from '../render/UiIcons';
import { el, fmt } from './UI';
import { G } from './glyphs';

const COIN = '<i class="coin"></i>';
const stars = (n: number, max: number) => Array.from({ length: max }, (_, i) => `<span${i < n ? ' class="on"' : ''}>${G.star}</span>`).join('');

export interface TownUIOpts {
  pads: () => readonly PadView[];
  project: (x: number, y: number, z: number, out: { x: number; y: number; on: boolean }) => void;
  stick: StickView;
  zone: () => ZoneId;
  maxLevel: () => number;
  nextLevel: () => number;
  playStop: () => { x: number; z: number };
  /** Gate of a closed zone, y = the lock tag height (null = none). */
  zoneBoard: (id: ZoneId) => { x: number; y: number; z: number } | null;
  /** Visual top of a business (y) for the MAX tag. */
  plotHeight: (id: BusinessId) => number;
  touch: boolean;
  firstVisit: boolean;
  onPlay: () => void;
}

/** `sl` = eased 0..1 "player on the pad" (plate slides to the pad's front edge and grows); `sc` = applied scale. */
interface Tag { el: HTMLElement; key: string; num: HTMLElement | null; bar: HTMLElement | null; x: number; y: number; shown: number; text: string; sl: number; sc: number }

export class TownUI {
  private root: HTMLElement;
  private strip: HTMLElement;
  private stripKey = '';
  private tagsBox: HTMLElement;
  private padTags = new Map<BusinessId, Tag>();
  private lockTags = new Map<ZoneId, Tag>();
  private stopTag: HTMLElement;
  private play: HTMLButtonElement;
  private playLv: HTMLElement;
  private stickRing: HTMLElement;
  private stickKnob: HTMLElement;
  private hint: HTMLElement;
  private banner: HTMLElement;
  private ribbon: HTMLElement;
  private fade: HTMLElement;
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
    this.strip.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(this.tagsBox, this.strip, this.stickRing, this.hint, this.banner, this.ribbon, this.play, this.fade);
    parent.append(this.root);
  }

  private img(name: string, size = 128): string {
    const src = this.ui3d.get(name, size);
    return src ? `<img src="${src}" alt="" draggable="false">` : '';
  }
  /** The business's 3D icon (GLB-made once its model applies); the generic plaza icon until it is rendered. */
  private bizImg(id: BusinessId): string {
    const n = `biz_${id}`;
    return (this.ui3d.ready(n, 128) ? this.img(n) : '') || this.img('ui_empire');
  }

  get isOpen(): boolean { return this.opts !== null; }

  show(opts: TownUIOpts): void {
    this.opts = opts;
    this.root.classList.remove('gone');
    this.root.classList.toggle('touch', opts.touch);
    this.stripKey = '';
    for (const t of this.padTags.values()) { t.key = ''; t.shown = -1; }
    this.ui3d.warm(BUSINESSES.map((b) => `biz_${b.id}`), 128);
    this.playLv.textContent = `${opts.nextLevel()}`;
    this.fade.classList.remove('in');
    void this.fade.offsetWidth;
    this.fade.classList.add('in');
    this.hintT = opts.firstVisit ? 6 : 0;
    this.hint.innerHTML = opts.touch ? `<span class="hand">${G.hand}</span><span>Drag to walk · stand on a pad to build</span>` : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>walk · stand on a pad to build</span><kbd>SPACE</kbd><span>play</span>';
    this.hint.classList.toggle('gone', this.hintT <= 0);
    this.banner.classList.add('gone');
    this.ribbon.classList.add('gone');
  }

  hide(): void {
    this.opts = null;
    this.root.classList.add('gone');
    this.stickRing.classList.add('gone');
  }

  /** "NEW ZONE! <name>" for the zone opening moment. */
  zoneOpen(ids: readonly ZoneId[]): void {
    const z = ZONES.find((x) => x.id === ids[ids.length - 1]);
    if (!z) return;
    const n = BUSINESSES.filter((b) => b.zone === z.id).length;
    this.banner.innerHTML = `<div class="tb-kick">NEW ZONE!</div><div class="tb-title">${z.name}</div><div class="tb-sub">${n} new businesses to build</div>`;
    this.banner.classList.remove('gone');
    this.banner.style.setProperty('--acc', z.theme.accent);
    this.banner.animate([{ transform: 'translate(-50%, -30px) scale(.8)', opacity: 0 }, { transform: 'translate(-50%, 0) scale(1.06)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.85 }, { transform: 'translate(-50%, -10px)', opacity: 0 }], { duration: 3000, easing: 'ease-out', fill: 'forwards' });
  }

  /** Hides the zone banner at once (moment skipped). */
  zoneBannerOff(): void { this.banner.getAnimations().forEach((a) => a.finish()); }

  built(): void {
    this.ribbon.classList.remove('gone');
    this.ribbon.animate([{ transform: 'translate(-50%, 0) scale(.4)', opacity: 0 }, { transform: 'translate(-50%, 0) scale(1.12)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%, -12px) scale(1)', opacity: 0 }], { duration: 1100, easing: 'ease-out', fill: 'forwards' });
  }

  update(dt: number): void {
    const o = this.opts;
    if (!o) return;
    const pads = o.pads();
    this.updateStrip(o, pads);
    const W = window.innerWidth, H = window.innerHeight;
    const topMin = 92, botMax = H - (o.touch ? 150 : 110);
    const ease = 1 - Math.exp(-dt * 10);
    const slideK = 1 - Math.exp(-dt * 11);
    for (const p of pads) {
      let t = this.padTags.get(p.id);
      if (!t) {
        t = { el: el('div', 'town-tag'), key: '', num: null, bar: null, x: -1, y: -1, shown: -1, text: '', sl: p.inside ? 1 : 0, sc: -1 };
        this.tagsBox.append(t.el);
        this.padTags.set(p.id, t);
      }
      const i = p.info;
      const max = p.state === 'max';
      // price plate on the pad centre; the MAX tag over the business roof
      if (max) o.project(p.x, o.plotHeight(p.id) + 0.6, p.z - p.d * 0.5 - (p.big ? 3.2 : 1.6), this.anchor);
      // the plate sits on the pad's front half; while the player stands on it, it slides (eased) to the front edge so
      // the character stays visible, and grows a little
      else {
        t.sl += ((p.inside ? 1 : 0) - t.sl) * slideK;
        if (Math.abs(t.sl - (p.inside ? 1 : 0)) < 0.002) t.sl = p.inside ? 1 : 0;
        const sl = t.sl * t.sl * (3 - 2 * t.sl);
        o.project(p.x, 0.1, p.z + p.d * 0.18 + (p.d * 0.32 + 0.55) * sl, this.anchor);
      }
      const vis = this.anchor.on && this.anchor.x > -120 && this.anchor.x < W + 120 && this.anchor.y > 40 && this.anchor.y < H + 60;
      t.el.classList.toggle('gone', !vis);
      if (!vis) continue;
      const on = p.inside && !p.rearm && p.state !== 'locked';
      const key = `${p.state}|${i.stage}|${on ? 1 : 0}|${p.draining ? 1 : 0}|${i.deposit > 0 ? 1 : 0}|${p.big ? 1 : 0}|${this.ui3d.version}|${this.ui3d.ready(`biz_${p.id}`, 128) ? 1 : 0}`;
      if (key !== t.key) {
        t.key = key;
        t.el.className = `town-tag pad pad-${p.state}${p.big ? ' big' : ''}${p.draining ? ' draining' : ''}${on ? ' on' : ''}`;
        if (p.state === 'locked') {
          t.el.innerHTML = `<span class="tt-badge dim">${this.bizImg(p.id)}</span><span class="tt-plate">${G.lock}<span class="num">Level ${i.unlockLevel}</span></span>`;
          t.num = null; t.bar = null;
        } else if (max) {
          t.el.className = 'town-tag pad-max';
          t.el.innerHTML = `<span class="tt-body"><span class="tt-stars">${stars(i.stage, i.maxStage)}</span><span class="tt-max">MAX · <b class="num">$${fmt(i.incomePerMin)}/min</b></span></span>`;
          t.num = null; t.bar = null;
        } else {
          const cap = i.deposit > 0 || p.draining ? '<span class="tt-cap">LEFT</span>' : i.stage > 0 ? `<span class="tt-stars">${stars(i.stage, i.maxStage)}</span>` : '';
          t.el.innerHTML = `<span class="tt-badge">${this.bizImg(p.id)}</span><span class="tt-plate">${COIN}<b class="num"></b>${cap}</span><span class="tt-bar"><i></i></span>`;
          t.num = t.el.querySelector('.tt-plate b');
          t.bar = t.el.querySelector('.tt-bar i');
          t.text = '';
        }
      }
      if (t.num) {
        const target = i.remaining ?? 0;
        t.shown = t.shown < 0 || !p.draining ? target : t.shown + (target - t.shown) * ease;
        if (Math.abs(t.shown - target) < 0.5) t.shown = target;
        const txt = fmt(Math.round(t.shown));
        if (txt !== t.text) { t.text = txt; t.num.textContent = txt; }
      }
      if (t.bar && i.nextCost) t.bar.style.setProperty('--p', `${((i.deposit / i.nextCost) * 100).toFixed(1)}%`);
      const x = Math.round(this.anchor.x), y = Math.round(Math.max(topMin, Math.min(botMax, this.anchor.y)));
      const sc = max ? 1 : Math.round((1 + 0.08 * t.sl) * 200) / 200;
      if (x !== t.x || y !== t.y || sc !== t.sc) {
        t.x = x; t.y = y; t.sc = sc;
        t.el.style.transform = max ? `translate(${x}px, ${y}px) translate(-50%, -100%)` : `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${sc})`;
      }
    }
    // closed zones: one tag at the gate
    const lv = o.maxLevel();
    for (const z of ZONES) {
      if (z.openLevel <= lv) { this.lockTags.get(z.id)?.el.classList.add('gone'); continue; }
      const s = o.zoneBoard(z.id);
      if (!s) continue;
      let t = this.lockTags.get(z.id);
      if (!t) {
        t = { el: el('div', 'town-tag pad-locked district', `${G.lock}<span>${z.name}</span><b class="num">Lv ${z.openLevel}</b>`), key: '', num: null, bar: null, x: -1, y: -1, shown: 0, text: '', sl: 0, sc: 1 };
        t.el.style.setProperty('--acc', z.theme.accent);
        this.tagsBox.append(t.el);
        this.lockTags.set(z.id, t);
      }
      o.project(s.x, s.y, s.z, this.anchor);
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
  }

  private updateStrip(o: TownUIOpts, pads: readonly PadView[]): void {
    const zid = o.zone();
    const z = ZONES.find((x) => x.id === zid)!;
    let built = 0, total = 0;
    for (const p of pads) if (p.zone === zid) { total++; if (p.info.stage > 0) built++; }
    const lv = o.maxLevel();
    let next: (typeof ZONES)[number] | null = null;
    for (const x of ZONES) if (x.openLevel > lv && (!next || x.openLevel < next.openLevel)) next = x;
    const key = `${zid}|${built}|${total}|${next?.id ?? ''}`;
    if (key === this.stripKey) return;
    this.stripKey = key;
    const dots = ZONES.map((x) => `<i class="${x.openLevel <= lv ? 'on' : ''}${x.id === zid ? ' cur' : ''}"></i>`).join('');
    this.strip.style.setProperty('--acc', z.theme.accent);
    this.strip.innerHTML = `<span class="ts-ic">${this.img(z.icon)}</span><span class="ts-body"><span class="ts-row"><b class="ts-name">${z.name}</b><span class="ts-built num">${built}/${total}</span></span>` +
      (next ? `<span class="ts-next">${G.lock}<span>${next.name}</span><b class="num">Lv ${next.openLevel}</b></span>` : '<span class="ts-next done">Every zone open</span>') +
      `<span class="ts-dots">${dots}</span></span>`;
  }
}
