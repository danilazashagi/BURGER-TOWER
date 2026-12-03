// DOM overlay: HUD, recipe chips, toasts, floating texts, pause & results panels.

import './style.css';
import { RECIPES, type RecipeToken } from '../config/recipes';
import { BALANCE, upgradeCost, type UpgradeId } from '../config/balance';

export type Icons = Record<string, string>;

const TOKEN_ICON: Record<RecipeToken, string> = {
  cookedPatty: 'pattyCooked', cheese: 'cheese', lettuce: 'lettuce', tomato: 'tomato', bacon: 'bacon', pickle: 'pickle',
};

export interface ResultData {
  rows: Array<{ label: string; value: string; neg?: boolean }>;
  total: number;
}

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
  private shownMoney = 0;
  onPause: (() => void) | null = null;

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
    for (const r of RECIPES) {
      const c = el('div', 'chip');
      const imgs = Object.keys(r.needs).map((t) => {
        const n = r.needs[t as RecipeToken]!;
        return `<img src="${icons[TOKEN_ICON[t as RecipeToken]]}" alt="">${n > 1 ? `<small>x${n}</small>` : ''}`;
      }).join('');
      c.innerHTML = `${imgs}<span class="cnt">0</span>`;
      c.title = r.name;
      this.recipeBox.append(c);
      this.chips.set(r.id, { root: c, cnt: c.querySelector('.cnt')!, last: 0 });
    }
    this.toasts = el('div', 'toasts');
    this.hint = el('div', 'hint outline hidden', '<div class="track"><div class="arrows"></div><div class="hand">👆</div></div><div class="txt">Drag to Move</div>');
    this.hintText = this.hint.querySelector('.txt')!;
    this.root.append(top, center, this.valueBox, this.recipeBox, this.toasts, this.hint);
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
  setMoney(m: number, instant = true): void {
    if (instant) this.shownMoney = m;
    this.moneyText.textContent = fmt(this.shownMoney);
  }
  addShownMoney(d: number): void {
    this.shownMoney += d;
    this.moneyText.textContent = fmt(this.shownMoney);
    this.moneyBox.animate([{ transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 120 });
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
    const r = RECIPES.find((x) => x.id === recipeId);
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

  /** Coins fly from a screen point to the money counter. */
  flyCoins(fromX: number, fromY: number, count: number, perCoin: number, onCoin: () => void, done: () => void): void {
    const target = this.moneyBox.getBoundingClientRect();
    const tx = target.left + 18, ty = target.top + target.height / 2;
    let finished = 0;
    for (let i = 0; i < count; i++) {
      const c = el('div', 'coin flycoin', '$');
      this.root.append(c);
      const sx = fromX + (Math.random() - 0.5) * 140, sy = fromY + (Math.random() - 0.5) * 80;
      const delay = i * 45;
      const anim = c.animate([
        { transform: `translate(${fromX}px, ${fromY}px) scale(0.3)`, opacity: 0 },
        { transform: `translate(${sx}px, ${sy}px) scale(1.25)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${tx}px, ${ty}px) scale(0.8)`, opacity: 1 },
      ], { duration: 750, delay, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'both' });
      anim.onfinish = () => {
        c.remove();
        this.addShownMoney(perCoin);
        onCoin();
        if (++finished === count) done();
      };
    }
  }

  // ------------------------------------------------------------ panels
  closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  showPause(opts: { sound: boolean; music: boolean; onResume: () => void; onRestart: () => void; onSound: () => boolean; onMusic: () => boolean }): void {
    this.closeOverlay();
    const o = el('div', 'overlay');
    const p = el('div', 'panel');
    p.innerHTML = `<h1>Paused</h1>`;
    const list = el('div', 'menu-list');
    const resume = el('button', 'btn', '▶ Resume');
    const snd = el('button', 'btn blue', '');
    const mus = el('button', 'btn blue', '');
    const restart = el('button', 'btn gray', '↻ Restart Level');
    const label = () => {
      snd.textContent = `🔊 Sound: ${opts.sound ? 'ON' : 'OFF'}`;
      mus.textContent = `🎵 Music: ${opts.music ? 'ON' : 'OFF'}`;
    };
    label();
    resume.onclick = () => { this.closeOverlay(); opts.onResume(); };
    restart.onclick = () => { this.closeOverlay(); opts.onRestart(); };
    snd.onclick = () => { opts.sound = opts.onSound(); label(); };
    mus.onclick = () => { opts.music = opts.onMusic(); label(); };
    list.append(resume, snd, mus, restart);
    p.append(list);
    o.append(p);
    o.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(o);
    this.overlay = o;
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
          if (isMax || money < cost) { b.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 160 }); return; }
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
