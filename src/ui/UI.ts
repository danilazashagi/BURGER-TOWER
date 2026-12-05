// DOM overlay: HUD, toasts, floating texts, ready menu (Play + next goal), pause,
// results + upgrades, modals (offline claim, unlock popups, level select, settings).
// The Burger Town HUD lives in TownUI. Visual system: style.css; object icons: render/UiIcons.ts
// (3D renders) + render/Icons.ts (ingredient renders); chrome glyphs: glyphs.ts (SVG).

import './style.css';
import { RECIPES } from '../config/recipes';
import { FEEL } from '../config/feel';
import { FALLBACK_VARIANT, variantFor, type ExtVariant, type Kind } from '../config/ingredients';
import { KITCHENS } from '../config/content';
import { MILESTONES, ENDLESS } from '../config/progression';
import type { BusinessId, UpgradeIdV2 } from '../config/economy';
import { CAM_PRESETS, type CamPreset } from '../config/camera';
import { kitchenMenuMultiplier, type UpgradeInfo } from '../meta/Economy';
import type { NextGoal } from '../meta/Empire';
import { allUnlocks, type UnlockEntry } from '../meta/Unlocks';
import type { SfxId } from '../audio/Audio';
import { UI_ICON_FOR, UiIcons } from '../render/UiIcons';
import { G } from './glyphs';
import { FpsMeter } from './FpsMeter';

export type Icons = Record<string, string>;

export interface ResultRow {
  label: string;
  value: string;
  neg?: boolean;
  /** Row icon key: burger | recipe | cooked | tower | mult | protect | milestone | boss | kitchen:<id>. */
  icon?: string;
  /** Small muted count after the label (e.g. layers). */
  count?: number;
  /** Long detail (tooltip only, keeps the row one line). */
  detail?: string;
}
export interface ResultData {
  rows: ResultRow[];
  total: number;
}

/** One audio channel setting: mute flag + slider volume 0..1. */
export interface VolumeSetting { on: boolean; volume: number }

const UPGRADE_ICON: Record<UpgradeIdV2, string> = {
  startIngredients: 'up_start', burgerValue: 'up_value', multiplier: 'up_mult', protection: 'up_protect', businessIncome: 'up_income',
};

/** Card text for an upgrade effect value (Economy.effectAt). */
function effectText(id: UpgradeIdV2, v: number): string {
  switch (id) {
    case 'startIngredients': return `+${v}`;
    case 'burgerValue': return `x${v.toFixed(2)}`;
    case 'multiplier': return `${Math.round(v * 100)}%`;
    case 'protection': return v > 0 ? `-${Math.round(v * 100)}%` : '0%';
    case 'businessIncome': return `+${Math.round((v - 1) * 100)}%`;
  }
}

const KIND_LABEL: Record<UnlockEntry['kind'], string> = {
  kitchen: 'New Kitchen', business: 'New Business', ingredient: 'New Ingredient', station: 'New Station', hazard: 'New Obstacle', upgrade: 'New Upgrade',
};

/** Kitchen theme colors (tabs, level pill, NEW KITCHEN). */
export const KITCHEN_THEME: Record<string, [string, string, string]> = {
  classic: ['#ff9150', '#f2542d', '#b2381a'],
  diner: ['#3fd8d0', '#12a59f', '#0b7671'],
  premium: ['#e6b85e', '#b8862c', '#7d5a16'],
  factory: ['#ffcf3a', '#f0a000', '#a86c00'],
  future: ['#9a85ff', '#5b3cf0', '#3a22a8'],
  endless: ['#ff7ad9', '#c43ad2', '#82208e'],
};
const KITCHEN_SHORT: Record<string, string> = { classic: 'Classic', diner: 'Diner', premium: 'Premium', factory: 'Factory', future: 'Future', endless: 'Endless' };

export function fmtTime(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** Compact money: 1,240 · 12.4K · 124K · 1.24M · 12.4M · 1.24B (3 significant digits from 10K, no trailing zeros). */
export const fmt = (n: number): string => {
  const a = Math.abs(n);
  if (a < 10000) return Math.round(n).toLocaleString('en-US');
  const units: Array<[number, string]> = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [u, s] of units) {
    if (a >= u) {
      const v = n / u;
      const d = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
      return `${(Math.floor(v * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, '')}${s}`;
    }
  }
  return `${Math.round(n)}`;
};

export interface ResultsOpts {
  data: ResultData;
  money: () => number;
  upgrades: () => UpgradeInfo[];
  goal: () => NextGoal | null;
  onBuy: (id: UpgradeIdV2) => boolean;
  onNext: () => void;
  /** Opens Burger Town (spawn at the Play stop / last position). */
  onTown: () => void;
  /** BUILD on the next-goal strip: opens the town next to that business's pad. */
  onBuild: (id: BusinessId) => void;
  onLevels: () => void;
  onTotalShown: (x: number, y: number) => void;
}

export interface LevelSelectOpts {
  /** 0-based level index the player continues from (save.data.level). */
  current: number;
  /** 1-based highest level reached. */
  maxReached: number;
  onPick: (index: number) => void;
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
const COIN = '<i class="coin"></i>';
const EMOJI_RE = /\p{Extended_Pictographic}[️‍\p{Extended_Pictographic}]*\s*/gu;

export class UI {
  private root: HTMLElement;
  private levelPill: HTMLElement;
  private levelImg: HTMLImageElement;
  private levelNum: HTMLElement;
  private progFill: HTMLElement;
  private progSlide: HTMLElement;
  private progMarks: HTMLElement;
  private marks: Array<{ f: number; el: HTMLElement; passed: boolean }> = [];
  private lastProg = -1;
  private moneyText: HTMLElement;
  private moneyBox: HTMLElement;
  private rateBox: HTMLElement;
  private rateText: HTMLElement;
  private shownRate = -1;
  private valueBox: HTMLElement;
  private valueText: HTMLElement;
  private multText: HTMLElement;
  private toasts: HTMLElement;
  private feed: HTMLElement;
  private hint: HTMLElement;
  private hintText: HTMLElement;
  private floats: HTMLElement[] = [];
  /** TALL mode finish readout ("137 LAYERS!"), counted up in updateFloats. */
  private readout: HTMLElement | null = null;
  private readoutNum: HTMLElement | null = null;
  private readoutState = { n: 0, t: -1, time: 0.8 };
  private floatIdx = 0;
  private floatState: Array<{ x: number; y: number; t: number; life: number; vy: number; active: boolean; pop: boolean }> = [];
  /** prefers-reduced-motion: UI juice (pops, sparks, glows) is skipped. */
  private readonly reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Pooled DOM sparks for purchase bursts (created lazily once). */
  private sparks: HTMLElement[] = [];
  private sparkIdx = 0;
  private overlay: HTMLElement | null = null;
  private hudEls: HTMLElement[] = [];
  /** Money as displayed (counts up smoothly toward targetMoney - pendingMoney). */
  private shownMoney = 0;
  private shownText = '';
  /** True balance (already saved). */
  private targetMoney = 0;
  /** Part of the balance still flying as coins; not shown until each coin arrives. */
  private pendingMoney = 0;
  private pendingAge = 0;
  private vignette: HTMLElement;
  private shieldFx: HTMLElement;
  private moneyTickEl: HTMLElement;
  private menu: HTMLElement;
  private townBadge: HTMLElement;
  private pauseBtn!: HTMLElement;
  private readyBar: HTMLElement;
  private readyGoal: HTMLButtonElement;
  private readyGoalData: NextGoal | null = null;
  private topEl: HTMLElement;
  private modal: HTMLElement | null = null;
  private modalQueue: Array<() => HTMLElement> = [];
  onPause: (() => void) | null = null;
  /** Ready-screen menu buttons. */
  onMenu: ((item: 'town' | 'levels' | 'settings') => void) | null = null;
  /** BUILD on the ready screen's next-goal strip. */
  onBuild: ((id: BusinessId) => void) | null = null;
  /** Ready-screen Play button (same as the first drag). */
  onPlay: (() => void) | null = null;
  /** UI sound hook (clicks, panel open/close, errors). */
  onSfx: ((id: SfxId) => void) | null = null;
  /** Passive income $/min for the HUD rate pill (0 hides it). */
  incomeRate: (() => number) | null = null;

  constructor(private icons: Icons, private ui3d: UiIcons) {
    this.root = document.getElementById('ui')!;
    const coin = ui3d.get('coin');
    if (coin) document.documentElement.style.setProperty('--img-coin', `url("${coin}")`);
    else this.root.classList.add('no-icons');

    // ---- top bar: pause (left), money + $/min (right)
    const top = el('div', 'hud-top');
    this.topEl = top;
    const pause = el('button', 'ibtn ibtn-blue pause-btn', G.pause);
    pause.setAttribute('aria-label', 'Pause');
    this.pauseBtn = pause;
    pause.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.onPause?.(); });
    this.moneyBox = el('div', 'pill money', `${COIN}<span class="num"></span>`);
    this.moneyText = this.moneyBox.querySelector('.num')!;
    this.rateBox = el('div', 'pill rate gone', `${G.up}<span class="num"></span>`);
    this.rateText = this.rateBox.querySelector('.num')!;
    this.moneyTickEl = el('div', 'money-tick ol num');
    const moneyWrap = el('div', 'money-wrap');
    moneyWrap.append(this.moneyBox, this.rateBox, this.moneyTickEl);
    top.append(pause, moneyWrap);

    // ---- center: level pill + progress bar
    const center = el('div', 'hud-center');
    this.levelPill = el('div', 'pill lvl-pill', '<img alt=""><span class="lv-word">LEVEL</span><b class="num">1</b>');
    this.levelImg = this.levelPill.querySelector('img')!;
    this.levelNum = this.levelPill.querySelector('b')!;
    const prog = el('div', 'prog', `<div class="prog-fill"></div><div class="prog-marks"></div><div class="prog-runner"><div class="prog-slide"><div class="prog-head"></div></div></div><div class="prog-goal">${G.flag}</div>`);
    this.progFill = prog.querySelector('.prog-fill')!;
    this.progMarks = prog.querySelector('.prog-marks')!;
    this.progSlide = prog.querySelector('.prog-slide')!;
    this.progSlide.style.cssText = 'position:absolute;inset:0;';
    const head = prog.querySelector('.prog-head') as HTMLElement;
    if (icons.burger) head.style.backgroundImage = `url("${icons.burger}")`;
    center.append(this.levelPill, prog);

    // ---- bottom: burger value (+ multiplier)
    this.valueBox = el('div', 'pill value', `${COIN}<span class="v num">0</span><span class="mult"></span>`);
    this.valueText = this.valueBox.querySelector('.v')!;
    this.multText = this.valueBox.querySelector('.mult')!;

    this.toasts = el('div', 'toasts');
    this.feed = el('div', 'feed');
    this.hint = el('div', 'hint hidden', `<div class="track"><div class="bar"></div><div class="hand">${G.hand}</div></div><div class="txt">Drag to Move</div>`);
    this.hintText = this.hint.querySelector('.txt')!;
    this.vignette = el('div', 'vignette');
    this.shieldFx = el('div', 'shieldfx', this.img('up_protect'));

    // ---- ready menu: side buttons + bottom bar (next goal + Play)
    this.menu = el('div', 'menu-side');
    const items: Array<['town' | 'levels' | 'settings', string, string]> = [['town', 'ui_empire', 'Town'], ['levels', 'ui_levels', 'Levels'], ['settings', 'ui_settings', 'Settings']];
    for (const [id, icon, label] of items) {
      const b = el('button', `menu-btn m-${id}`, `${this.img(icon)}<span>${label}</span>`);
      b.setAttribute('aria-label', label);
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); this.onMenu?.(id); });
      this.menu.append(b);
    }
    this.townBadge = el('span', 'badge gone', '!');
    this.menu.querySelector('.m-town')!.append(this.townBadge, el('span', 'm-lock gone', G.lock));
    this.readyBar = el('div', 'ready-bar');
    this.readyGoal = el('button', 'goal gone');
    this.readyGoal.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.readyGoal.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = this.readyGoalData;
      if (g && (g.kind === 'business' || g.kind === 'stage') && g.businessId) this.onBuild?.(g.businessId);
    });
    const play = el('button', 'btn btn-play', `${G.play}<span>PLAY</span>`);
    play.addEventListener('pointerdown', (e) => e.stopPropagation());
    play.addEventListener('click', (e) => { e.stopPropagation(); this.onPlay?.(); });
    this.readyBar.append(this.readyGoal, play);

    this.root.append(this.vignette, this.shieldFx, top, center, this.valueBox, this.toasts, this.feed, this.hint, this.menu, this.readyBar);
    new FpsMeter(this.root); // dev readout under the pause button (DEBUG_UI.fps / ?fps=0)
    this.hudEls = [center, this.valueBox, pause, this.toasts, this.feed]; // toasts + recipe feed too: a tip fired just before the line must not sit over the hero shot
    for (let i = 0; i < 24; i++) {
      const f = el('div', 'float');
      f.style.opacity = '0';
      this.root.append(f);
      this.floats.push(f);
      this.floatState.push({ x: 0, y: 0, t: 0, life: 1, vy: 0, active: false, pop: false });
    }
    // render the remaining 3D icons in idle slices so no screen hitches when it first opens
    ui3d.warm(UiIcons.names());
  }

  // ------------------------------------------------------------ icons
  /** <img> for a 3D UI icon (UiIcons) or an ingredient render (Icons); '' if unknown. */
  private img(name: string, cls = '', size = 192): string {
    const src = this.iconSrc(name, size);
    return src ? `<img${cls ? ` class="${cls}"` : ''} src="${src}" alt="" draggable="false">` : '';
  }
  private iconSrc(name: string, size = 192): string {
    if (!name) return '';
    if (this.ui3d.has(name)) return this.ui3d.get(name, size);
    return this.icons[name] ?? this.icons[FALLBACK_VARIANT[name as ExtVariant]?.base ?? ''] ?? '';
  }
  /** Icon name for a tip key / station / hazard / ingredient key ("i:onion"). */
  private keyIcon(key: string | undefined): string {
    if (!key) return '';
    if (UI_ICON_FOR[key]) return UI_ICON_FOR[key];
    if (key.startsWith('i:')) {
      try { return variantFor(key.slice(2) as Kind, 1); } catch { return ''; }
    }
    return key;
  }
  /** Pre-renders the 3D icons of the given tip keys (level load), so toastTip() mid-run is a cache hit. */
  /** Moves this level's first-time tip icons to the front of the idle warm-up queue (rendered while the
   *  "Drag to Start" screen is idle, not synchronously in loadLevel and not mid-run). */
  prepareTipIcons(keys: string[]): void {
    const names: string[] = [];
    for (const k of keys) {
      const n = this.keyIcon(k);
      if (n && this.ui3d.has(n) && !this.ui3d.ready(n, 128)) names.push(n);
    }
    if (names.length) this.ui3d.warm(names, 128, true);
  }
  private unlockIcon(u: UnlockEntry): string {
    const id = u.id.slice(2);
    switch (u.kind) {
      case 'kitchen': return `k_${id}`;
      case 'business': return `biz_${id}`;
      case 'ingredient': return u.variant ?? '';
      case 'upgrade': return id === 'protection' ? 'up_protect' : id === 'businessIncome' ? 'up_income' : 'up_value';
      default: return UI_ICON_FOR[id] ?? '';
    }
  }
  private unlockImg(u: UnlockEntry, size = 192): string {
    return this.img(this.unlockIcon(u), '', size) || `<span class="emo">${u.emoji}</span>`;
  }

  // ------------------------------------------------------------ HUD
  setHudVisible(v: boolean): void {
    for (const e of this.hudEls) e.classList.toggle('hidden', !v);
  }
  /** Whole top bar incl. money. */
  setTopVisible(v: boolean): void { this.topEl.classList.toggle('gone', !v); }
  /** Pause button (hidden in Burger Town, which keeps only money + $/min on top). */
  setPauseVisible(v: boolean): void { this.pauseBtn.classList.toggle('gone', !v); }
  /** Town tile on the ready menu: locked (padlock, dimmed) until the town opens. */
  setTownLocked(locked: boolean): void {
    const b = this.menu.querySelector('.m-town')!;
    b.classList.toggle('locked', locked);
    b.querySelector('.m-lock')!.classList.toggle('gone', !locked);
  }
  /** Ready-screen menu (Town / Levels / Settings + Play + next goal). */
  setMenuVisible(v: boolean): void {
    this.menu.classList.toggle('hidden', !v);
    this.readyBar.classList.toggle('hidden', !v);
    this.root.classList.toggle('is-ready', v);
  }
  /** Ready screen next-goal strip (spec "Next-goal rule") + Town badge when a purchase is ready. */
  setReadyGoal(goal: NextGoal | null): void {
    this.readyGoalData = goal;
    this.renderGoal(this.readyGoal, goal, this.targetMoney);
    const ready = !!goal && (goal.kind === 'business' || goal.kind === 'stage') && goal.runs === 0;
    this.townBadge.classList.toggle('gone', !ready);
  }
  /** Small "+$X" under the money counter (passive income ticks). */
  moneyTick(amount: number): void {
    this.updateRate();
    this.moneyTickEl.textContent = `+$${fmt(amount)}`;
    this.moneyTickEl.animate([
      { opacity: 0, transform: 'translateY(-4px) scale(.8)' },
      { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.2 },
      { opacity: 1, transform: 'translateY(2px)', offset: 0.7 },
      { opacity: 0, transform: 'translateY(8px)' },
    ], { duration: 1300, easing: 'ease-out' });
  }
  private updateRate(): void {
    const r = Math.round(this.incomeRate?.() ?? 0);
    if (r === this.shownRate) return;
    this.shownRate = r;
    this.rateBox.classList.toggle('gone', r <= 0);
    this.rateText.textContent = `$${fmt(r)}/min`;
  }
  /** Obstacle Protection: blue shield pulse (separate from the red hit vignette). */
  shield(): void {
    this.shieldFx.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' });
    const s = this.shieldFx.firstElementChild as HTMLElement | null;
    s?.animate([
      { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(1.15)', opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
    ], { duration: 650, easing: 'ease-out' });
  }
  /** Level pill: number + kitchen icon/colors (kitchen id optional; endless after level 100). */
  setLevel(n: number, kitchen?: string): void {
    this.levelNum.textContent = `${n}`;
    const k = n > ENDLESS.startsAfterLevel ? 'endless' : kitchen ?? KITCHENS.find((x) => n >= x.levels[0] && n <= x.levels[1])?.id ?? 'classic';
    const th = KITCHEN_THEME[k] ?? KITCHEN_THEME.classic;
    this.levelPill.style.setProperty('--k1', th[0]);
    this.levelPill.style.setProperty('--k2', th[1]);
    this.levelPill.style.setProperty('--k3', th[2]);
    const src = this.iconSrc(`k_${k}`, 128);
    if (src) this.levelImg.src = src;
    this.levelImg.classList.toggle('gone', !src);
  }
  /** Station positions along the run (0..1) as markers on the progress bar. */
  setProgressMarks(fractions: number[]): void {
    this.progMarks.innerHTML = '';
    this.marks = [];
    let last = -1;
    for (const f of [...fractions].sort((x, y) => x - y)) {
      if (!(f > 0.02 && f < 0.98) || f - last < 0.045) continue; // merge stations too close to read apart
      last = f;
      const m = el('i', 'prog-mark');
      m.style.left = `calc(7px + (100% - 14px) * ${f.toFixed(4)})`;
      this.progMarks.append(m);
      this.marks.push({ f, el: m, passed: false });
    }
    this.lastProg = -1;
  }
  setProgress(f: number): void {
    const q = Math.round(Math.max(0, Math.min(1, f)) * 500) / 500;
    if (q === this.lastProg) return;
    this.lastProg = q;
    this.progFill.style.clipPath = `inset(0 ${((1 - q) * 100).toFixed(1)}% 0 0 round 99px)`;
    this.progSlide.style.transform = `translateX(${(q * 100).toFixed(1)}%)`;
    for (const m of this.marks) {
      const p = q >= m.f;
      if (p !== m.passed) { m.passed = p; m.el.classList.toggle('passed', p); }
    }
  }
  /** Sets the true balance. Coins still in flight stay excluded until they land. */
  setMoney(m: number, instant = true): void {
    this.targetMoney = m;
    // spending while coins are still flying: never hold back more than the balance
    if (this.pendingMoney > m) this.pendingMoney = Math.max(0, m);
    if (instant) this.shownMoney = Math.min(this.shownMoney, m - this.pendingMoney);
    if (instant && this.pendingMoney <= 0) this.shownMoney = m;
    this.renderMoney();
    this.updateRate();
  }
  /** Marks part of the (already saved) balance as arriving later via flyCoins. */
  holdMoney(amount: number): void {
    this.pendingMoney += amount;
    this.pendingAge = 0;
  }
  private renderMoney(): void {
    const t = fmt(this.shownMoney);
    if (t !== this.shownText) { this.shownText = t; this.moneyText.textContent = t; }
  }
  private updateMoney(dt: number): void {
    if (this.pendingMoney > 0) {
      this.pendingAge += dt;
      if (this.pendingAge > 8) this.pendingMoney = 0; // safety: coins never arrived (tab hidden)
    }
    const goal = this.targetMoney - this.pendingMoney;
    if (this.shownMoney === goal) return;
    const next = this.shownMoney + (goal - this.shownMoney) * (1 - Math.exp(-FEEL.money.countRate * dt));
    this.shownMoney = Math.abs(goal - next) < 0.5 ? goal : next;
    this.renderMoney();
  }
  private punchMoney(): void {
    if (this.reducedMotion) return;
    const J = FEEL.juice;
    // punchy overshoot (scale up, slight undershoot, settle) + a warm glow
    this.moneyBox.animate([{ transform: 'scale(1)' }, { transform: `scale(${J.moneyPunch})`, offset: 0.3 }, { transform: 'scale(0.97)', offset: 0.7 }, { transform: 'scale(1)' }],
      { duration: 220, easing: 'ease-out', composite: 'replace' });
    this.moneyBox.animate([{ filter: 'drop-shadow(0 0 10px rgba(255, 214, 64, 0.95)) brightness(1.18)' }, { filter: 'none' }],
      { duration: J.moneyGlowMs, easing: 'ease-out' });
  }
  /** Juice: a burst of pooled sparks (coins + stars) from an element (upgrade bought). */
  private sparkBurst(from: HTMLElement): void {
    if (this.reducedMotion) return;
    const J = FEEL.juice;
    if (!this.sparks.length) {
      for (let i = 0; i < 24; i++) {
        const e = el('div', `ui-spark${i % 3 === 0 ? ' coin-s' : ''}`);
        this.root.append(e);
        this.sparks.push(e);
      }
    }
    const r = from.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.4;
    for (let i = 0; i < J.buySparks; i++) {
      const e = this.sparks[this.sparkIdx];
      this.sparkIdx = (this.sparkIdx + 1) % this.sparks.length;
      const a = (i / J.buySparks) * Math.PI * 2 + Math.random() * 0.5;
      const d = 45 + Math.random() * 45;
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d * 0.8 - 20;
      e.getAnimations().forEach((an) => an.cancel());
      e.animate([
        { transform: `translate(${cx}px, ${cy}px) scale(0.4)`, opacity: 1 },
        { transform: `translate(${cx + dx}px, ${cy + dy}px) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${cx + dx * 1.1}px, ${cy + dy + 30}px) scale(0.2)`, opacity: 0 },
      ], { duration: J.buySparkMs * (0.8 + Math.random() * 0.4), easing: 'cubic-bezier(.2,.8,.4,1)', fill: 'forwards' });
    }
  }
  /** Brief colored screen-edge flash (bad events). Never covers the center of the screen. */
  flash(color = '#ff3b30', strength = 0.55): void {
    this.vignette.style.setProperty('--vc', color);
    this.vignette.animate([{ opacity: strength }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
  }
  private lastValue = -1;
  private lastMult = '';
  setValue(v: number, mult: number): void {
    const r = Math.round(v);
    if (r !== this.lastValue) {
      if (r > this.lastValue && this.lastValue >= 0) {
        this.valueBox.animate([{ transform: 'translateX(-50%) scale(1)' }, { transform: 'translateX(-50%) scale(1.12)', offset: 0.4 }, { transform: 'translateX(-50%) scale(1)' }], { duration: 160, easing: 'ease-out' });
      }
      this.lastValue = r;
      this.valueText.textContent = fmt(r);
    }
    const m = Math.abs(mult - 1) > 0.001 ? `x${mult.toFixed(2).replace(/\.?0+$/, '')}` : '';
    if (m !== this.lastMult) {
      this.lastMult = m;
      this.multText.textContent = m;
      this.multText.classList.toggle('neg', mult < 1);
    }
  }
  resetRun(): void {
    this.lastValue = -1;
    this.toasts.innerHTML = '';
    this.feed.innerHTML = '';
  }

  /** Recipe completed: compact card in the bottom feed (above the value pill, never over the road ahead). */
  toast(recipeId: string, title: string, bonus: number): void {
    const r = RECIPES.find((x) => x.id === recipeId);
    const icon = this.icons.burger ? `<img src="${this.icons.burger}" alt="">` : '';
    const t = el('div', 'toast recipe', `${icon}<span>${title}</span><b class="num">+$${fmt(bonus)}</b>`);
    if (r) t.style.setProperty('--rc', r.color);
    this.feed.prepend(t);
    while (this.feed.children.length > 2) this.feed.lastElementChild!.remove();
    setTimeout(() => t.remove(), 2450);
  }

  /** Short gameplay tip (tutorial through play). `icon`: tip key / icon name; leading emoji are replaced by it. */
  toastTip(text: string, icon?: string): void {
    if (!text) return;
    const clean = text.replace(EMOJI_RE, '').trim();
    const src = this.iconSrc(this.keyIcon(icon), 128);
    const t = el('div', 'toast tip', `${src ? `<img src="${src}" alt="">` : ''}<span>${clean}</span>`);
    if (!src) t.style.paddingLeft = '16px';
    this.toasts.prepend(t);
    while (this.toasts.children.length > 2) this.toasts.lastElementChild!.remove();
    setTimeout(() => t.remove(), 2450);
  }

  showHint(show: boolean, text = 'Drag to Move'): void {
    this.hintText.textContent = text;
    this.hint.classList.toggle('hidden', !show);
  }

  // ------------------------------------------------------------ finish readout (TALL mode only)
  /** Big size readout at the finish: tier word, "N LAYERS!" (counts up over `time` s), "k× TALLER THAN THE CHEF". */
  showReadout(layers: number, taller: number, tier: string, time: number): void {
    if (!this.readout) {
      this.readout = el('div', 'readout', '<div class="ro-tier"></div><div class="ro-num num"></div><div class="ro-sub"></div>');
      this.readoutNum = this.readout.querySelector('.ro-num');
      this.root.append(this.readout);
    }
    const r = this.readout;
    (r.querySelector('.ro-tier') as HTMLElement).textContent = tier;
    const sub = r.querySelector('.ro-sub') as HTMLElement;
    sub.textContent = taller >= 2 ? `${taller}\u00d7 TALLER THAN THE CHEF` : '';
    sub.style.display = taller >= 2 ? '' : 'none';
    this.readoutState.n = layers; this.readoutState.t = 0; this.readoutState.time = Math.max(0.05, time);
    this.readoutNum!.textContent = '0 LAYERS!';
    r.classList.remove('show');
    void r.offsetWidth; // restart the pop animation
    r.classList.add('show');
  }
  hideReadout(): void {
    this.readoutState.t = -1;
    this.readout?.classList.remove('show');
  }
  private updateReadout(dt: number): void {
    const s = this.readoutState;
    if (s.t < 0 || !this.readoutNum) return;
    const prev = s.t;
    s.t += dt;
    if (prev >= s.time) return;
    const k = Math.min(1, s.t / s.time);
    const e = 1 - (1 - k) * (1 - k) * (1 - k);
    this.readoutNum.textContent = `${Math.round(s.n * e)} LAYERS!`;
  }

  // ------------------------------------------------------------ floating texts
  /** `pop`: a punchier entrance (overshoot + wobble) for combo texts. */
  float(x: number, y: number, text: string, color = '#fff', size = 20, life = 0.8, pop = false): void {
    const i = this.floatIdx;
    this.floatIdx = (this.floatIdx + 1) % this.floats.length;
    const f = this.floats[i];
    f.textContent = text.replace(EMOJI_RE, '');
    f.style.color = color;
    f.style.fontSize = `${size}px`;
    const s = this.floatState[i];
    s.x = x; s.y = y; s.t = 0; s.life = life; s.vy = -70; s.active = true; s.pop = pop && !this.reducedMotion;
  }
  updateFloats(dt: number): void {
    this.updateMoney(dt);
    this.updateReadout(dt);
    for (let i = 0; i < this.floats.length; i++) {
      const s = this.floatState[i];
      if (!s.active) continue;
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) { s.active = false; this.floats[i].style.opacity = '0'; continue; }
      s.y += s.vy * dt;
      s.vy *= Math.exp(-2.5 * dt);
      let sc = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15));
      let rot = 0;
      if (s.pop) {
        // 0.4 -> overshoot -> 1 with a damped wobble (frame-rate independent: a function of t only)
        const P = FEEL.juice.floatPopOvershoot;
        const e = Math.exp(-s.t * 9);
        sc = s.t < 0.08 ? 0.4 + (s.t / 0.08) * (P - 0.4) : 1 + (P - 1) * e * Math.cos((s.t - 0.08) * 22);
        rot = 7 * e * Math.sin(s.t * 26);
      }
      this.floats[i].style.opacity = `${k > 0.7 ? (1 - k) / 0.3 : 1}`;
      this.floats[i].style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%) scale(${sc.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`;
    }
  }

  /** Coins burst from a screen point and fly to the money counter one by one, crediting `total`
   *  (which must have been reserved with holdMoney) as they land. */
  flyCoins(fromX: number, fromY: number, count: number, total: number, onCoin: () => void, done: () => void): void {
    const gen = this.coinGen;
    const target = this.moneyBox.getBoundingClientRect();
    const tx = target.left + 18, ty = target.top + target.height / 2;
    let finished = 0;
    let credited = 0;
    for (let i = 0; i < count; i++) {
      const c = el('div', 'flycoin', COIN);
      this.root.append(c);
      // burst outward, hang for a beat, then swoop to the counter along a curve
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const r = 50 + Math.random() * 60;
      const sx = fromX + Math.cos(a) * r, sy = fromY + Math.sin(a) * r * 0.7;
      const mx = sx + (tx - sx) * 0.45 + 60, my = Math.min(sy, ty) + (sy - ty) * 0.2 - 40;
      const delay = i * 55;
      const anim = c.animate([
        { transform: `translate(${fromX}px, ${fromY}px) scale(0.3) rotate(0deg)`, opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.3)' },
        { transform: `translate(${sx}px, ${sy}px) scale(1.25) rotate(-20deg)`, opacity: 1, offset: 0.32, easing: 'ease-in' },
        { transform: `translate(${mx}px, ${my}px) scale(1.05) rotate(10deg)`, opacity: 1, offset: 0.68, easing: 'ease-in' },
        { transform: `translate(${tx}px, ${ty}px) scale(0.7) rotate(0deg)`, opacity: 1 },
      ], { duration: 820, delay, fill: 'both' });
      anim.onfinish = () => {
        c.remove();
        if (gen !== this.coinGen) return; // settled (skip): this coin was already credited
        const last = ++finished === count;
        const give = last ? total - credited : Math.floor(total / count);
        credited += give;
        this.pendingMoney = Math.max(0, this.pendingMoney - give);
        this.pendingAge = 0;
        this.punchMoney();
        onCoin();
        if (last) done();
      };
    }
  }

  private coinGen = 0;
  /** Credits every held amount now (finish skipped): coins still in the air land without crediting again. */
  settleCoins(): void {
    this.coinGen++;
    this.pendingMoney = 0;
    this.pendingAge = 0;
  }

  // ------------------------------------------------------------ panels
  /** Panel shell: colored header (title, optional close) + scrollable body. */
  private panel(title: string, opts: { head?: string; icon?: string; onClose?: () => void; closeIsPrimary?: boolean; cls?: string } = {}): { p: HTMLElement; body: HTMLElement; head: HTMLElement } {
    const p = el('div', `panel${opts.cls ? ` ${opts.cls}` : ''}`);
    const head = el('div', `panel-head ${opts.head ?? ''}`, `${opts.icon ? this.img(opts.icon, '', 128) : ''}<span>${title}</span>`);
    if (opts.onClose) {
      const x = el('button', `x-btn${opts.closeIsPrimary ? ' primary' : ''}`, G.close);
      x.setAttribute('aria-label', 'Close');
      x.addEventListener('click', (e) => { e.stopPropagation(); opts.onClose!(); });
      head.append(x);
    }
    const body = el('div', 'panel-body');
    p.append(head, body);
    return { p, body, head };
  }

  closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  showPause(opts: {
    sfx: VolumeSetting;
    music: VolumeSetting;
    onResume: () => void;
    onRestart: () => void;
    /** Live while dragging (commit=false); commit=true when a change is final and should be saved. */
    onVolume: (kind: 'sfx' | 'music', v: VolumeSetting, commit: boolean) => void;
    /** Experimental tall tower mode (switching saves and reloads the page). */
    tall?: boolean;
    onTall?: (on: boolean) => void;
    /** Experimental camera preset (tall mode only; switching saves and reloads the page). */
    cam?: CamPreset;
    onCam?: (p: CamPreset) => void;
  }): void {
    this.closeOverlay();
    this.onSfx?.('open');
    const o = el('div', 'overlay pause');
    const resumeNow = () => { this.onSfx?.('close'); this.closeOverlay(); opts.onResume(); };
    const { p, body } = this.panel('Paused', { head: 'head-blue', onClose: resumeNow });
    const resume = el('button', 'btn btn-lg btn-wide', `${G.play}<span>Resume</span>`);
    const restart = el('button', 'btn btn-white btn-sm btn-wide', `${G.restart}<span>Restart Level</span>`);
    resume.onclick = (e) => { e.stopPropagation(); resumeNow(); };
    restart.onclick = (e) => { e.stopPropagation(); this.closeOverlay(); opts.onRestart(); };
    const vols = el('div', 'vol-list');
    vols.append(this.volumeRow('sfx', 'Sound', opts.sfx, opts.onVolume), this.volumeRow('music', 'Music', opts.music, opts.onVolume));
    body.append(resume, vols);
    if (opts.onTall) body.append(this.tallRow(!!opts.tall, opts.onTall));
    if (opts.onCam && opts.cam) body.append(this.camRow(opts.cam, opts.onCam));
    body.append(restart);
    o.append(p);
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(o);
    this.overlay = o;
  }

  /** "Tall tower (experimental)" on/off row: switching saves the choice and reloads the page. */
  private tallRow(on: boolean, onTall: (on: boolean) => void): HTMLElement {
    const row = el('div', 'vol-row tall-row');
    const btn = el('button', `ibtn ibtn-green vol-mute${on ? '' : ' off'}`, G.up);
    btn.setAttribute('aria-label', 'Tall tower on/off');
    const label = el('span', 'vol-name', 'Tall tower <small>(experimental)</small>');
    const state = el('span', 'vol-pct num', on ? 'ON' : 'OFF');
    const hint = el('span', 'tall-hint', 'Reloads the game');
    btn.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); onTall(!on); };
    row.append(btn, label, state, hint);
    return row;
  }

  /** "Camera (experimental): A / B / C / Old" row: switching saves the choice and reloads the page. */
  private camRow(cur: CamPreset, onCam: (p: CamPreset) => void): HTMLElement {
    const row = el('div', 'vol-row tall-row cam-row');
    const label = el('span', 'vol-name', 'Camera <small>(experimental)</small>');
    const opts = el('div', 'cam-opts');
    for (const p of CAM_PRESETS) {
      const b = el('button', `btn btn-sm ${p === cur ? 'btn-blue' : 'btn-white'}`, p === 'legacy' ? 'Old' : p.toUpperCase());
      b.setAttribute('aria-label', `Camera ${p === 'legacy' ? 'old' : p.toUpperCase()}`);
      b.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); if (p !== cur) onCam(p); };
      opts.append(b);
    }
    const hint = el('span', 'tall-hint', 'Reloads the game');
    row.append(label, opts, hint);
    return row;
  }

  /** Mute toggle + 0-100 % slider. */
  private volumeRow(kind: 'sfx' | 'music', name: string, v: VolumeSetting,
    onVolume: (kind: 'sfx' | 'music', v: VolumeSetting, commit: boolean) => void): HTMLElement {
    const row = el('div', 'vol-row');
    const mute = el('button', 'ibtn ibtn-green vol-mute');
    mute.setAttribute('aria-label', `${name} on/off`);
    const label = el('span', 'vol-name', name);
    const slider = el('input', 'vol-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.setAttribute('aria-label', `${name} volume`);
    const pct = el('span', 'vol-pct num');
    const render = () => {
      const audible = v.on && v.volume > 0;
      mute.innerHTML = kind === 'sfx' ? (audible ? G.sound : G.soundOff) : (audible ? G.music : G.musicOff);
      mute.classList.toggle('off', !audible);
      slider.value = `${Math.round(v.volume * 100)}`;
      slider.style.setProperty('--fill', `${v.on ? v.volume * 100 : 0}%`);
      slider.classList.toggle('off', !v.on);
      pct.textContent = v.on ? `${Math.round(v.volume * 100)}%` : 'OFF';
    };
    mute.onclick = (e) => {
      e.stopPropagation();
      v.on = !v.on;
      if (v.on && v.volume <= 0) v.volume = 0.5;
      render();
      onVolume(kind, v, true);
      this.onSfx?.('click');
    };
    slider.addEventListener('input', () => {
      v.volume = Number(slider.value) / 100;
      if (v.volume > 0) v.on = true;
      render();
      onVolume(kind, v, false);
    });
    slider.addEventListener('change', () => {
      onVolume(kind, v, true);
      if (kind === 'sfx') this.onSfx?.('collect'); // level preview
    });
    render();
    row.append(mute, label, pct, slider);
    return row;
  }

  // ------------------------------------------------------------ results
  private rowIcon(key: string | undefined): string {
    switch (key) {
      case 'burger': return this.img('burger');
      case 'recipe': return this.img('star', '', 96);
      case 'cooked': return this.img('pattyCooked');
      case 'tower': return this.img('up_start', '', 96);
      case 'mult': return this.img('up_value', '', 96);
      case 'protect': return this.img('up_protect', '', 96);
      case 'milestone': return this.img('star', '', 96);
      case 'boss': return this.img('crown', '', 96);
      default: return key?.startsWith('kitchen:') ? this.img(`k_${key.slice(8)}`, '', 96) : '';
    }
  }

  showResults(opts: ResultsOpts): void {
    this.closeOverlay();
    const o = el('div', 'overlay results');
    const { p, body } = this.panel('Burger Sold!', { head: 'head-green res-head', cls: 'res-panel' });
    body.classList.add('res-body');
    const total = el('div', 'res-total num', `${COIN}<span class="tv">0</span>`);
    const tv = total.querySelector('.tv')!;
    const rows = el('div', 'res-rows');
    opts.data.rows.forEach((r, i) => {
      const label = r.icon ? r.label : r.label.replace(EMOJI_RE, '');
      const row = el('div', `res-row${r.neg ? ' neg' : ''}${r.value.startsWith('x') ? ' mult' : ''}`,
        `${this.rowIcon(r.icon)}<span class="lb">${label}</span>${r.count !== undefined ? `<span class="n num">${r.count}</span>` : ''}<span class="vl num">${r.value}</span>`);
      if (r.detail) row.title = r.detail;
      row.style.animationDelay = `${120 + i * 60}ms`;
      rows.append(row);
    });
    const goal = el('button', 'goal');
    goal.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = opts.goal();
      if (g && (g.kind === 'business' || g.kind === 'stage') && g.businessId) { this.onSfx?.('click'); opts.onBuild(g.businessId); }
    });
    const upsWrap = el('div', 'res-ups', '<div class="sec-title caption">Upgrades</div>');
    const ups = el('div', 'ups');
    upsWrap.append(ups);
    const town = el('button', 'tile-btn', `${this.img('ui_empire')}<span>Town</span>`);
    const empBadge = el('span', 'badge gone', '!');
    town.append(empBadge);
    town.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); opts.onTown(); };
    const levels = el('button', 'tile-btn', `${this.img('ui_levels')}<span>Levels</span>`);
    levels.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); opts.onLevels(); };
    const next = el('button', 'btn btn-lg btn-next', `<span>NEXT</span>${G.play}`);
    next.onclick = (e) => { e.stopPropagation(); opts.onNext(); };
    const actions = el('div', 'actions res-actions');
    actions.append(town, levels, next);

    const refresh = (bought?: UpgradeIdV2) => {
      ups.innerHTML = '';
      for (const u of opts.upgrades()) ups.append(this.upgradeCard(u, opts, refresh, u.id === bought));
      const g = opts.goal();
      this.renderGoal(goal, g, opts.money());
      empBadge.classList.toggle('gone', !(g && (g.kind === 'business' || g.kind === 'stage') && g.runs === 0));
    };
    refresh();
    body.append(total, rows, goal, upsWrap, actions, el('div', 'kbd-tip', '<kbd>SPACE</kbd> next level'));
    o.append(p);
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(o);
    this.overlay = o;
    // count-up animation for the total
    const start = performance.now() + 150;
    const dur = 800;
    const step = () => {
      const k = Math.max(0, Math.min(1, (performance.now() - start) / dur));
      tv.textContent = fmt(opts.data.total * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
      else {
        total.classList.add('pop');
        const r = total.getBoundingClientRect();
        opts.onTotalShown(r.left + r.width / 2, r.top + r.height / 2);
      }
    };
    requestAnimationFrame(step);
    (this.overlay as HTMLElement & { refresh?: () => void }).refresh = () => refresh();
  }

  private upgradeCard(u: UpgradeInfo, opts: ResultsOpts, refresh: (bought?: UpgradeIdV2) => void, justBought: boolean): HTMLElement {
    const isMax = u.cost === null;
    const cls = !u.unlocked ? ' locked' : isMax ? ' max' : u.affordable ? '' : ' cant';
    const b = el('button', `up${cls}${justBought ? ' bought' : ''}`);
    b.dataset.id = u.id;
    b.setAttribute('aria-disabled', u.unlocked && !isMax && u.affordable ? 'false' : 'true');
    b.setAttribute('aria-label', `${u.name} level ${u.level} of ${u.max}`);
    const pips = u.unlocked ? `<div class="up-pips">${Array.from({ length: u.max }, (_, i) => `<i${i < u.level ? ' class="on"' : ''}></i>`).join('')}</div>` : '';
    const fx = !u.unlocked ? '' : u.nextEffect !== null
      ? `<div class="up-fx num">${effectText(u.id, u.effect)}${G.next}<b>${effectText(u.id, u.nextEffect)}</b></div>`
      : `<div class="up-fx num"><b>${effectText(u.id, u.effect)}</b></div>`;
    const price = !u.unlocked ? `<div class="up-price">${G.lock}<span>${u.lockText}</span></div>`
      : isMax ? '<div class="up-price">MAX</div>' : `<div class="up-price num">${COIN}${fmt(u.cost!)}</div>`;
    b.innerHTML = `<div class="up-ic">${this.img(UPGRADE_ICON[u.id])}${u.unlocked ? '' : G.lock}</div><div class="up-nm">${u.name}</div>${pips}${fx}${price}`;
    b.onclick = (e) => {
      e.stopPropagation();
      if (!u.unlocked || isMax || !u.affordable || !opts.onBuy(u.id)) {
        this.onSfx?.('error');
        b.classList.remove('shake');
        void b.offsetWidth;
        b.classList.add('shake');
        return;
      }
      this.punchMoney();
      this.sparkBurst(b);
      refresh(u.id);
    };
    return b;
  }

  /** Next-goal strip (spec "Next-goal rule"): one nearest goal with icon, progress and ETA. */
  private renderGoal(g: HTMLElement, goal: NextGoal | null, money: number): void {
    if (!goal) { g.classList.add('gone'); return; }
    const levelSide = (lv: number | undefined, away: number | undefined) => away === undefined ? `Lv ${lv ?? ''}` : away <= 1 ? 'Next level!' : `in ${away} levels`;
    let icon = '', cap = '', name = '', side = '', bar = -1;
    if (goal.kind === 'kitchen') {
      const k = KITCHENS.find((x) => x.name === goal.label);
      icon = k ? `k_${k.id}` : 'k_classic';
      cap = `New kitchen · level ${goal.level}`;
      name = goal.label;
      side = levelSide(goal.level, goal.levelsAway);
    } else if (goal.kind === 'unlock') {
      const u = allUnlocks().find((x) => x.name === goal.label && x.level === goal.level);
      icon = u ? this.unlockIcon(u) : 'star';
      cap = `Unlocks at level ${goal.level}`;
      const more = (goal.items?.length ?? 1) - 1;
      name = `${goal.label}${more > 0 ? ` <span class="n">+${more}</span>` : ''}`;
      side = levelSide(goal.level, goal.levelsAway);
    } else {
      icon = goal.businessId ? `biz_${goal.businessId}` : 'ui_empire';
      // the price shown is what is still missing on the pad (partial pay is kept as a deposit)
      const cost = goal.cost ?? 0;
      const rem = goal.remaining ?? cost;
      const eta = goal.runs ? ` · ≈ ${goal.runs} run${goal.runs > 1 ? 's' : ''}` : '';
      cap = (goal.kind === 'business' ? 'Next: build' : `Next: upgrade${goal.stage ? ` to ★${goal.stage}` : ''}`) + (rem < cost ? ' · left' : '') + eta;
      const label = goal.kind === 'stage' ? goal.label.replace(/\s*stage\s*\d+$/i, '') : goal.label;
      name = `${label}${COIN}<span class="num">${fmt(rem)}</span>`;
      bar = cost ? Math.min(1, (cost - rem + money) / cost) : 0;
      side = `<span class="goal-build">BUILD${G.next}</span>`;
    }
    const ready = goal.runs === 0 && (goal.kind === 'business' || goal.kind === 'stage');
    g.className = `goal ${goal.kind}${ready ? ' ready' : ''}${goal.kind === 'business' || goal.kind === 'stage' ? ' clickable' : ''}`;
    g.innerHTML = `<span class="goal-ic">${this.img(icon, '', 128)}</span><span class="goal-body"><span class="goal-cap">${cap}</span><span class="goal-nm">${name}</span>` +
      `${bar >= 0 ? `<span class="goal-bar"><i style="--p:${(bar * 100).toFixed(1)}%"></i></span>` : ''}</span>${side ? `<span class="goal-side">${side}</span>` : ''}`;
  }

  refreshResults(): void {
    (this.overlay as (HTMLElement & { refresh?: () => void }) | null)?.refresh?.();
  }

  get overlayOpen(): boolean { return this.overlay !== null; }

  /** Hides the current panel without destroying it (Burger Town over the results). */
  setOverlayHidden(hidden: boolean): void { this.overlay?.classList.toggle('gone', hidden); }

  // ------------------------------------------------------------ modals (one at a time, queued)
  get modalOpen(): boolean { return this.modal !== null; }

  /** Clicks the open modal's primary button (Enter/Space). */
  modalPrimary(): void { (this.modal?.querySelector('.primary') as HTMLElement | null)?.click(); }

  private queueModal(build: () => HTMLElement): void {
    this.modalQueue.push(build);
    if (!this.modal) this.nextModal();
  }

  private nextModal(): void {
    const b = this.modalQueue.shift();
    if (!b) return;
    const m = b();
    m.classList.add('modal');
    m.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(m);
    this.modal = m;
  }

  private closeModal(m: HTMLElement): void {
    if (this.modal !== m) return;
    this.modal = null;
    m.classList.add('closing');
    setTimeout(() => m.remove(), 180);
    this.nextModal();
  }

  /** Offline income window. `onClaim` credits once and returns the amount (0 = already claimed). */
  showOffline(opts: { awayMs: number; amount: number; ratePerMin: number; capHours: number; onClaim: () => number; onCoin: () => void; onDone: () => void }): void {
    this.queueModal(() => {
      const m = el('div', 'offline');
      const { p, body } = this.panel('Welcome back!', { head: 'head-green' });
      const capped = opts.awayMs >= opts.capHours * 3600_000 - 1000;
      body.innerHTML = `<div class="pill off-time">${G.clock}<span>Away <b class="num">${fmtTime(opts.awayMs)}</b></span></div>` +
        `<div class="off-pile">${this.img('coins', '', 288)}</div>` +
        `<div class="off-amount num">${COIN}<span class="tv">${fmt(0)}</span></div>` +
        `<div class="off-note">${capped ? `Max ${opts.capHours} h reached` : `Your restaurants earned this · max ${opts.capHours} h`}</div>`;
      const tv = body.querySelector('.tv')!;
      const t0 = performance.now() + 250;
      const count = () => {
        const k = Math.max(0, Math.min(1, (performance.now() - t0) / 700));
        tv.textContent = fmt(opts.amount * (1 - Math.pow(1 - k, 3)));
        if (k < 1 && m.isConnected) requestAnimationFrame(count);
      };
      requestAnimationFrame(count);
      const claim = el('button', 'btn btn-lg btn-wide primary', `${COIN}<span>CLAIM</span>`);
      claim.onclick = (e) => {
        e.stopPropagation();
        if (claim.disabled) return;
        claim.disabled = true;
        tv.textContent = fmt(opts.amount);
        const amount = opts.onClaim();
        const r = (body.querySelector('.off-amount') as HTMLElement).getBoundingClientRect();
        if (amount > 0) {
          this.holdMoney(amount);
          this.flyCoins(r.left + r.width / 2, r.top + r.height / 2, Math.min(24, 8 + Math.floor(Math.log10(amount + 1) * 3)), amount, opts.onCoin, opts.onDone);
        }
        this.closeModal(m);
      };
      body.append(claim);
      m.append(p);
      return m;
    });
  }

  /** "NEW!" popup for everything unlocked at once: one hero item (kitchen first) + small tiles for the rest. */
  showUnlocks(list: UnlockEntry[], onClose: () => void): void {
    if (!list.length) return;
    this.queueModal(() => {
      const kitchen = list.find((u) => u.kind === 'kitchen');
      const hero = kitchen ?? list[0];
      const rest = list.filter((u) => u !== hero);
      const m = el('div', `unlock${kitchen ? ' kitchen' : ''}`);
      if (kitchen) {
        const th = KITCHEN_THEME[kitchen.id.slice(2)] ?? KITCHEN_THEME.classic;
        m.style.setProperty('--k1', th[0]); m.style.setProperty('--k2', th[1]); m.style.setProperty('--k3', th[2]);
      }
      const p = el('div', 'panel');
      p.append(el('div', 'rays'), el('div', 'ribbon', kitchen ? 'NEW KITCHEN' : 'NEW!'));
      const body = el('div', 'panel-body');
      const mult = kitchen ? kitchenMenuMultiplier(kitchen.level) : 1;
      body.append(el('div', `unlock-hero kind-${hero.kind}`,
        `<div class="hero-ic">${this.unlockImg(hero, 288)}</div>` +
        `${kitchen ? '' : `<div class="unlock-kind">${KIND_LABEL[hero.kind]}</div>`}` +
        `<div class="unlock-name">${hero.name}</div><div class="unlock-text">${hero.text}</div>` +
        `${mult > 1 ? `<div class="pill unlock-mult num">Prices x${mult}</div>` : ''}`));
      if (rest.length) {
        const more = el('div', 'unlock-more');
        rest.slice(0, 7).forEach((u, i) => {
          const t = el('div', `u-tile kind-${u.kind}`, `${this.unlockImg(u, 128)}<span class="nm">${u.name}</span>`);
          t.title = `${KIND_LABEL[u.kind]}: ${u.text}`;
          t.style.animationDelay = `${300 + i * 60}ms`;
          more.append(t);
        });
        if (rest.length > 7) more.append(el('div', 'u-more', `+${rest.length - 7}`));
        body.append(more);
      }
      if (!rest.length) body.classList.add('solo');
      const ok = el('button', 'btn btn-lg primary', 'Awesome!');
      const opened = performance.now();
      const close = () => { this.onSfx?.('click'); this.closeModal(m); onClose(); };
      ok.onclick = (e) => { e.stopPropagation(); close(); };
      // tap anywhere to continue (after a beat, so a stray tap can't skip the moment)
      m.addEventListener('click', () => { if (performance.now() - opened > 600 && this.modal === m) close(); });
      const actions = el('div', 'actions');
      actions.append(ok);
      body.append(actions, el('div', 'tap-hint', 'Tap anywhere to continue'));
      p.append(body);
      m.append(p);
      return m;
    });
  }

  /** Level select: one tab per kitchen (20 levels) + Endless; reached levels replayable. */
  showLevelSelect(opts: LevelSelectOpts): void {
    this.onSfx?.('open');
    this.queueModal(() => {
      const m = el('div', 'levels');
      const close = () => { this.onSfx?.('close'); this.closeModal(m); };
      const { p, body } = this.panel('Levels', { head: 'head-kitchen', onClose: close, closeIsPrimary: true });
      const tabs = el('div', 'lv-tabs');
      const sub = el('div', 'lv-sub');
      const grid = el('div', 'lv-grid');
      const cur = opts.current + 1;
      const marks = new Map<number, string>(MILESTONES.map((x) => [x.level, x.boss ? 'crown' : 'star']));
      const sections: Array<{ id: string; name: string; from: number; to: number }> = KITCHENS.map((k) => ({ id: k.id, name: k.name, from: k.levels[0], to: k.levels[1] }));
      const endFrom = ENDLESS.startsAfterLevel + 1;
      sections.push({ id: 'endless', name: 'Endless', from: endFrom, to: Math.max(endFrom + 19, Math.min(cur + 10, opts.maxReached + 10)) });
      const markImg = new Map<string, string>([['star', this.img('star', 'mk', 96)], ['crown', this.img('crown', 'mk', 96)]]);
      const show = (i: number) => {
        tabs.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
        const sec = sections[i];
        const th = KITCHEN_THEME[sec.id] ?? KITCHEN_THEME.classic;
        p.style.setProperty('--k1', th[0]); p.style.setProperty('--k2', th[1]); p.style.setProperty('--k3', th[2]);
        p.style.setProperty('--t1', th[0]); p.style.setProperty('--t2', th[1]); p.style.setProperty('--t3', th[2]);
        const mult = kitchenMenuMultiplier(sec.from);
        sub.innerHTML = `<span>${sec.name}${sec.id !== 'endless' ? ` · ${sec.from}–${sec.to}` : ''}</span>${mult > 1 ? `<span class="pill num">Prices x${+mult.toFixed(2)}</span>` : ''}`;
        grid.innerHTML = '';
        if (sec.id === 'endless') {
          if (opts.maxReached < endFrom) {
            grid.append(el('div', 'lv-note', `${this.img('lock')}<span>Finish level ${ENDLESS.startsAfterLevel} to unlock Endless</span>`));
            return;
          }
          grid.append(el('div', 'endless-card', `${this.img('k_endless')}<div><div class="t1">Endless Mode</div><div class="t2">Every kitchen, faster and richer</div></div>`));
        }
        for (let lv = sec.from; lv <= sec.to; lv++) {
          const open = lv <= opts.maxReached;
          const mk = lv <= ENDLESS.startsAfterLevel ? marks.get(lv) ?? '' : lv % 10 === 0 ? 'star' : '';
          const done = open && lv < cur;
          const b = el('button', `lv${open ? '' : ' locked'}${lv === cur ? ' current' : ''}${done ? ' done' : ''}`,
            `${open ? `<span class="num">${lv}</span>` : G.lock}${mk ? markImg.get(mk) || `<span class="mk emo">${mk === 'crown' ? '👑' : '⭐'}</span>` : ''}${done && !mk ? `<span class="ok">${G.check}</span>` : ''}`);
          b.setAttribute('aria-label', `Level ${lv}${open ? '' : ' (locked)'}`);
          b.onclick = (e) => {
            e.stopPropagation();
            if (!open) { this.onSfx?.('error'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; }
            this.onSfx?.('click');
            this.closeModal(m);
            opts.onPick(lv - 1);
          };
          grid.append(b);
        }
      };
      let initial = sections.findIndex((x) => cur >= x.from && cur <= x.to);
      if (initial < 0) initial = sections.length - 1;
      sections.forEach((sec, i) => {
        const reached = opts.maxReached >= sec.from;
        const th = KITCHEN_THEME[sec.id] ?? KITCHEN_THEME.classic;
        const t = el('button', `lv-tab${reached ? '' : ' locked'}`, `${this.img(`k_${sec.id}`, '', 128)}${reached ? '' : `<i class="lk">${G.lock}</i>`}<span>${KITCHEN_SHORT[sec.id] ?? sec.name}</span>`);
        t.style.setProperty('--t1', th[0]); t.style.setProperty('--t2', th[1]); t.style.setProperty('--t3', th[2]);
        t.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); show(i); };
        tabs.append(t);
      });
      body.append(tabs, sub, grid);
      m.append(p);
      show(initial);
      requestAnimationFrame(() => {
        const t = tabs.children[initial] as HTMLElement | undefined;
        if (t) tabs.scrollLeft = Math.max(0, t.offsetLeft - (tabs.clientWidth - t.offsetWidth) / 2);
      });
      return m;
    });
  }

  /** Settings from the ready screen: sound/music (same controls as pause) + reset progress (with confirm). */
  showSettings(opts: { sfx: VolumeSetting; music: VolumeSetting; onVolume: (kind: 'sfx' | 'music', v: VolumeSetting, commit: boolean) => void; onReset?: () => void; tall?: boolean; onTall?: (on: boolean) => void; cam?: CamPreset; onCam?: (p: CamPreset) => void }): void {
    this.onSfx?.('open');
    this.queueModal(() => {
      const m = el('div', 'settings');
      const close = () => { this.onSfx?.('close'); this.closeModal(m); };
      const { p, body } = this.panel('Settings', { head: 'head-blue', icon: 'ui_settings', onClose: close });
      const main = () => {
        body.innerHTML = '';
        const vols = el('div', 'vol-list');
        vols.append(this.volumeRow('sfx', 'Sound', opts.sfx, opts.onVolume), this.volumeRow('music', 'Music', opts.music, opts.onVolume));
        const done = el('button', 'btn btn-wide primary', 'Done');
        done.onclick = (e) => { e.stopPropagation(); close(); };
        body.append(vols);
        if (opts.onTall) body.append(this.tallRow(!!opts.tall, opts.onTall));
        if (opts.onCam && opts.cam) body.append(this.camRow(opts.cam, opts.onCam));
        body.append(done);
        if (opts.onReset) {
          const reset = el('button', 'link-btn', `${G.trash}<span>Reset progress</span>`);
          reset.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); confirm(); };
          body.append(reset);
        }
      };
      const confirm = () => {
        body.innerHTML = '';
        body.append(el('div', 'confirm-txt', 'Reset <b>all progress</b>?<br>Money, levels, upgrades and businesses will be lost.'));
        const actions = el('div', 'actions');
        const no = el('button', 'btn btn-white primary', 'Cancel');
        no.style.flex = '1';
        no.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); main(); };
        const yes = el('button', 'btn btn-red', `${G.trash}<span>Reset</span>`);
        yes.style.flex = '1';
        yes.onclick = (e) => { e.stopPropagation(); opts.onReset?.(); };
        actions.append(no, yes);
        body.append(actions);
      };
      main();
      m.append(p);
      return m;
    });
  }
}
