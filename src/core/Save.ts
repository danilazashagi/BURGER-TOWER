import type { Platform } from '../platform/Platform';
import { BALANCE, type UpgradeId } from '../config/balance';

export interface SaveData {
  version: 1;
  level: number; // 0-based, unbounded (levels loop after the last config)
  money: number;
  totalEarned: number;
  upgrades: Record<UpgradeId, number>;
  sound: boolean;
  music: boolean;
}

const KEY = 'burgerTower.save.v1';

function defaults(): SaveData {
  return {
    version: 1,
    level: 0,
    money: 0,
    totalEarned: 0,
    upgrades: { startIngredients: 0, burgerValue: 0, multiplier: 0 },
    sound: true,
    music: true,
  };
}

export class Save {
  data: SaveData;
  constructor(private platform: Platform) {
    this.data = defaults();
    const raw = platform.getItem(KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        this.data = { ...defaults(), ...parsed, upgrades: { ...defaults().upgrades, ...(parsed.upgrades ?? {}) } };
      } catch { /* corrupted: keep defaults */ }
    }
  }
  write(): void {
    this.platform.setItem(KEY, JSON.stringify(this.data));
  }
  reset(): void {
    this.data = defaults();
    this.write();
  }
  get totalUpgradeLevels(): number {
    const u = this.data.upgrades;
    return u.startIngredients + u.burgerValue + u.multiplier;
  }
  /** Kiosk visual tier, derived from progression. */
  get kioskTier(): number {
    let tier = 0;
    BALANCE.kioskTiers.forEach((need, i) => { if (this.totalUpgradeLevels >= need) tier = i; });
    return tier;
  }
}
