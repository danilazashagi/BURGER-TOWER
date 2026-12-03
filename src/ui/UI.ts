// DOM overlay: HUD, recipe chips, toasts, floating texts, pause & results panels.

import './style.css';
import { RECIPES, type RecipeDef, type RecipeToken } from '../config/recipes';
import { BALANCE, upgradeCost, type UpgradeId } from '../config/balance';
import { FEEL } from '../config/feel';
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

export interface UpgradeView { id: UpgradeId; name: string; icon: string; level: number; effect: string }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const fmt = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(1)}K` : Math.round(n).toLocaleString('en-US'));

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
  onPause: (() => void) | null = null;
  /** UI sound hook (clicks, panel open/close, errors). */
  onSfx: ((id: SfxId) => void) | null = null;

  constructor(private icons: Icons) {
    this.root = document.getElementById('ui')!;
    const top = el('div', 'hud-top');
    const pause = el('button', 'btn blue round', '❚❚');
    pause.style.fontSize = '16px';
    pause.setAttribute('aria-label', 'Pause');
    pause.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.onPause?.(); });
    this.moneyBox = el('div', 'money outline', '<span class="coin">$</span><span></span>');
    this.moneyText = this.moneyBox.querySelector('span:last-child')!;
    top.append(pause, this.moneyBox);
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
    this.root.append(this.vignette, top, center, this.valueBox, this.recipeBox, this.toasts, this.hint);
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

  showResults(opts: {
    data: ResultData;
    money: () => number;
    upgrades: () => UpgradeView[];
    kiosk: () => { tier: number; progress: number; next: number | null };
    onBuy: (id: UpgradeId) => boolean;
    onNext: () => void;
    onTotalShown: (x: number, y: number) => void;
  }): void {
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
    const kioskLine = el('div', 'kiosk');
    const h2 = el('h2', '', 'Upgrades');
    const ups = el('div', 'ups');
    const refresh = () => {
      ups.innerHTML = '';
      const money = opts.money();
      for (const u of opts.upgrades()) {
        const max = BALANCE.upgrades[u.id].max;
        const cost = upgradeCost(u.id, u.level);
        const isMax = u.level >= max;
        const b = el('button', `up${isMax ? ' max' : money < cost ? ' cant' : ''}`);
        b.innerHTML = `<span class="ic">${u.icon}</span><span class="nm">${u.name}</span><span class="lv">Lv ${u.level} · ${u.effect}</span>` +
          `<span class="cost">${isMax ? 'MAX' : `<span class="coin">$</span>${fmt(cost)}`}</span>`;
        b.onclick = (e) => {
          e.stopPropagation();
          if (isMax || money < cost) { this.onSfx?.('error'); b.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 160 }); return; }
          if (opts.onBuy(u.id)) { refresh(); ups.children[opts.upgrades().findIndex((x) => x.id === u.id)]?.classList.add('flash'); }
        };
        ups.append(b);
      }
      const k = opts.kiosk();
      kioskLine.innerHTML = `🏪 Kiosk Lv ${k.tier + 1}` + (k.next !== null ? ` <span class="bar"><i style="width:${k.progress * 100}%"></i></span> <span>next: ${k.next} upgrades</span>` : ' · MAX');
    };
    refresh();
    p.append(h2, ups, kioskLine);
    const actions = el('div', 'actions');
    const next = el('button', 'btn', 'Next Level ▶');
    next.onclick = (e) => { e.stopPropagation(); opts.onNext(); };
    actions.append(next);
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

  refreshResults(): void {
    (this.overlay as (HTMLElement & { refresh?: () => void }) | null)?.refresh?.();
  }

  get overlayOpen(): boolean { return this.overlay !== null; }
}
