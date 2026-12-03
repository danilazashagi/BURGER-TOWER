// All sound effects and music are synthesized at runtime with WebAudio.
// No external audio files, so there are no licensing concerns and nothing to download.

type SfxName =
  | 'collect' | 'land' | 'sizzle' | 'sauce' | 'cheese' | 'gateGood' | 'gateBad' | 'hit'
  | 'recipe' | 'coin' | 'complete' | 'whoosh' | 'click' | 'slice' | 'press';

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private lastPlay = new Map<SfxName, number>();
  private musicTimer: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  sfxOn = true;
  musicOn = true;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? 0.75 : 0;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? 0.16 : 0;
      this.musicBus.connect(this.master);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      this.startMusic();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.75 : 0, this.ctx.currentTime, 0.02);
  }
  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.16 : 0, this.ctx.currentTime, 0.1);
  }
  suspend(s: boolean): void {
    if (!this.ctx) return;
    if (s) void this.ctx.suspend(); else void this.ctx.resume();
  }

  // ---------------------------------------------------------------- helpers
  private tone(type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, dest: AudioNode = this.sfxBus, attack = 0.005): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  private noiseHit(t: number, dur: number, vol: number, filter: BiquadFilterType, f0: number, f1: number, q = 1, dest: AudioNode = this.sfxBus): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 1;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }
  private semis(base: number, n: number): number {
    return base * Math.pow(2, n / 12);
  }

  /** Plays an effect. `level` modulates pitch for combo-based sounds. */
  play(name: SfxName, level = 0): void {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const minGap: Partial<Record<SfxName, number>> = { land: 0.04, collect: 0.03, coin: 0.035, sizzle: 0.25, hit: 0.08 };
    const last = this.lastPlay.get(name) ?? -1;
    if (minGap[name] && now - last < minGap[name]!) return;
    this.lastPlay.set(name, now);
    const t = now + 0.005;
    switch (name) {
      case 'collect': {
        const n = PENTA[Math.min(PENTA.length - 1, level)];
        const f = this.semis(520, n);
        this.tone('triangle', f, f * 1.5, t, 0.11, 0.22);
        this.tone('sine', f * 2, f * 2.2, t, 0.07, 0.07);
        break;
      }
      case 'land':
        this.tone('sine', 190, 75, t, 0.1, 0.3);
        this.noiseHit(t, 0.04, 0.08, 'lowpass', 1800, 600);
        break;
      case 'sizzle':
        this.noiseHit(t, 0.9, 0.22, 'highpass', 3500, 5000, 0.7);
        this.noiseHit(t + 0.05, 0.6, 0.1, 'bandpass', 6000, 4000, 2);
        break;
      case 'sauce':
        this.noiseHit(t, 0.35, 0.3, 'bandpass', 900, 250, 4);
        this.tone('sine', 220, 90, t + 0.05, 0.25, 0.15);
        break;
      case 'cheese':
        this.tone('sine', 300, 600, t, 0.18, 0.15);
        this.noiseHit(t, 0.25, 0.12, 'bandpass', 1200, 500, 3);
        break;
      case 'gateGood':
        [0, 4, 7, 12].forEach((s, i) => this.tone('triangle', this.semis(660, s), this.semis(660, s), t + i * 0.05, 0.16, 0.16));
        break;
      case 'gateBad':
        this.tone('sawtooth', 320, 110, t, 0.35, 0.12);
        this.tone('square', 160, 70, t, 0.3, 0.06);
        break;
      case 'hit':
        this.noiseHit(t, 0.25, 0.4, 'lowpass', 3000, 300);
        this.tone('square', 180, 60, t, 0.2, 0.12);
        break;
      case 'slice':
        this.noiseHit(t, 0.18, 0.3, 'highpass', 5000, 2500, 1);
        this.tone('sine', 1800, 900, t, 0.12, 0.08);
        break;
      case 'press':
        this.tone('sine', 120, 40, t, 0.35, 0.45);
        this.noiseHit(t, 0.2, 0.3, 'lowpass', 1500, 200);
        break;
      case 'recipe':
        this.tone('sine', 1046, 1046, t, 0.45, 0.2);
        this.tone('sine', 2093, 2093, t, 0.25, 0.05);
        this.tone('sine', 1568, 1568, t + 0.11, 0.55, 0.2);
        this.tone('sine', 3136, 3136, t + 0.11, 0.3, 0.05);
        break;
      case 'coin': {
        const f = 1400 + Math.random() * 300;
        this.tone('square', f, f, t, 0.05, 0.05);
        this.tone('square', f * 1.33, f * 1.33, t + 0.045, 0.08, 0.05);
        break;
      }
      case 'complete':
        [0, 4, 7, 12, 16].forEach((s, i) => {
          this.tone('triangle', this.semis(523, s), this.semis(523, s), t + i * 0.09, 0.4, 0.17);
          this.tone('sine', this.semis(1046, s), this.semis(1046, s), t + i * 0.09, 0.3, 0.05);
        });
        break;
      case 'whoosh':
        this.noiseHit(t, 0.4, 0.18, 'bandpass', 400, 2500, 1.5);
        break;
      case 'click':
        this.tone('sine', 900, 700, t, 0.05, 0.12);
        break;
    }
  }

  // ---------------------------------------------------------------- music
  private startMusic(): void {
    this.nextNoteTime = this.ctx!.currentTime + 0.2;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 40);
  }

  private scheduleMusic(): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const bpm = 112;
    const sixteenth = 60 / bpm / 4;
    // I - vi - IV - V in C major, two bars each 16 steps
    const chords = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
    const bassRoots = [0, -3, -7, -5];
    const melody = [12, -1, 16, -1, 14, 12, -1, 9, 7, -1, 9, -1, 12, -1, -1, -1,
                    9, -1, 12, -1, 7, -1, 4, -1, 5, -1, 7, -1, 9, -1, 7, -1,
                    5, -1, 9, -1, 12, -1, 9, 7, 5, -1, 4, -1, 5, -1, -1, -1,
                    7, -1, 11, -1, 14, -1, 12, -1, 11, -1, 7, -1, 2, -1, -1, -1];
    while (this.nextNoteTime < c.currentTime + 0.15) {
      const t = this.nextNoteTime;
      const s = this.step % 64;
      const bar = Math.floor(s / 16);
      const inBar = s % 16;
      const root = 262 * Math.pow(2, bassRoots[bar] / 12);
      if (inBar % 4 === 0 || inBar === 10) this.tone('triangle', root / 2, root / 2, t, sixteenth * 1.8, 0.5, this.musicBus);
      if (inBar === 4 || inBar === 12) {
        for (const n of chords[bar]) this.tone('square', 262 * Math.pow(2, n / 12), 262 * Math.pow(2, n / 12), t, sixteenth * 1.5, 0.05, this.musicBus, 0.01);
      }
      if (inBar % 2 === 0) this.noiseHit(t, 0.03, inBar % 4 === 2 ? 0.12 : 0.05, 'highpass', 8000, 9000, 0.5, this.musicBus);
      if (inBar === 4 || inBar === 12) this.noiseHit(t, 0.08, 0.12, 'bandpass', 1800, 1200, 1, this.musicBus);
      const m = melody[s];
      if (m >= 0) this.tone('sine', 523 * Math.pow(2, m / 12), 523 * Math.pow(2, m / 12), t, sixteenth * 1.7, 0.2, this.musicBus, 0.01);
      this.nextNoteTime += sixteenth;
      this.step++;
    }
  }

  dispose(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
  }
}
