// Platform adapter. The game only talks to this interface, so CrazyGames SDK
// (or any other portal) can be plugged in later without touching game code.

export interface Platform {
  readonly name: string;
  init(): Promise<void>;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  /** Celebration moment (CrazyGames "happytime"). */
  happyTime(): void;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class LocalPlatform implements Platform {
  readonly name: string = 'local';
  async init(): Promise<void> {}
  loadingStart(): void {}
  loadingStop(): void {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  happyTime(): void {}
  getItem(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  setItem(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* storage full / disabled */ }
  }
}

/**
 * Placeholder for the CrazyGames SDK v3 integration.
 * TODO when integrating: load https://sdk.crazygames.com/crazygames-sdk-v3.js,
 * call window.CrazyGames.SDK.init(), map the methods below to SDK.game.* and
 * SDK.data.* (cloud-synced storage). Ads are intentionally not wired yet.
 */
export class CrazyGamesPlatform extends LocalPlatform {
  override readonly name: string = 'crazygames';
}

export function createPlatform(): Platform {
  // Switch here (or by URL/env flag) once the SDK is integrated.
  return new LocalPlatform();
}
