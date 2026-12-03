// DOM layer of the Restaurant Empire screen: header (back, money, total $/min), one floating tag per
// plot (projected from the 3D scene every frame), and the business card with Buy / Upgrade.

import type { SfxId } from '../audio/Audio';
import type { BusinessId } from '../config/economy';
import type { BusinessInfo } from '../meta/Empire';
import { BUSINESS_EMOJI } from '../meta/Unlocks';
import { fmt } from './UI';

export interface EmpireUIOpts {
  infos: () => BusinessInfo[];
  money: () => number;
  /** Total passive $/min incl. the Business Income upgrade. */
  incomePerMin: () => number;
  /** Business Income multiplier (card shows the effective $/min). */
  incomeMult: () => number;
  /** Buys the business or its next stage; true on success. */
  onBuy: (id: BusinessId) => boolean;
  onSelect: (id: BusinessId | null) => void;
  onBack: () => void;
  onSfx: (id: SfxId) => void;
  /** Screen anchor of plot i (CSS px). */
  project: (i: number, out: { x: number; y: number; on: boolean }) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const stars = (n: number, max: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, max - n));
const perMin = (v: number) => `$${fmt(v)}/min`;

export class EmpireUI {
  private root: HTMLElement;
  private moneyText: HTMLElement;
  private incomeText: HTMLElement;
  private tagsBox: HTMLElement;
  private tags: Array<{ root: HTMLElement; x: number; y: number; on: boolean; key: string }> = [];
  private card: HTMLElement;
  private opts: EmpireUIOpts | null = null;
  private selected: BusinessId | null = null;
  private shownMoney = -1;
  private shownIncome = -1;
  private anchor = { x: 0, y: 0, on: false };

  constructor(parent: HTMLElement) {
    this.root = el('div', 'empire gone');
    const header = el('div', 'emp-header');
    const back = el('button', 'btn blue emp-back', '◀ Back');
    back.addEventListener('click', (e) => { e.stopPropagation(); this.opts?.onSfx('close'); this.opts?.onBack(); });
    const title = el('div', 'emp-title outline', 'Restaurant Empire');
    const stats = el('div', 'emp-stats');
    const money = el('div', 'money outline', '<span class="coin">$</span><span></span>');
    this.moneyText = money.lastElementChild as HTMLElement;
    const income = el('div', 'emp-income outline', '<span class="ic">📈</span><span></span>');
    this.incomeText = income.lastElementChild as HTMLElement;
    stats.append(money, income);
    header.append(back, title, stats);
    this.tagsBox = el('div', 'emp-tags');
    this.card = el('div', 'emp-card gone');
    this.card.addEventListener('pointerdown', (e) => e.stopPropagation());
    header.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(this.tagsBox, header, this.card);
    parent.append(this.root);
  }

  get isOpen(): boolean { return this.opts !== null; }

  show(opts: EmpireUIOpts): void {
    this.opts = opts;
    this.root.classList.remove('gone');
    this.tagsBox.innerHTML = '';
    this.tags.length = 0;
    const infos = opts.infos();
    infos.forEach((b) => {
      const t = el('button', 'emp-tag');
      t.addEventListener('pointerdown', (e) => e.stopPropagation());
      t.addEventListener('click', (e) => { e.stopPropagation(); opts.onSfx('click'); this.select(b.id); opts.onSelect(b.id); });
      this.tagsBox.append(t);
      this.tags.push({ root: t, x: -1, y: -1, on: true, key: '' });
    });
    this.shownMoney = this.shownIncome = -1;
    this.select(null);
    this.refresh();
  }

  hide(): void {
    this.opts = null;
    this.root.classList.add('gone');
    this.card.classList.add('gone');
  }

  select(id: BusinessId | null): void {
    this.selected = id;
    this.renderCard();
  }

  /** Re-reads infos (after a purchase or passive credit). */
  refresh(): void {
    const o = this.opts;
    if (!o) return;
    const infos = o.infos();
    infos.forEach((b, i) => {
      const tag = this.tags[i];
      if (!tag) return;
      const state = b.owned ? 'owned' : b.unlocked ? 'sale' : 'locked';
      const key = `${state}|${b.stage}|${b.affordable}|${b.nextCost}`;
      if (key === tag.key) return;
      tag.key = key;
      tag.root.className = `emp-tag ${state}${b.affordable ? ' afford' : ''}`;
      const ic = BUSINESS_EMOJI[b.id] ?? '🏪';
      if (b.owned) tag.root.innerHTML = `<span class="nm">${ic} ${b.name}</span><span class="st">${stars(b.stage, b.maxStage)}</span>`;
      else if (b.unlocked) tag.root.innerHTML = `<span class="nm">${ic} ${b.name}</span><span class="price"><span class="coin">$</span>${fmt(b.nextCost ?? 0)}</span>`;
      else tag.root.innerHTML = `<span class="st">🔒 Level ${b.unlockLevel}</span><span class="nm">${b.name}</span>`;
    });
    this.renderCard();
  }

  /** Per frame: tag positions (only touched when they move) and the header counters. */
  update(): void {
    const o = this.opts;
    if (!o) return;
    for (let i = 0; i < this.tags.length; i++) {
      const t = this.tags[i];
      o.project(i, this.anchor);
      const x = Math.round(this.anchor.x), y = Math.round(this.anchor.y);
      if (this.anchor.on !== t.on) { t.on = this.anchor.on; t.root.classList.toggle('gone', !t.on); }
      if (t.on && (x !== t.x || y !== t.y)) {
        t.x = x; t.y = y;
        t.root.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      }
    }
    const m = Math.floor(o.money());
    if (m !== this.shownMoney) {
      this.shownMoney = m;
      this.moneyText.textContent = fmt(m);
      this.refresh(); // affordability may have changed
    }
    const inc = Math.round(o.incomePerMin());
    if (inc !== this.shownIncome) { this.shownIncome = inc; this.incomeText.textContent = perMin(inc); }
  }

  private renderCard(): void {
    const o = this.opts;
    const id = this.selected;
    if (!o || !id) { this.card.classList.add('gone'); return; }
    const b = o.infos().find((x) => x.id === id);
    if (!b) return;
    const mult = o.incomeMult();
    this.card.classList.remove('gone');
    this.card.className = `emp-card ${b.owned ? 'owned' : b.unlocked ? 'sale' : 'locked'}`;
    const ic = BUSINESS_EMOJI[b.id] ?? '🏪';
    const head = `<div class="emp-card-head"><span class="ic">${ic}</span><div><div class="nm">${b.name}</div>` +
      `<div class="st">${b.owned ? `Stage ${b.stage}/${b.maxStage} ${stars(b.stage, b.maxStage)}` : b.unlocked ? 'For sale' : `Unlocks at Level ${b.unlockLevel}`}</div></div></div>`;
    let body = '';
    if (b.nextIncomePerMin !== null) {
      body = `<div class="emp-rate"><span>Income</span><b>${perMin(b.incomePerMin * mult)}</b><span class="arrow">→</span><b class="next">${perMin(b.nextIncomePerMin * mult)}</b></div>`;
    } else {
      body = `<div class="emp-rate"><span>Income</span><b>${perMin(b.incomePerMin * mult)}</b><span class="maxed">MAX</span></div>`;
    }
    this.card.innerHTML = `<button class="emp-close" aria-label="Close">✕</button>${head}${body}`;
    const close = this.card.querySelector('.emp-close') as HTMLElement;
    close.addEventListener('click', (e) => { e.stopPropagation(); o.onSfx('close'); this.select(null); o.onSelect(null); });
    if (b.nextCost !== null && b.unlocked) {
      const buy = el('button', `btn emp-buy${b.affordable ? '' : ' cant'}`,
        `${b.owned ? 'Upgrade' : 'Buy'} <span class="coin">$</span>${fmt(b.nextCost)}`);
      buy.setAttribute('aria-disabled', b.affordable ? 'false' : 'true');
      buy.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!o.onBuy(b.id)) {
          o.onSfx('error');
          buy.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 160 });
          return;
        }
        this.shownMoney = -1;
        this.refresh();
      });
      this.card.append(buy);
    } else if (!b.unlocked) {
      this.card.append(el('div', 'emp-lock', `🔒 Reach level ${b.unlockLevel} to buy`));
    }
  }
}
