// DOM overlay: HUD, recipe chips, toasts, floating texts, pause/settings, results + upgrades,
// modals (offline claim, unlock popups, level select). The Empire screen DOM lives in EmpireUI.

import './style.css';
import { RECIPES, type RecipeDef, type RecipeToken } from '../config/recipes';
import { FEEL } from '../config/feel';
import { FALLBACK_VARIANT, type ExtVariant } from '../config/ingredients';
import { KITCHENS } from '../config/content';
import { MILESTONES, ENDLESS } from '../config/progression';
import type { UpgradeIdV2 } from '../config/economy';
import type { UpgradeInfo } from '../meta/Economy';
import type { NextGoal } from '../meta/Empire';
import type { UnlockEntry } from '../meta/Unlocks';
import type { SfxId } from '../audio/Audio';

export type Icons = Record<string, string>;

/** Recipe token -> rendered icon name (the ingredient variant). Missing icons fall back to TOKEN_EMOJI. */
const TOKEN_ICON: Record<RecipeToken, string> = {
  cookedPatty: 'pattyCooked', cheese: 'cheese', lettuce: 'lettuce', tomato: 'tomato', bacon: 'bacon', pickle: 'pickle',
  cookedChicken: 'chickenCooked', cookedWagyu: 'wagyuCooked', cookedPlant: 'plantCooked', swiss: 'swiss', onion: 'onion',
  egg: 'egg', jalapeno: 'jalapeno', mushroom: 'mushroom', clubBun: 'clubBun', bbq: 'bbq',
};
const TOKEN_EMOJI: Record<RecipeToken, string> = {
  cookedPatty: '🥩', cheese: '🧀', lettuce: '🥬', tomato: '🍅', bacon: '🥓', pickle: '🥒', cookedChicken: '🍗',
  cookedWagyu: '🥩', cookedPlant: '🌱', swiss: '🧀', onion: '🧅', egg: '🍳', jalapeno: '🌶️', mushroom: '🍄', clubBun: '🍞', bbq: '🍖',
};

export interface ResultData {
  rows: Array<{ label: string; value: string; neg?: boolean }>;
  total: number;
}

/** One audio channel setting: mute flag + slider volume 0..1. */
export interface VolumeSetting { on: boolean; volume: number }

const UPGRADE_ICON: Record<UpgradeIdV2, string> = {
  startIngredients: '🥬', burgerValue: '💰', multiplier: '✖️', protection: '🛡️', businessIncome: '📈',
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
  kitchen: 'NEW KITCHEN', business: 'NEW BUSINESS', ingredient: 'NEW INGREDIENT', station: 'NEW STATION', hazard: 'NEW OBSTACLE', upgrade: 'NEW UPGRADE',
};

export function fmtTime(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

export interface ResultsOpts {
  data: ResultData;
  money: () => number;
  upgrades: () => UpgradeInfo[];
  goal: () => NextGoal | null;
  onBuy: (id: UpgradeIdV2) => boolean;
  onNext: () => void;
  onEmpire: () => void;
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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const fmt = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 10000 ? `${(n / 1000).toFixed(1)}K` : Math.round(n).toLocaleString('en-US'));

export class UI {
  private root: HTMLElement;
  private levelPill: HTMLElement;
  private progressBar: HTMLElement;
  private moneyText: HTMLElement;
  private moneyBox: HTMLElement;
  private valueBox: HTMLElement;
  private valueText: HTMLElement;
  private multText: HTMLElement;
  private recipeBox: HTMLElement;
  private chips = new Map<string, { root: HTMLElement; cnt: HTMLElement; last: number }>();
  private toasts: HTMLElement;
  private hint: HTMLElement;
  private hintText: HTMLElement;
  private floats: HTMLElement[] = [];
  private floatIdx = 0;
  private floatState: Array<{ x: number; y: number; t: number; life: number; vy: number; active: boolean }> = [];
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
  private topEl: HTMLElement;
  private modal: HTMLElement | null = null;
  private modalQueue: Array<() => HTMLElement> = [];
  onPause: (() => void) | null = null;
  /** Ready-screen menu buttons. */
  onMenu: ((item: 'empire' | 'levels' | 'settings') => void) | null = null;
  /** UI sound hook (clicks, panel open/close, errors). */
  onSfx: ((id: SfxId) => void) | null = null;

  constructor(private icons: Icons) {
    this.root = document.getElementById('ui')!;
    const top = el('div', 'hud-top');
    this.topEl = top;
    const pause = el('button', 'btn blue round', '❚❚');
    pause.style.fontSize = '16px';
    pause.setAttribute('aria-label', 'Pause');
    pause.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.onPause?.(); });
    this.moneyBox = el('div', 'money outline', '<span class="coin">$</span><span></span>');
    this.moneyText = this.moneyBox.querySelector('span:last-child')!;
    this.moneyTickEl = el('div', 'money-tick outline');
    const moneyWrap = el('div', 'money-wrap');
    moneyWrap.append(this.moneyBox, this.moneyTickEl);
    top.append(pause, moneyWrap);
    this.menu = el('div', 'menu-side');
    const items: Array<['empire' | 'levels' | 'settings', string, string]> = [['empire', '🏙️', 'Empire'], ['levels', '🗺️', 'Levels'], ['settings', '⚙️', 'Settings']];
    for (const [id, icon, label] of items) {
      const b = el('button', `menu-btn m-${id}`, `<span class="ic">${icon}</span><span class="lb">${label}</span>`);
      b.setAttribute('aria-label', label);
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); this.onMenu?.(id); });
      this.menu.append(b);
    }
    const center = el('div', 'hud-center');
    this.levelPill = el('div', 'pill outline', 'LEVEL 1');
    const prog = el('div', 'progress', '<i></i>');
    this.progressBar = prog.firstElementChild as HTMLElement;
    center.append(this.levelPill, prog);
    this.valueBox = el('div', 'value', '<span class="coin">$</span><span class="v">0</span><span class="mult"></span>');
    this.valueText = this.valueBox.querySelector('.v')!;
    this.multText = this.valueBox.querySelector('.mult')!;
    this.recipeBox = el('div', 'recipes');
    this.setRecipes(RECIPES.slice(0, 3));
    this.toasts = el('div', 'toasts');
    this.hint = el('div', 'hint outline hidden', '<div class="track"><div class="arrows"></div><div class="hand">👆</div></div><div class="txt">Drag to Move</div>');
    this.hintText = this.hint.querySelector('.txt')!;
    this.vignette = el('div', 'vignette');
    this.shieldFx = el('div', 'shieldfx', '<span>🛡️</span>');
    this.root.append(this.vignette, this.shieldFx, top, center, this.valueBox, this.recipeBox, this.toasts, this.hint, this.menu);
    this.hudEls = [center, this.valueBox, this.recipeBox, pause];
    for (let i = 0; i < 24; i++) {
      const f = el('div', 'float outline');
      f.style.opacity = '0';
      this.root.append(f);
      this.floats.push(f);
      this.floatState.push({ x: 0, y: 0, t: 0, life: 1, vy: 0, active: false });
    }
  }

  // ------------------------------------------------------------ HUD
  setHudVisible(v: boolean): void {
    for (const e of this.hudEls) e.classList.toggle('hidden', !v);
  }
  /** Whole HUD incl. money (hidden on the Empire screen, which has its own header). */
  setTopVisible(v: boolean): void { this.topEl.classList.toggle('gone', !v); }
  /** Ready-screen menu (Empire / Levels / Settings). */
  setMenuVisible(v: boolean): void { this.menu.classList.toggle('hidden', !v); }
  /** Small "+$X" under the money counter (passive income ticks). */
  moneyTick(amount: number): void {
    this.moneyTickEl.textContent = `+$${fmt(amount)}`;
    this.moneyTickEl.animate([
      { opacity: 0, transform: 'translateY(-4px) scale(.8)' },
      { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.2 },
      { opacity: 1, transform: 'translateY(2px)', offset: 0.7 },
      { opacity: 0, transform: 'translateY(8px)' },
    ], { duration: 1300, easing: 'ease-out' });
  }
  /** Obstacle Protection: blue shield pulse (separate from the red hit vignette). */
  shield(): void {
    this.shieldFx.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' });
    (this.shieldFx.firstElementChild as HTMLElement).animate([
      { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 },
      { transform: 'translate(-50%, -50%) scale(1.15)', opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
    ], { duration: 650, easing: 'ease-out' });
  }
  setLevel(n: number): void { this.levelPill.textContent = `LEVEL ${n}`; }
  setProgress(f: number): void { this.progressBar.style.width = `${Math.max(0, Math.min(1, f)) * 100}%`; }
  /** Sets the true balance. Coins still in flight stay excluded until they land. */
  setMoney(m: number, instant = true): void {
    this.targetMoney = m;
    // spending while coins are still flying: never hold back more than the balance
    if (this.pendingMoney > m) this.pendingMoney = Math.max(0, m);
    if (instant) this.shownMoney = Math.min(this.shownMoney, m - this.pendingMoney);
    if (instant && this.pendingMoney <= 0) this.shownMoney = m;
    this.renderMoney();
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
      if (this.pendingAge > 4) this.pendingMoney = 0; // safety: coins never arrived (tab hidden)
    }
    const goal = this.targetMoney - this.pendingMoney;
    if (this.shownMoney === goal) return;
    const next = this.shownMoney + (goal - this.shownMoney) * (1 - Math.exp(-FEEL.money.countRate * dt));
    this.shownMoney = Math.abs(goal - next) < 0.5 ? goal : next;
    this.renderMoney();
  }
  private punchMoney(): void {
    this.moneyBox.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.35 }, { transform: 'scale(1)' }],
      { duration: 180, easing: 'ease-out' });
  }
  /** Brief colored screen-edge flash (bad events). Never covers the center of the screen. */
  flash(color = '#ff3b30', strength = 0.55): void {
    this.vignette.style.setProperty('--vc', color);
    this.vignette.animate([{ opacity: strength }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
  }
  private lastValue = -1;
  setValue(v: number, mult: number): void {
    const r = Math.round(v);
    if (r !== this.lastValue) {
      if (r > this.lastValue && this.lastValue >= 0) {
        this.valueBox.classList.add('bump');
        setTimeout(() => this.valueBox.classList.remove('bump'), 110);
      }
      this.lastValue = r;
      this.valueText.textContent = fmt(r);
    }
    const m = mult.toFixed(2).replace(/\.?0+$/, '');
    this.multText.textContent = Math.abs(mult - 1) > 0.001 ? `x${m}` : '';
    this.multText.style.color = mult < 1 ? '#ff4b3e' : '#20a548';
  }
  /** Rebuilds the HUD recipe chips (the kitchen's featured recipes, max 4). */
  setRecipes(list: RecipeDef[]): void {
    const key = list.map((r) => r.id).join(',');
    if (key === this.recipeKey) return;
    this.recipeKey = key;
    this.recipeList = list;
    this.recipeBox.innerHTML = '';
    this.chips.clear();
    for (const r of list.slice(0, 4)) {
      const c = el('div', 'chip');
      const imgs = Object.keys(r.needs).map((t) => {
        const tok = t as RecipeToken;
        const n = r.needs[tok]!;
        const src = this.icons[TOKEN_ICON[tok]];
        const icon = src ? `<img src="${src}" alt="">` : `<span class="emo">${TOKEN_EMOJI[tok]}</span>`;
        return `${icon}${n > 1 ? `<small>x${n}</small>` : ''}`;
      }).join('');
      c.innerHTML = `${imgs}<span class="cnt">0</span>`;
      c.title = r.name;
      this.recipeBox.append(c);
      this.chips.set(r.id, { root: c, cnt: c.querySelector('.cnt')!, last: 0 });
    }
  }
  private recipeKey = '';
  private recipeList: RecipeDef[] = [];

  setRecipeCounts(counts: Record<string, number>): void {
    for (const [id, c] of this.chips) {
      const n = counts[id] ?? 0;
      c.cnt.textContent = `${n}`;
      c.root.classList.toggle('done', n > 0);
      if (n > c.last) {
        c.root.classList.add('pop');
        setTimeout(() => c.root.classList.remove('pop'), 220);
      }
      c.last = n;
    }
  }
  resetRun(): void {
    this.lastValue = -1;
    for (const c of this.chips.values()) c.last = 0;
    this.toasts.innerHTML = '';
  }

  toast(recipeId: string, title: string, bonus: number): void {
    const r = this.recipeList.find((x) => x.id === recipeId) ?? RECIPES.find((x) => x.id === recipeId);
    const icon = this.icons.burger;
    const t = el('div', 'toast', `<img src="${icon}" alt=""><span>${title}</span><b>+$${bonus}</b>`);
    if (r) t.style.borderLeft = `5px solid ${r.color}`;
    this.toasts.prepend(t);
    while (this.toasts.children.length > 3) this.toasts.lastElementChild!.remove();
    setTimeout(() => t.remove(), 2200);
  }

  /** Short gameplay tip (tutorial through play). */
  toastTip(text: string): void {
    if (!text) return;
    const t = el('div', 'toast tipToast', `<span>${text}</span>`);
    this.toasts.prepend(t);
    while (this.toasts.children.length > 3) this.toasts.lastElementChild!.remove();
    setTimeout(() => t.remove(), 2200);
  }

  showHint(show: boolean, text = 'Drag to Move'): void {
    this.hintText.textContent = text;
    this.hint.classList.toggle('hidden', !show);
  }

  // ------------------------------------------------------------ floating texts
  float(x: number, y: number, text: string, color = '#fff', size = 20, life = 0.8): void {
    const i = this.floatIdx;
    this.floatIdx = (this.floatIdx + 1) % this.floats.length;
    const f = this.floats[i];
    f.textContent = text;
    f.style.color = color;
    f.style.fontSize = `${size}px`;
    const s = this.floatState[i];
    s.x = x; s.y = y; s.t = 0; s.life = life; s.vy = -70; s.active = true;
  }
  updateFloats(dt: number): void {
    this.updateMoney(dt);
    for (let i = 0; i < this.floats.length; i++) {
      const s = this.floatState[i];
      if (!s.active) continue;
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) { s.active = false; this.floats[i].style.opacity = '0'; continue; }
      s.y += s.vy * dt;
      s.vy *= Math.exp(-2.5 * dt);
      const sc = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15));
      this.floats[i].style.opacity = `${k > 0.7 ? (1 - k) / 0.3 : 1}`;
      this.floats[i].style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%) scale(${sc})`;
    }
  }

  /** Coins burst from a screen point and fly to the money counter one by one, crediting `total`
   *  (which must have been reserved with holdMoney) as they land. */
  flyCoins(fromX: number, fromY: number, count: number, total: number, onCoin: () => void, done: () => void): void {
    const target = this.moneyBox.getBoundingClientRect();
    const tx = target.left + 18, ty = target.top + target.height / 2;
    let finished = 0;
    let credited = 0;
    for (let i = 0; i < count; i++) {
      const c = el('div', 'coin flycoin', '$');
      this.root.append(c);
      // burst outward, hang for a beat, then swoop to the counter along a curve
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const r = 50 + Math.random() * 60;
      const sx = fromX + Math.cos(a) * r, sy = fromY + Math.sin(a) * r * 0.7;
      const mx = sx + (tx - sx) * 0.45 + 60, my = Math.min(sy, ty) + (sy - ty) * 0.2 - 40;
      const delay = i * 55;
      const anim = c.animate([
        { transform: `translate(${fromX}px, ${fromY}px) scale(0.3) rotate(0deg)`, opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.3)' },
        { transform: `translate(${sx}px, ${sy}px) scale(1.25) rotate(160deg)`, opacity: 1, offset: 0.32, easing: 'ease-in' },
        { transform: `translate(${mx}px, ${my}px) scale(1.05) rotate(300deg)`, opacity: 1, offset: 0.68, easing: 'ease-in' },
        { transform: `translate(${tx}px, ${ty}px) scale(0.7) rotate(360deg)`, opacity: 1 },
      ], { duration: 820, delay, fill: 'both' });
      anim.onfinish = () => {
        c.remove();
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

  // ------------------------------------------------------------ panels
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
  }): void {
    this.closeOverlay();
    this.onSfx?.('open');
    const o = el('div', 'overlay');
    const p = el('div', 'panel');
    p.innerHTML = `<h1>Paused</h1>`;
    const list = el('div', 'menu-list');
    const resume = el('button', 'btn', '▶ Resume');
    const restart = el('button', 'btn gray', '↻ Restart Level');
    resume.onclick = () => { this.onSfx?.('close'); this.closeOverlay(); opts.onResume(); };
    restart.onclick = () => { this.closeOverlay(); opts.onRestart(); };
    const vols = el('div', 'vol-list');
    vols.append(this.volumeRow('sfx', '🔊', 'Sound', opts.sfx, opts.onVolume), this.volumeRow('music', '🎵', 'Music', opts.music, opts.onVolume));
    list.append(resume, vols, restart);
    p.append(list);
    o.append(p);
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(o);
    this.overlay = o;
  }

  /** Mute toggle + 0-100 % slider. */
  private volumeRow(kind: 'sfx' | 'music', icon: string, name: string, v: VolumeSetting,
    onVolume: (kind: 'sfx' | 'music', v: VolumeSetting, commit: boolean) => void): HTMLElement {
    const row = el('div', 'vol-row');
    const mute = el('button', 'vol-mute');
    mute.setAttribute('aria-label', `${name} on/off`);
    const label = el('span', 'vol-name', name);
    const slider = el('input', 'vol-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.setAttribute('aria-label', `${name} volume`);
    const pct = el('span', 'vol-pct');
    const render = () => {
      const audible = v.on && v.volume > 0;
      mute.textContent = audible ? icon : '🔇';
      mute.classList.toggle('off', !audible);
      slider.value = `${Math.round(v.volume * 100)}`;
      slider.style.setProperty('--fill', `${v.on ? v.volume * 100 : 0}%`);
      slider.classList.toggle('off', !v.on);
      pct.textContent = v.on ? `${Math.round(v.volume * 100)}%` : 'OFF';
    };
    mute.onclick = () => {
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
    row.append(mute, label, slider, pct);
    return row;
  }

  showResults(opts: ResultsOpts): void {
    this.closeOverlay();
    const o = el('div', 'overlay results');
    const p = el('div', 'panel');
    p.innerHTML = `<h1>Burger Sold!</h1>`;
    const rows = el('div', 'rows');
    opts.data.rows.forEach((r, i) => {
      const row = el('div', `row${r.neg ? ' neg' : ''}`, `<span>${r.label}</span><span>${r.value}</span>`);
      row.style.animationDelay = `${i * 70}ms`;
      rows.append(row);
    });
    const total = el('div', 'total', `<span class="coin">$</span><span class="tv">0</span>`);
    const tv = total.querySelector('.tv')!;
    p.append(rows, total);
    const goal = el('button', 'goal');
    goal.addEventListener('click', (e) => {
      e.stopPropagation();
      const g = opts.goal();
      if (g && (g.kind === 'business' || g.kind === 'stage')) { this.onSfx?.('click'); opts.onEmpire(); }
    });
    const h2 = el('h2', '', 'Upgrades');
    const ups = el('div', 'ups');
    const refresh = () => {
      ups.innerHTML = '';
      for (const u of opts.upgrades()) {
        const isMax = u.cost === null;
        const cls = !u.unlocked ? ' locked' : isMax ? ' max' : u.affordable ? '' : ' cant';
        const b = el('button', `up${cls}`);
        b.dataset.id = u.id;
        b.setAttribute('aria-disabled', u.unlocked && !isMax && u.affordable ? 'false' : 'true');
        const fx = u.nextEffect !== null ? `${effectText(u.id, u.effect)} → <b>${effectText(u.id, u.nextEffect)}</b>` : effectText(u.id, u.effect);
        const cost = !u.unlocked ? `<span class="cost lock">🔒 ${u.lockText}</span>`
          : isMax ? '<span class="cost">MAX</span>' : `<span class="cost"><span class="coin">$</span>${fmt(u.cost!)}</span>`;
        b.innerHTML = `<span class="ic">${u.unlocked ? UPGRADE_ICON[u.id] : '🔒'}</span><span class="nm">${u.name}</span>` +
          `<span class="lv">Lv ${u.level}/${u.max}</span><span class="fx">${u.unlocked ? fx : '&nbsp;'}</span>${cost}`;
        b.onclick = (e) => {
          e.stopPropagation();
          if (!u.unlocked || isMax || !u.affordable || !opts.onBuy(u.id)) {
            this.onSfx?.('error');
            b.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 160 });
            return;
          }
          refresh();
          ups.querySelector(`[data-id="${u.id}"]`)?.classList.add('flash');
        };
        ups.append(b);
      }
      this.renderGoal(goal, opts.goal());
    };
    refresh();
    p.append(goal, h2, ups);
    const actions = el('div', 'actions');
    const empire = el('button', 'btn blue small', '🏙️ Empire');
    empire.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); opts.onEmpire(); };
    const levels = el('button', 'btn gray small', '🗺️ Levels');
    levels.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); opts.onLevels(); };
    const next = el('button', 'btn next', 'Next Level ▶');
    next.onclick = (e) => { e.stopPropagation(); opts.onNext(); };
    actions.append(empire, levels, next);
    p.append(actions, el('div', 'tip', 'Space / Enter = Next Level'));
    o.append(p);
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(o);
    this.overlay = o;
    // count-up animation for total
    const start = performance.now();
    const dur = 700;
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / dur);
      tv.textContent = fmt(opts.data.total * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
      else {
        const r = total.getBoundingClientRect();
        opts.onTotalShown(r.left + r.width / 2, r.top + r.height / 2);
      }
    };
    requestAnimationFrame(step);
    (this.overlay as HTMLElement & { refresh?: () => void }).refresh = refresh;
  }

  /** Next-goal strip (spec "Next-goal rule"): one nearest goal. */
  private renderGoal(g: HTMLElement, goal: NextGoal | null): void {
    if (!goal) { g.classList.add('gone'); return; }
    g.classList.remove('gone');
    const when = (n: number | undefined) => (n === undefined ? '' : n <= 0 ? 'next level!' : `in ${n + 1} levels`);
    let icon = '🎯', main = '', side = '';
    if (goal.kind === 'kitchen') { icon = '🏪'; main = `New kitchen: <b>${goal.label}</b>`; side = when(goal.levelsAway); }
    else if (goal.kind === 'unlock') {
      icon = '🆕';
      const more = (goal.items?.length ?? 1) - 1;
      main = `<b>${goal.label}</b>${more > 0 ? ` +${more} more` : ''}`;
      side = `Level ${goal.level} · ${when(goal.levelsAway)}`;
    } else {
      icon = goal.kind === 'business' ? '🏙️' : '⬆️';
      main = `${goal.kind === 'business' ? 'Buy' : 'Upgrade'} <b>${goal.label}</b> <span class="gcost"><span class="coin">$</span>${fmt(goal.cost ?? 0)}</span>`;
      side = goal.runs === 0 ? 'Ready now! ▶' : goal.runs ? `≈ ${goal.runs} run${goal.runs > 1 ? 's' : ''}` : '';
    }
    g.className = `goal ${goal.kind}${goal.runs === 0 ? ' ready' : ''}`;
    g.innerHTML = `<span class="gi">${icon}</span><span class="gm">${main}</span><span class="gs">${side}</span>`;
  }

  refreshResults(): void {
    (this.overlay as (HTMLElement & { refresh?: () => void }) | null)?.refresh?.();
  }

  get overlayOpen(): boolean { return this.overlay !== null; }

  /** Hides the current panel without destroying it (Empire screen over the results). */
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

  /** Icon for an ingredient variant: its rendered icon, else the fallback base model's icon. */
  private variantIcon(v: string | undefined): string | null {
    if (!v) return null;
    return this.icons[v] ?? this.icons[FALLBACK_VARIANT[v as ExtVariant]?.base ?? ''] ?? null;
  }

  /** Offline income window. `onClaim` credits once and returns the amount (0 = already claimed). */
  showOffline(opts: { awayMs: number; amount: number; ratePerMin: number; capHours: number; onClaim: () => number; onCoin: () => void; onDone: () => void }): void {
    this.queueModal(() => {
      const m = el('div', 'offline');
      const p = el('div', 'panel');
      const capped = opts.awayMs >= opts.capHours * 3600_000 - 1000;
      p.innerHTML = `<h1>Welcome back!</h1><div class="off-away">You were away <b>${fmtTime(opts.awayMs)}</b></div>` +
        `<div class="off-sub">Your restaurants earned</div>` +
        `<div class="total"><span class="coin">$</span><span class="tv">${fmt(opts.amount)}</span></div>` +
        `<div class="off-note">Offline = 20% of $${fmt(opts.ratePerMin)}/min · max ${opts.capHours} h${capped ? ' (reached)' : ''}</div>`;
      const claim = el('button', 'btn primary', 'Claim');
      claim.onclick = (e) => {
        e.stopPropagation();
        if (claim.disabled) return;
        claim.disabled = true;
        const amount = opts.onClaim();
        const r = (p.querySelector('.total') as HTMLElement).getBoundingClientRect();
        if (amount > 0) {
          this.holdMoney(amount);
          this.flyCoins(r.left + r.width / 2, r.top + r.height / 2, Math.min(24, 8 + Math.floor(Math.log10(amount + 1) * 3)), amount, opts.onCoin, opts.onDone);
        }
        this.closeModal(m);
      };
      const actions = el('div', 'actions');
      actions.append(claim);
      p.append(actions);
      m.append(p);
      return m;
    });
  }

  /** "NEW!" popup for everything unlocked at once (kitchens get the big variant). */
  showUnlocks(list: UnlockEntry[], onClose: () => void): void {
    if (!list.length) return;
    this.queueModal(() => {
      const kitchen = list.find((u) => u.kind === 'kitchen');
      const m = el('div', `unlock${kitchen ? ' kitchen' : ''}`);
      const p = el('div', 'panel');
      p.append(el('div', 'rays'));
      if (kitchen) {
        p.append(el('div', 'unlock-kind', KIND_LABEL.kitchen), el('div', 'unlock-hero', `<span class="ic">${kitchen.emoji}</span><span class="nm">${kitchen.name}</span><span class="tx">${kitchen.text}</span>`));
      } else {
        p.append(el('h1', '', list.length > 1 ? 'New Unlocks!' : 'New Unlock!'));
      }
      const box = el('div', 'unlock-list');
      const items = list.filter((u) => u !== kitchen);
      for (const u of items.slice(0, 6)) {
        const src = this.variantIcon(u.variant);
        const icon = src ? `<img src="${src}" alt="">` : `<span class="emo">${u.emoji}</span>`;
        box.append(el('div', `unlock-item ${u.kind}`, `<span class="ic">${icon}</span><span class="tt"><span class="kd">${KIND_LABEL[u.kind]}</span><span class="nm">${u.name}</span><span class="tx">${u.text}</span></span>`));
      }
      if (items.length > 6) box.append(el('div', 'unlock-more', `+${items.length - 6} more`));
      if (items.length) p.append(box);
      const ok = el('button', 'btn primary', 'Awesome!');
      ok.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); this.closeModal(m); onClose(); };
      const actions = el('div', 'actions');
      actions.append(ok);
      p.append(actions);
      m.append(p);
      return m;
    });
  }

  /** Level select: one tab per kitchen (20 levels) + Endless; reached levels replayable. */
  showLevelSelect(opts: LevelSelectOpts): void {
    this.queueModal(() => {
      const m = el('div', 'levels');
      const p = el('div', 'panel');
      p.innerHTML = '<h1>Levels</h1>';
      const tabs = el('div', 'tabs');
      const grid = el('div', 'level-grid');
      const cur = opts.current + 1;
      const marks = new Map<number, string>(MILESTONES.map((x) => [x.level, x.boss ? '👑' : '⭐']));
      const sections: Array<{ id: string; name: string; from: number; to: number }> = KITCHENS.map((k) => ({ id: k.id, name: k.name, from: k.levels[0], to: k.levels[1] }));
      const endFrom = ENDLESS.startsAfterLevel + 1;
      sections.push({ id: 'endless', name: 'Endless', from: endFrom, to: Math.max(endFrom + 19, Math.min(cur + 10, opts.maxReached + 10)) });
      const show = (i: number) => {
        tabs.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
        const sec = sections[i];
        grid.innerHTML = '';
        if (sec.id === 'endless' && opts.maxReached < endFrom) {
          grid.append(el('div', 'level-note', `🔒 Finish level ${ENDLESS.startsAfterLevel} to unlock Endless`));
          return;
        }
        for (let lv = sec.from; lv <= sec.to; lv++) {
          const open = lv <= opts.maxReached;
          const mark = lv <= ENDLESS.startsAfterLevel ? marks.get(lv) ?? '' : lv % 10 === 0 ? '⭐' : '';
          const b = el('button', `lv${open ? '' : ' locked'}${lv === cur ? ' current' : ''}`, `<span class="n">${open ? lv : '🔒'}</span>${mark ? `<span class="mk">${mark}</span>` : ''}`);
          b.setAttribute('aria-label', `Level ${lv}${open ? '' : ' (locked)'}`);
          b.onclick = (e) => {
            e.stopPropagation();
            if (!open) { this.onSfx?.('error'); return; }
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
        const t = el('button', `tab${reached ? '' : ' locked'}`, `${reached ? '' : '🔒 '}${sec.name.replace(' Burger Kitchen', '').replace(' Restaurant', '')}`);
        t.onclick = (e) => { e.stopPropagation(); this.onSfx?.('click'); show(i); };
        tabs.append(t);
      });
      const close = el('button', 'btn gray primary', 'Close');
      close.onclick = (e) => { e.stopPropagation(); this.onSfx?.('close'); this.closeModal(m); };
      const actions = el('div', 'actions');
      actions.append(close);
      p.append(tabs, grid, actions);
      m.append(p);
      show(initial);
      return m;
    });
  }

  /** Sound settings from the ready screen (same controls as the pause menu). */
  showSettings(opts: { sfx: VolumeSetting; music: VolumeSetting; onVolume: (kind: 'sfx' | 'music', v: VolumeSetting, commit: boolean) => void }): void {
    this.onSfx?.('open');
    this.queueModal(() => {
      const m = el('div', 'settings');
      const p = el('div', 'panel');
      p.innerHTML = '<h1>Settings</h1>';
      const vols = el('div', 'vol-list');
      vols.append(this.volumeRow('sfx', '🔊', 'Sound', opts.sfx, opts.onVolume), this.volumeRow('music', '🎵', 'Music', opts.music, opts.onVolume));
      const close = el('button', 'btn primary', 'Done');
      close.onclick = (e) => { e.stopPropagation(); this.onSfx?.('close'); this.closeModal(m); };
      const actions = el('div', 'actions');
      actions.append(close);
      p.append(vols, actions);
      m.append(p);
      return m;
    });
  }
}
