// DOM layer of the Restaurant Empire screen: header (back, money, total $/min), one floating tag per
// plot (projected from the 3D scene every frame), and the business card (bottom sheet on phones)
// with Buy / Upgrade. Business icons are 3D renders (render/UiIcons.ts).

import type { SfxId } from '../audio/Audio';
import type { BusinessId } from '../config/economy';
import type { BusinessInfo } from '../meta/Empire';
import { BUSINESS_EMOJI } from '../meta/Unlocks';
import type { UiIcons } from '../render/UiIcons';
import { el, fmt } from './UI';
import { G } from './glyphs';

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

const COIN = '<i class="coin"></i>';
const perMin = (v: number) => `$${fmt(v)}/min`;
const stars = (n: number, max: number) => Array.from({ length: max }, (_, i) => `<span${i < n ? ' class="on"' : ''}>${G.star}</span>`).join('');

export class EmpireUI {
  private root: HTMLElement;
  private moneyText: HTMLElement;
  private incomeText: HTMLElement;
  private tagsBox: HTMLElement;
  private tags: Array<{ root: HTMLElement; x: number; y: number; on: boolean; key: string }> = [];
  private card: HTMLElement;
  private opts: EmpireUIOpts | null = null;
  private selected: BusinessId | null = null;
  private cardKey = '';
  private shownMoney = -1;
  private shownIncome = -1;
  private anchor = { x: 0, y: 0, on: false };

  constructor(parent: HTMLElement, private ui3d: UiIcons) {
    this.root = el('div', 'empire gone');
    const header = el('div', 'emp-header');
    const back = el('button', 'ibtn ibtn-blue emp-back', `${G.back}<span>Back</span>`);
    back.setAttribute('aria-label', 'Back');
    back.addEventListener('click', (e) => { e.stopPropagation(); this.opts?.onSfx('close'); this.opts?.onBack(); });
    const title = el('div', 'emp-title', `${this.img('ui_empire', 128)}<span>Restaurant Empire</span>`);
    const stats = el('div', 'emp-stats');
    const money = el('div', 'pill money', `${COIN}<span class="num"></span>`);
    this.moneyText = money.lastElementChild as HTMLElement;
    const income = el('div', 'pill rate', `${G.up}<span class="num"></span>`);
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

  private img(name: string, size = 192): string {
    const src = this.ui3d.get(name, size);
    return src ? `<img src="${src}" alt="" draggable="false">` : '';
  }
  private bizImg(id: BusinessId, size = 192): string {
    return this.img(`biz_${id}`, size) || `<span class="emo">${BUSINESS_EMOJI[id] ?? '🏪'}</span>`;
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
    if (id !== this.selected) this.cardKey = '';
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
      const sel = b.id === this.selected;
      const key = `${state}|${b.stage}|${b.affordable}|${b.nextCost}|${sel}`;
      if (key === tag.key) return;
      tag.key = key;
      tag.root.className = `emp-tag ${state}${b.affordable ? ' afford' : ''}${sel ? ' sel' : ''}`;
      tag.root.setAttribute('aria-label', b.name);
      if (b.owned) {
        tag.root.innerHTML = `${this.bizImg(b.id, 128)}<span class="tx"><span class="nm">${b.name}</span>` +
          `${b.affordable && b.nextCost !== null ? `<span class="sub num">${G.up}${COIN}${fmt(b.nextCost)}</span>` : `<span class="stars">${stars(b.stage, b.maxStage)}</span>`}</span>`;
      } else if (b.unlocked) {
        tag.root.innerHTML = `${this.bizImg(b.id, 128)}<span class="tx"><span class="nm">${b.name}</span><span class="sub num">${COIN}${fmt(b.nextCost ?? 0)}</span></span>`;
      } else {
        tag.root.innerHTML = `${G.lock}<span class="num">Lv ${b.unlockLevel}</span>`;
      }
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
        t.root.style.transform = `translate(${x}px, ${y}px) translate(-50%, calc(-100% - 8px))`;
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
    if (!o || !id) { this.card.classList.add('gone'); this.cardKey = ''; return; }
    const b = o.infos().find((x) => x.id === id);
    if (!b) return;
    const mult = o.incomeMult();
    const key = `${id}|${b.stage}|${b.affordable}|${b.unlocked}|${b.nextCost}|${mult}`;
    if (key === this.cardKey) return; // unchanged: keep the DOM (no flicker / re-animation)
    const fresh = this.cardKey === '';
    this.cardKey = key;
    this.card.className = `emp-card ${b.owned ? 'owned' : b.unlocked ? 'sale' : 'locked'}`;
    if (!fresh) this.card.style.animation = 'none';
    else this.card.style.animation = '';
    const stage = b.owned
      ? `<div class="emp-stage">${stars(b.stage, b.maxStage)}<span class="lb">${b.stage >= b.maxStage ? 'MAX' : `Stage ${b.stage}/${b.maxStage}`}</span></div>`
      : `<div class="emp-stage">${stars(0, b.maxStage)}<span class="lb">${b.unlocked ? 'For sale' : `Level ${b.unlockLevel}`}</span></div>`;
    const head = `<div class="emp-card-head"><span class="emp-card-ic">${this.bizImg(b.id, 288)}</span><div><div class="emp-card-nm">${b.name}</div>${stage}</div></div>`;
    const rate = b.nextIncomePerMin !== null
      ? `<div class="emp-rate num"><span class="cap">Income</span>${b.owned ? `<span>${perMin(b.incomePerMin * mult)}</span>${G.arrow}` : ''}<span class="next">${perMin(b.nextIncomePerMin * mult)}</span></div>`
      : `<div class="emp-rate num"><span class="cap">Income</span><span>${perMin(b.incomePerMin * mult)}</span><span class="maxed">MAX</span></div>`;
    this.card.innerHTML = `<button class="x-btn" aria-label="Close">${G.close}</button>${head}${rate}`;
    const close = this.card.querySelector('.x-btn') as HTMLElement;
    close.addEventListener('click', (e) => { e.stopPropagation(); o.onSfx('close'); this.select(null); o.onSelect(null); this.refresh(); });
    if (b.nextCost !== null && b.unlocked) {
      const buy = el('button', `btn btn-lg emp-buy${b.affordable ? '' : ' is-off'}`,
        `<span class="lab">${b.owned ? 'UPGRADE' : 'BUY'}</span>${COIN}<span class="num">${fmt(b.nextCost)}</span>`);
      buy.setAttribute('aria-disabled', b.affordable ? 'false' : 'true');
      buy.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!o.onBuy(b.id)) {
          o.onSfx('error');
          buy.classList.remove('shake');
          void buy.offsetWidth;
          buy.classList.add('shake');
          return;
        }
        this.shownMoney = -1;
        this.cardKey = '';
        this.refresh();
        const ic = this.card.querySelector('.emp-card-ic') as HTMLElement | null;
        ic?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25) rotate(-6deg)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 450, easing: 'cubic-bezier(.3,1.6,.5,1)' });
      });
      this.card.append(buy);
    } else if (!b.unlocked) {
      this.card.append(el('div', 'emp-lock', `${G.lock}<span>Reach level ${b.unlockLevel}</span>`));
    }
  }
}
