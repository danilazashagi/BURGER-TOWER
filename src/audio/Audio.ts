// File-based audio player. All sounds are real CC0 recordings listed in public/audio/manifest.json
// (sources/licenses: docs/AUDIO_LICENSES.md). WebAudio is only used to play and mix them; nothing is
// synthesized.
//
// Loading: the manifest and all SFX bytes are fetched right after boot (~1.0 MB). Decoding needs an
// AudioContext, which (iOS) may only be created/resumed inside a user gesture, so SFX are decoded on
// unlock(). Music is a playlist played in order (random first track): each track plays through once
// (`loop: false`) or loops to ~TRACK_TARGET_SEC (`loop: true`), then crossfades (equal power) into the
// next. The next track is fetched while the current one plays and decoded just before its crossfade.
// Decoded music of tracks not playing is dropped.
//
// Graph: voice -> sfxBus(user vol) ------------------------------\
//        track -> trackGain -> musicBus(user vol) -> duckGain ----> master -> limiter -> destination

export type SfxId =
  | 'collect' | 'collect_bun' | 'collect_meat' | 'collect_cheese' | 'collect_veg' | 'collect_bacon' | 'collect_sauce'
  | 'land' | 'sizzle' | 'grill_loop' | 'cheese' | 'sauce' | 'press' | 'slice' | 'mechanism' | 'toaster'
  | 'hit' | 'debris' | 'gate_good' | 'gate_bad' | 'recipe' | 'complete' | 'whoosh' | 'coin' | 'cash'
  | 'upgrade' | 'build' | 'click' | 'open' | 'close' | 'unlock' | 'error' | 'offline_claim'
  // finish (order pickup); optional in the manifest: callers fall back with playOr()
  | 'finish_bun' | 'serve' | 'cheer' | 'pay' | 'coin_burst' | 'serve_done'
  // town / plaza: pad_coin = one drained coin (pass the tick index as `step` for the rising pitch),
  // pad_done = stage paid, zone_open = district opens, money_tick = HUD count-up tick
  | 'pad_coin' | 'pad_done' | 'zone_open' | 'money_tick'
  // v0.3 empire: box_pickup / box_place take a rising-pitch `step` like pad_coin
  | 'box_pack' | 'box_whoosh' | 'box_pickup' | 'box_place' | 'sale' | 'worker_hire' | 'machine_pop';

interface SfxDef {
  files: string[];
  /** Per-file trims (dB) that level the variations against each other. */
  gainsDb?: number[];
  volume: number;
  cooldownMs: number;
  /** Random playback-rate spread (0.04 = +-4 %). */
  pitchJitter?: number;
  /** Random gain spread in dB (+-). */
  gainJitterDb?: number;
  /** Polyphony cap for this event (default MAX_VOICES_PER_EVENT). */
  maxVoices?: number;
  loop?: boolean;
  /** Briefly duck the music under this sound. */
  duckMusic?: boolean;
  /** Pitch rise per `step` passed to play() (semitones); default: collect events only (0.5 / 0.25). */
  stepSemitones?: number;
  /** Cap of that rise (semitones); default COMBO_MAX_SEMITONES. */
  maxSemitones?: number;
}

interface TrackDef {
  id: string;
  file: string;
  title: string;
  author: string;
  volume: number;
  /** true: loop to ~TRACK_TARGET_SEC before moving on; false: play through once, then crossfade. */
  loop: boolean;
  /** Musical length (loop length, or the end of the content); MP3 padding after it is skipped. */
  durationSec: number;
}

interface Manifest {
  sfx: Record<string, SfxDef>;
  music: TrackDef[];
}

interface Sfx {
  def: SfxDef;
  urls: string[];
  bytes: Array<ArrayBuffer | null>;
  buffers: Array<AudioBuffer | null>;
  gains: number[];
  last: number;
  lastIdx: number;
  plays: number;
}

/** One playing one-shot (pooled records; the WebAudio nodes themselves are one-shot by design). */
interface Voice {
  active: boolean;
  id: string;
  src: AudioBufferSourceNode | null;
  gain: GainNode | null;
  t0: number;
  end: number;
  vol: number;
  onEnded: (e: Event) => void;
}

interface Track {
  def: TrackDef;
  url: string;
  bytes: Promise<ArrayBuffer> | null;
}

interface MusicVoice {
  track: Track;
  src: AudioBufferSourceNode;
  gain: GainNode;
  /** ctx time at which this track should hand over to the next one. */
  switchAt: number;
}

const MAX_VOICES = 24;
const MAX_VOICES_PER_EVENT = 4;
const COMBO_SEMITONE = 0.5;
const COMBO_MAX_SEMITONES = 5;
const CROSSFADE = 3;
/** Target play time per track before moving on (whole loops). */
const TRACK_TARGET_SEC = 150;
/** Start decoding the next track this long before its crossfade. */
const DECODE_AHEAD = 12;
const DUCK_DB = -5;
const DUCK_HOLD = 0.3;
const MUSIC_POLL_MS = 500;

const dbToGain = (db: number) => Math.pow(10, db / 20);
/** Equal-power crossfade curve from `a` to `b` (fade in: sin, fade out: cos). */
const fadeCurve = (a: number, b: number, fadeIn: boolean): Float32Array => {
  const n = 32;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i / (n - 1)) * Math.PI / 2;
    out[i] = fadeIn ? b * Math.sin(p) : a * Math.cos(p);
  }
  return out;
};
/** Perceptual volume curve for the 0..1 user sliders. */
const curve = (v: number) => { const c = Math.max(0, Math.min(1, v)); return c * c; };

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private duckGain!: GainNode;
  private manifest: Manifest | null = null;
  private manifestUrl = '';
  private sfx = new Map<string, Sfx>();
  private voices: Voice[] = [];
  private activeVoices = 0;
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; level: number }>();
  private tracks: Track[] = [];
  private trackIdx = -1;
  private music: MusicVoice | null = null;
  private fading: MusicVoice | null = null;
  private nextBuffer: AudioBuffer | null = null;
  private nextDecoding = false;
  private musicTimer: number | null = null;
  private musicStarting = false;
  private preloadStarted = false;
  private sfxDecodeStarted = false;
  private hidden = false;
  private fetchedCount = 0;
  private failedCount = 0;
  private sfxOn = true;
  private musicOn = true;
  private sfxVol = 1;
  private musicVol = 1;

  constructor() {
    for (let i = 0; i < MAX_VOICES; i++) {
      const v: Voice = { active: false, id: '', src: null, gain: null, t0: 0, end: 0, vol: 0, onEnded: () => {} };
      v.onEnded = (e: Event) => { if (v.active && e.target === v.src) this.release(v); };
      this.voices.push(v);
    }
  }

  // ------------------------------------------------------------ loading

  /** Fetches the manifest and every SFX file (no decoding). Call once at boot. */
  preload(): void {
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    // Fallback gesture hooks (iOS needs touchend): unlock on the first gesture anywhere and
    // re-resume a context the OS interrupted.
    const onGesture = () => { if (!this.hidden) this.unlock(); };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, onGesture, { capture: true, passive: true });
    this.manifestUrl = new URL('audio/manifest.json', document.baseURI).href;
    fetch(this.manifestUrl)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<Manifest>; })
      .then((m) => this.onManifest(m))
      .catch((e) => console.warn('[audio] manifest failed:', e));
  }

  private onManifest(m: Manifest): void {
    this.manifest = m;
    for (const id of Object.keys(m.sfx)) {
      const def = m.sfx[id];
      const s: Sfx = {
        def,
        urls: def.files.map((f) => new URL(f, this.manifestUrl).href),
        bytes: def.files.map(() => null),
        buffers: def.files.map(() => null),
        gains: def.files.map((_, i) => dbToGain(def.gainsDb?.[i] ?? 0) * def.volume),
        last: -1e9,
        lastIdx: -1,
        plays: 0,
      };
      this.sfx.set(id, s);
      s.urls.forEach((url, i) => {
        fetch(url)
          .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
          .then((b) => {
            this.fetchedCount++;
            if (this.sfxDecodeStarted) this.decodeSfx(s, i, b);
            else s.bytes[i] = b;
          })
          .catch((e) => { this.failedCount++; console.warn('[audio] failed to load', url, e); });
      });
    }
    this.tracks = m.music.map((def) => ({ def, url: new URL(def.file, this.manifestUrl).href, bytes: null }));
    if (this.tracks.length) this.trackIdx = Math.floor(Math.random() * this.tracks.length);
    if (this.ctx) this.onContextReady();
  }

  private decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ctx!;
    return new Promise((resolve, reject) => {
      // Old Safari only has the callback form (returns undefined); modern browsers return a promise too.
      const p = ctx.decodeAudioData(data, resolve, (e) => reject(e ?? new Error('decode failed'))) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  }

  private decodeSfx(s: Sfx, i: number, bytes: ArrayBuffer): void {
    s.bytes[i] = null;
    this.decode(bytes)
      .then((b) => { s.buffers[i] = b; })
      .catch((e) => { this.failedCount++; console.warn('[audio] decode failed', s.urls[i], e); });
  }

  private fetchTrack(t: Track): Promise<ArrayBuffer> {
    if (!t.bytes) {
      t.bytes = fetch(t.url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); });
      t.bytes.catch(() => { t.bytes = null; });
    }
    return t.bytes;
  }

  // ------------------------------------------------------------ context

  /** Creates/resumes the AudioContext. Must run inside a user gesture (safe to call repeatedly). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { try { this.ctx = new AC(); } catch { return; } }
      const c = this.ctx;
      this.master = c.createGain();
      this.master.gain.value = 0.9;
      const limiter = c.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 4;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      this.master.connect(limiter).connect(c.destination);
      this.sfxBus = c.createGain();
      this.sfxBus.connect(this.master);
      this.duckGain = c.createGain();
      this.duckGain.connect(this.master);
      this.musicBus = c.createGain();
      this.musicBus.connect(this.duckGain);
      this.applyBusGains(true);
      // iOS: a silent buffer started inside the gesture fully unlocks output.
      const silent = c.createBufferSource();
      silent.buffer = c.createBuffer(1, 1, 22050);
      silent.connect(c.destination);
      silent.start(0);
      c.addEventListener('statechange', () => { if (c.state === 'running') this.updateMusic(); });
      if (this.manifest) this.onContextReady();
    }
    if (this.ctx.state !== 'running' && !this.hidden) void this.ctx.resume().catch(() => {});
  }

  private onContextReady(): void {
    if (!this.sfxDecodeStarted) {
      this.sfxDecodeStarted = true;
      for (const s of this.sfx.values()) s.bytes.forEach((b, i) => { if (b) this.decodeSfx(s, i, b); });
    }
    if (this.musicTimer === null) this.musicTimer = window.setInterval(() => this.updateMusic(), MUSIC_POLL_MS);
    this.updateMusic();
  }

  /** Suspends everything while the page is hidden. */
  suspend(s: boolean): void {
    this.hidden = s;
    if (!this.ctx) return;
    if (s) void this.ctx.suspend().catch(() => {});
    else void this.ctx.resume().catch(() => {});
  }

  // ------------------------------------------------------------ settings

  setSfx(on: boolean): void { this.sfxOn = on; this.applyBusGains(); }
  setMusic(on: boolean): void { this.musicOn = on; this.applyBusGains(); this.updateMusic(); }
  /** 0..1 slider value (perceptual curve applied here). */
  setSfxVolume(v: number): void { this.sfxVol = v; this.applyBusGains(); }
  setMusicVolume(v: number): void { this.musicVol = v; this.applyBusGains(); this.updateMusic(); }

  private get sfxLevel(): number { return this.sfxOn ? curve(this.sfxVol) : 0; }
  private get musicWanted(): boolean { return this.musicOn && this.musicVol > 0.001; }

  private applyBusGains(instant = false): void {
    const c = this.ctx;
    if (!c) return;
    const sfx = this.sfxLevel;
    const mus = this.musicOn ? curve(this.musicVol) : 0;
    if (instant) { this.sfxBus.gain.value = sfx; this.musicBus.gain.value = mus; return; }
    this.sfxBus.gain.setTargetAtTime(sfx, c.currentTime, 0.03);
    this.musicBus.gain.setTargetAtTime(mus, c.currentTime, 0.05);
  }

  // ------------------------------------------------------------ SFX

  /** True once the manifest lists this event (optional events may be missing). */
  has(id: SfxId): boolean { return this.sfx.has(id); }

  /** Plays `id`, or `fallback` when the manifest has no such event (or isn't loaded yet). */
  playOr(id: SfxId, fallback: SfxId | null): void {
    if (this.sfx.has(id)) this.play(id);
    else if (fallback) this.play(fallback);
  }

  /** Plays a one-shot. `step` (0..) raises the pitch per step (collect combo, pad coin ticks). */
  play(id: SfxId, step = 0): void {
    const c = this.ctx;
    if (!c || c.state !== 'running' || this.sfxLevel <= 0) return;
    const s = this.sfx.get(id);
    if (!s || s.def.loop) return;
    const now = c.currentTime;
    if ((now - s.last) * 1000 < s.def.cooldownMs) return;
    const idx = this.pickVariation(s);
    if (idx < 0) return;
    s.last = now;
    s.lastIdx = idx;
    s.plays++;
    const buf = s.buffers[idx]!;
    const pj = s.def.pitchJitter ?? 0;
    const gj = s.def.gainJitterDb ?? 0;
    let rate = 1 + (Math.random() * 2 - 1) * pj;
    if (step > 0) {
      const per = s.def.stepSemitones ?? (id.startsWith('collect') ? COMBO_SEMITONE * (id === 'collect' ? 1 : 0.5) : 0);
      const cap = s.def.maxSemitones ?? COMBO_MAX_SEMITONES * (id === 'collect' ? 1 : 0.5);
      if (per > 0) rate *= Math.pow(2, Math.min(cap, step * per) / 12);
    }
    const vol = s.gains[idx] * (gj ? dbToGain((Math.random() * 2 - 1) * gj) : 1);
    const v = this.allocVoice(id, s.def.maxVoices ?? MAX_VOICES_PER_EVENT, now);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfxBus);
    src.addEventListener('ended', v.onEnded);
    v.active = true; v.id = id; v.src = src; v.gain = g; v.t0 = now; v.end = now + buf.duration / rate; v.vol = vol;
    this.activeVoices++;
    src.start(now);
    if (s.def.duckMusic) this.duck(now, buf.duration);
  }

  /** Random variation, never the same one twice in a row; -1 if nothing is decoded yet. */
  private pickVariation(s: Sfx): number {
    const n = s.buffers.length;
    let ready = 0;
    for (let i = 0; i < n; i++) if (s.buffers[i] && i !== s.lastIdx) ready++;
    if (ready === 0) return s.lastIdx >= 0 && s.buffers[s.lastIdx] ? s.lastIdx : -1;
    let k = Math.floor(Math.random() * ready);
    for (let i = 0; i < n; i++) {
      if (!s.buffers[i] || i === s.lastIdx) continue;
      if (k-- === 0) return i;
    }
    return -1;
  }

  /** Free voice record; steals the oldest of this event over its cap, else the quietest/oldest overall. */
  private allocVoice(id: string, cap: number, now: number): Voice {
    let sameCount = 0;
    let oldestSame: Voice | null = null;
    let free: Voice | null = null;
    let weakest: Voice | null = null;
    let weakestScore = Infinity;
    for (const v of this.voices) {
      if (!v.active) { if (!free) free = v; continue; }
      if (v.end <= now) { this.release(v); if (!free) free = v; continue; }
      if (v.id === id) {
        sameCount++;
        if (!oldestSame || v.t0 < oldestSame.t0) oldestSame = v;
      }
      // remaining loudness estimate: quieter and closer to its end = cheaper to drop
      const score = v.vol * (v.end - now) / Math.max(0.05, v.end - v.t0);
      if (score < weakestScore) { weakestScore = score; weakest = v; }
    }
    if (sameCount >= cap && oldestSame) { this.stopVoice(oldestSame, now); return oldestSame; }
    if (free) return free;
    this.stopVoice(weakest!, now);
    return weakest!;
  }

  private stopVoice(v: Voice, now: number): void {
    if (v.gain && v.src) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(v.gain.gain.value, now);
      v.gain.gain.linearRampToValueAtTime(0, now + 0.02);
      try { v.src.stop(now + 0.03); } catch { /* already stopped */ }
    }
    this.release(v);
  }

  private release(v: Voice): void {
    if (!v.active) return;
    v.active = false;
    v.src?.removeEventListener('ended', v.onEnded);
    v.src = null;
    v.gain = null;
    this.activeVoices--;
  }

  /** Starts/stops (with a short fade) or re-levels a looping SFX. Cheap to call every frame. */
  loop(id: SfxId, on: boolean, gain = 1): void {
    const c = this.ctx;
    const cur = this.loops.get(id);
    const level = on ? Math.max(0, Math.min(1, gain)) : 0;
    if (!c || c.state !== 'running') {
      if (cur && !on) this.stopLoop(id);
      return;
    }
    if (cur) {
      if (!on || level <= 0.001) { this.stopLoop(id); return; }
      if (Math.abs(cur.level - level) > 0.02) {
        cur.level = level;
        cur.gain.gain.setTargetAtTime(level * this.loopBase(id), c.currentTime, 0.12);
      }
      return;
    }
    if (!on || level <= 0.001) return;
    const s = this.sfx.get(id);
    const buf = s?.buffers[0];
    if (!s || !buf) return;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(level * this.loopBase(id), c.currentTime, 0.12);
    src.connect(g).connect(this.sfxBus);
    src.start(c.currentTime, Math.random() * buf.duration);
    this.loops.set(id, { src, gain: g, level });
  }

  private loopBase(id: string): number { return this.sfx.get(id)?.gains[0] ?? 1; }

  private stopLoop(id: string): void {
    const cur = this.loops.get(id);
    if (!cur) return;
    this.loops.delete(id);
    const c = this.ctx;
    if (!c) return;
    cur.gain.gain.cancelScheduledValues(c.currentTime);
    cur.gain.gain.setTargetAtTime(0, c.currentTime, 0.08);
    try { cur.src.stop(c.currentTime + 0.5); } catch { /* already stopped */ }
  }

  /** Stops every looping SFX (pause, level end). */
  stopLoops(): void {
    for (const id of [...this.loops.keys()]) this.stopLoop(id);
  }

  private duck(now: number, dur: number): void {
    const g = this.duckGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(dbToGain(DUCK_DB), now, 0.04);
    g.setTargetAtTime(1, now + Math.max(DUCK_HOLD, Math.min(1.2, dur * 0.6)), 0.25);
  }

  // ------------------------------------------------------------ music

  /** Playlist driver (polled; ctx time freezes while suspended, so a paused game never switches). */
  private updateMusic(): void {
    const c = this.ctx;
    if (!c || !this.tracks.length) return;
    if (!this.musicWanted) { this.stopMusic(); return; }
    if (c.state !== 'running') return;
    const now = c.currentTime;
    if (!this.music) {
      if (!this.musicStarting) this.startTrack(this.trackIdx, false);
      return;
    }
    const nextIdx = (this.trackIdx + 1) % this.tracks.length;
    if (this.tracks.length > 1 && !this.nextBuffer && !this.nextDecoding && now >= this.music.switchAt - DECODE_AHEAD) {
      this.nextDecoding = true;
      const t = this.tracks[nextIdx];
      this.fetchTrack(t)
        .then((bytes) => { t.bytes = null; return this.decode(bytes); })
        .then((b) => { if (this.music) this.nextBuffer = b; })
        .catch((e) => console.warn('[audio] music load failed', t.url, e))
        .finally(() => { this.nextDecoding = false; });
    }
    if (this.nextBuffer && now >= this.music.switchAt) {
      this.trackIdx = nextIdx;
      this.playBuffer(this.tracks[nextIdx], this.nextBuffer, true);
      this.nextBuffer = null;
    } else if (this.tracks.length > 1 && now >= this.music.switchAt) {
      // next track not ready yet (slow network): keep looping the current one a bit longer
      this.music.switchAt = now + 1;
    }
  }

  private startTrack(idx: number, crossfade: boolean): void {
    const t = this.tracks[idx];
    this.musicStarting = true;
    this.fetchTrack(t)
      .then((bytes) => { t.bytes = null; return this.decode(bytes); })
      .then((b) => {
        this.musicStarting = false;
        if (!this.musicWanted || this.music) return;
        this.playBuffer(t, b, crossfade);
      })
      .catch((e) => { this.musicStarting = false; console.warn('[audio] music load failed', t.url, e); });
  }

  private playBuffer(t: Track, buf: AudioBuffer, crossfade: boolean): void {
    const c = this.ctx!;
    const now = c.currentTime;
    if (this.fading) this.killMusicVoice(this.fading);
    this.fading = null;
    const old = this.music;
    const src = c.createBufferSource();
    src.buffer = buf;
    const loopLen = Math.min(buf.duration, t.def.durationSec > 0 ? t.def.durationSec : buf.duration);
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = loopLen;
    const g = c.createGain();
    if (crossfade) g.gain.setValueCurveAtTime(fadeCurve(0, t.def.volume, true), now, CROSSFADE);
    else { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(t.def.volume, now + 0.6); }
    src.connect(g).connect(this.musicBus);
    src.start(now);
    // play-through tracks still loop the buffer as a fallback while a slow network delays the next one
    const loops = t.def.loop === false ? 1 : Math.max(1, Math.round(TRACK_TARGET_SEC / loopLen));
    this.music = { track: t, src, gain: g, switchAt: now + loops * loopLen - CROSSFADE };
    if (old) {
      const og = old.gain.gain;
      const from = og.value;
      og.cancelScheduledValues(now);
      try { og.setValueCurveAtTime(fadeCurve(from, 0, false), now, CROSSFADE); } catch { og.setValueAtTime(from, now); og.linearRampToValueAtTime(0, now + CROSSFADE); }
      try { old.src.stop(now + CROSSFADE + 0.05); } catch { /* already stopped */ }
      old.src.onended = () => { if (this.fading === old) this.fading = null; this.killMusicVoice(old); };
      this.fading = old;
    }
  }

  /** Disconnects a music voice and drops its decoded buffer. */
  private killMusicVoice(m: MusicVoice): void {
    try { m.src.stop(); } catch { /* already stopped */ }
    m.src.onended = null;
    m.src.disconnect();
    m.gain.disconnect();
    try { m.src.buffer = null; } catch { /* some engines reject resetting buffer; the node is unreferenced anyway */ }
  }

  private stopMusic(): void {
    const c = this.ctx;
    if (!c) return;
    for (const m of [this.music, this.fading]) {
      if (!m) continue;
      const now = c.currentTime;
      m.gain.gain.cancelScheduledValues(now);
      m.gain.gain.setTargetAtTime(0, now, 0.1);
      const dead = m;
      dead.src.onended = () => this.killMusicVoice(dead);
      try { dead.src.stop(now + 0.6); } catch { this.killMusicVoice(dead); }
    }
    this.music = null;
    this.fading = null;
    this.nextBuffer = null;
  }

  // ------------------------------------------------------------ debug

  debugInfo(): Record<string, unknown> {
    let files = 0;
    let decoded = 0;
    const plays: Record<string, number> = {};
    for (const [id, s] of this.sfx) {
      files += s.urls.length;
      for (const b of s.buffers) if (b) decoded++;
      if (s.plays) plays[id] = s.plays;
    }
    return {
      manifest: !!this.manifest,
      ctx: this.ctx?.state ?? 'none',
      sampleRate: this.ctx?.sampleRate ?? 0,
      sfxFiles: files,
      fetched: this.fetchedCount,
      decoded,
      failed: this.failedCount,
      voices: this.activeVoices,
      loops: [...this.loops.keys()],
      music: this.music ? {
        track: this.music.track.def.id,
        crossfading: !!this.fading,
        nextReady: !!this.nextBuffer,
        switchIn: +(this.music.switchAt - (this.ctx?.currentTime ?? 0)).toFixed(1),
      } : null,
      settings: { sfxOn: this.sfxOn, sfxVol: this.sfxVol, musicOn: this.musicOn, musicVol: this.musicVol },
      plays,
    };
  }

  dispose(): void {
    if (this.musicTimer !== null) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.stopLoops();
    this.stopMusic();
    void this.ctx?.close();
    this.ctx = null;
  }
}
