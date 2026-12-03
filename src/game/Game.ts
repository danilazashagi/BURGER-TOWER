// Game orchestrator: state machine, player movement, collisions, camera,
// finish sequence, progression and UI wiring.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BALANCE, upgradeCost, type UpgradeId } from '../config/balance';
import { FEEL, KIND_FX_COLOR as KIND_COLOR } from '../config/feel';
import { INGREDIENTS, type CookState, type Kind } from '../config/ingredients';
import { RECIPES } from '../config/recipes';
import type { GateEffect } from '../config/segments';
import { AudioSystem, type SfxId } from '../audio/Audio';
import { Input } from '../core/Input';
import { Save } from '../core/Save';
import type { Platform } from '../platform/Platform';
import { Environment } from '../render/Environment';
import { IngredientRenderer } from '../render/IngredientRenderer';
import { buildPlate, PLATE_TOP } from '../render/IngredientModels';
import { Materials } from '../render/Materials';
import { Particles } from '../render/Particles';
import { Props } from '../render/Props';
import { renderIcons } from '../render/Icons';
import { UI, fmt, type UpgradeView } from '../ui/UI';
import { Stack, type Layer } from './Stack';
import { World, expandLevel, levelDef, validateLevel, type Gate, type Hazard, type Pickup, type Station } from './World';

type State = 'ready' | 'running' | 'finishing' | 'results' | 'paused';

const TIPS: Record<string, string> = {
  grill: '🔥 Grills cook raw patties',
  hotgrill: '⚠️ Hot grills burn cooked patties!',
  cheese: '🧀 Cheese melts onto every patty',
  sauce: '🍅 Sauce boosts burger value',
  gate: '🟩 Green gates help · 🟥 Red gates hurt',
  knife: '🔪 Knives slice tall burgers!',
  hotplate: '♨️ Hot plates burn your food',
  spoiled: '🤢 Avoid spoiled food!',
  press: '⚙️ Time the press!',
  fork: '↔️ Choose your route!',
};

/** Ingredient-specific pickup sound layered under the generic collect "plop". */
const COLLECT_SFX: Record<Kind, SfxId> = {
  bunBottom: 'collect_bun', bunTop: 'collect_bun', patty: 'collect_meat', cheese: 'collect_cheese',
  lettuce: 'collect_veg', tomato: 'collect_veg', pickle: 'collect_veg', bacon: 'collect_bacon',
};
/** Distance (track units) over which the grill loop fades in/out around a grill station. */
const GRILL_LOOP_RANGE = 10;

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const UP_COLORS = ['#ffe066', '#fff3a0', '#ffffff'];
const easeOutBack = (k: number) => { const c = 1.7; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const easeInOutCubic = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  private sun: THREE.DirectionalLight;
  private mats = new Materials();
  private env: Environment;
  private props: Props;
  private ing: IngredientRenderer;
  private particles: Particles;
  private world: World;
  private stack = new Stack();
  readonly audio = new AudioSystem();
  private input: Input;
  readonly save: Save;
  private ui!: UI;
  private plate: THREE.Mesh;
  private kiosk: THREE.Group | null = null;
  private kioskTier = -1;
  private box: THREE.Group;

  state: State = 'ready';
  private pausedFrom: State = 'running';
  levelIndex = 0;
  private d = 0;
  private x = 0;
  private targetX = 0;
  private vx = 0;
  private speed = 9;
  private combo = 0;
  private comboTimer = 0;
  private shake = 0;
  /** Hit-stop: while > 0 the whole simulation is frozen (deterministic: gameplay just resumes later). */
  private hitStop = 0;
  /** Camera kick spring (directional impulse on hits/landings). */
  private kickX = 0; private kickY = 0; private kickVX = 0; private kickVY = 0;
  /** Game-time countdown before the first-level hint hides. */
  private hintTimer = 0;
  /** Seconds since the kiosk received a sold burger (bounce). */
  private kioskPunch = 10;
  private zoomH = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private valueDirty = true;
  private valueTimer = 0;
  private recipeCounts: Record<string, number> = {};
  private finishT = 0;
  private finishFlags = { bun: false, box: false, boxed: false, lid: false, sold: false, results: false };
  private finishFrom = { d: 0, x: 0 };
  private result: { total: number; rows: Array<{ label: string; value: string; neg?: boolean }> } | null = null;
  private stackHidden = false;
  private seenTips: Set<string>;
  private hits: Pickup[] = [];
  private last = performance.now();
  private fpsAcc = 0; private fpsFrames = 0; fps = 60;
  timeScale = 1;
  autoplay = false;

  constructor(canvas: HTMLCanvasElement, private platform: Platform) {
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.save = new Save(platform);
    this.seenTips = new Set(JSON.parse(platform.getItem('burgerTower.tips') ?? '[]') as string[]);
    this.applyAudioSettings();
    this.audio.preload();

    const sky = new THREE.Color('#bfe6fb');
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 55, 170);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.4;
    this.scene.add(new THREE.HemisphereLight('#fff3e0', '#8fb6dc', 0.95));
    this.sun = new THREE.DirectionalLight('#ffeacc', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.env = new Environment(this.scene, this.mats);
    this.props = new Props(this.mats);
    this.ing = new IngredientRenderer(this.scene);
    this.particles = new Particles(this.scene);
    this.world = new World(this.scene, this.props, this.particles);
    this.plate = new THREE.Mesh(buildPlate(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.05 }));
    this.plate.castShadow = true;
    this.plate.receiveShadow = true;
    this.scene.add(this.plate);
    this.box = this.props.burgerBox();
    this.box.visible = false;
    this.scene.add(this.box);

    this.input = new Input(canvas);
    this.input.onFirstInput = () => this.onPlayerInput();
    this.stack.onLand = (l, i) => this.onLand(l, i);
    this.stack.fx = this.particles;

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.state === 'running') this.pause(); this.audio.suspend(true); }
      else this.audio.suspend(false);
    });
    this.resize();
  }

  /** Builds icons/UI (needs a live renderer) and loads the saved level. */
  start(): void {
    const icons = renderIcons(this.renderer, this.ing);
    this.ui = new UI(icons);
    this.ui.onPause = () => { this.audio.unlock(); this.pause(); };
    this.ui.onSfx = (id) => this.audio.play(id);
    this.ui.setMoney(this.save.data.money);
    this.loadLevel(this.save.data.level);
    // compile shaders up front to avoid hitches on first pickup
    this.renderer.compile(this.scene, this.camera);
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ level flow
  loadLevel(index: number): void {
    this.audio.stopLoops();
    this.levelIndex = index;
    const loop = Math.floor(index / 5);
    const lvl = this.world.build(index, 1 + loop * 0.06);
    this.env.build(lvl.length + 30);
    this.speed = lvl.def.speed;
    this.stack.reset();
    this.stackHidden = false;
    this.d = 0; this.x = 0; this.targetX = 0; this.vx = 0;
    this.combo = 0; this.comboTimer = 0;
    this.hitStop = 0; this.hintTimer = 0; this.kioskPunch = 10;
    this.kickX = this.kickY = this.kickVX = this.kickVY = 0;
    if (this.kiosk) this.kiosk.scale.setScalar(1);
    this.particles.clear();
    this.box.visible = false;
    this.result = null;
    this.recipeCounts = {};
    this.input.reset();
    this.buildKiosk(true);
    // starting ingredients: level-defined + upgrade
    const starts: Array<[Kind, CookState]> = (lvl.def.start ?? []).map((k) => [k, 0] as [Kind, CookState]);
    const cyc: Array<[Kind, CookState]> = [['cheese', 0], ['patty', 1], ['lettuce', 0], ['tomato', 0]];
    for (let i = 0; i < this.save.data.upgrades.startIngredients; i++) starts.push(cyc[i % cyc.length]);
    starts.forEach(([k, c], i) => this.stack.fly(k, c, tmpV.set((Math.random() - 0.5) * 2, 5 + Math.random(), -1), 0.25 + i * 0.1));
    this.state = 'ready';
    this.ui.closeOverlay();
    this.ui.resetRun();
    this.ui.setHudVisible(true);
    this.ui.setLevel(index + 1);
    this.ui.setMoney(this.save.data.money);
    this.ui.setProgress(0);
    this.ui.showHint(true, lvl.def.tutorial && index === 0 ? 'Drag to Move' : 'Drag to Start');
    this.valueDirty = true;
    this.snapCamera();
  }

  private buildKiosk(force: boolean): boolean {
    const tier = this.save.kioskTier;
    if (!force && tier === this.kioskTier) return false;
    const changed = tier !== this.kioskTier && this.kioskTier >= 0;
    if (this.kiosk) this.scene.remove(this.kiosk);
    const g = this.ing.geometries;
    this.kiosk = this.props.kiosk(tier, { top: g.bunTop, patty: g.pattyCooked, bottom: g.bunBottom, cheese: g.cheese, lettuce: g.lettuce }, this.ing.matMatte);
    this.kiosk.position.set(0, 0, -(this.world.finishD + 19));
    this.scene.add(this.kiosk);
    this.kioskTier = tier;
    return changed;
  }

  private onPlayerInput(): void {
    this.audio.unlock();
    if (this.state === 'ready' && !this.ui.overlayOpen) {
      this.state = 'running';
      this.platform.gameplayStart();
      const tut = this.levelIndex === 0;
      if (tut) this.hintTimer = FEEL.tutorialHintTime;
      else this.ui.showHint(false);
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.state === 'running') this.pause();
      else if (this.state === 'paused') { this.audio.play('close'); this.ui.closeOverlay(); this.resume(); }
    }
    if ((e.code === 'Space' || e.code === 'Enter') && this.state === 'results') this.nextLevel();
  }

  pause(): void {
    if (this.state !== 'running' && this.state !== 'ready') return;
    this.pausedFrom = this.state;
    this.state = 'paused';
    this.platform.gameplayStop();
    this.audio.stopLoops();
    const d = this.save.data;
    this.ui.showPause({
      sfx: { on: d.sound, volume: d.settings.sfxVolume },
      music: { on: d.music, volume: d.settings.musicVolume },
      onResume: () => this.resume(),
      onRestart: () => { this.audio.play('click'); this.loadLevel(this.levelIndex); },
      onVolume: (kind, v, commit) => {
        if (kind === 'sfx') { d.sound = v.on; d.settings.sfxVolume = v.volume; } else { d.music = v.on; d.settings.musicVolume = v.volume; }
        this.applyAudioSettings();
        if (commit) this.save.write();
      },
    });
  }

  private applyAudioSettings(): void {
    const d = this.save.data;
    this.audio.setSfxVolume(d.settings.sfxVolume);
    this.audio.setMusicVolume(d.settings.musicVolume);
    this.audio.setSfx(d.sound);
    this.audio.setMusic(d.music);
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.state = this.pausedFrom;
    if (this.state === 'running') this.platform.gameplayStart();
    this.last = performance.now();
  }

  nextLevel(): void {
    this.audio.play('click');
    this.save.data.level = this.levelIndex + 1;
    this.save.write();
    this.loadLevel(this.levelIndex + 1);
  }

  // ------------------------------------------------------------ main loop
  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const raw = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fpsAcc += raw; this.fpsFrames++;
    if (this.fpsAcc > 0.5) { this.fps = this.fpsFrames / this.fpsAcc; this.fpsAcc = 0; this.fpsFrames = 0; }
    if (this.state === 'paused') { this.renderer.render(this.scene, this.camera); return; }
    const dt = Math.min(raw, 1 / 20) * this.timeScale;
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < steps; i++) this.update(dt / steps);
    this.draw();
    this.ui.updateFloats(raw);
  };

  private update(dt: number): void {
    if (this.hitStop > 0) {
      // frozen frame: only the camera kick/shake keeps moving
      this.hitStop -= dt;
      this.updateCamera(dt);
      return;
    }
    const P = BALANCE.player;
    const lim = BALANCE.track.playerLimit;
    let delta = this.input.consume(dt);
    if (this.autoplay && this.state === 'running') delta = this.autoSteer() - this.targetX;
    if (this.state === 'ready' || this.state === 'running') {
      this.targetX = Math.max(-lim, Math.min(lim, this.targetX + delta));
    }
    if (this.state === 'running') {
      this.d += this.speed * dt;
      const nx = this.x + (this.targetX - this.x) * (1 - Math.exp(-P.steerSmoothing * dt));
      const cx = this.world.constrainX(nx, this.x, this.d);
      if (cx !== nx) this.targetX = cx; // don't keep pushing into a divider
      this.vx = (cx - this.x) / Math.max(dt, 1e-4);
      this.x = cx;
      this.checkCollisions();
      this.updateGrillLoop();
      if (this.d >= this.world.finishD) this.beginFinish();
    } else if (this.state === 'ready') {
      const nx = this.x + (this.targetX - this.x) * (1 - Math.exp(-P.steerSmoothing * dt));
      this.vx = (nx - this.x) / Math.max(dt, 1e-4);
      this.x = nx;
    } else if (this.state === 'finishing') {
      this.updateFinish(dt);
    } else {
      this.vx = 0;
    }
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) this.combo = 0;
    if (this.hintTimer > 0 && this.state === 'running') {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.ui.showHint(false);
    }
    this.stack.base.set(this.x, 0, -this.d);
    this.plate.position.copy(this.stack.base);
    this.plate.rotation.z = -this.vx * 0.012;
    const landed = this.stack.update(dt, this.vx);
    if (landed.length) this.valueDirty = true;
    this.world.update(dt, this.d, this.stack.height + PLATE_TOP);
    this.particles.update(dt);
    if (this.kiosk) {
      const big = this.kiosk.getObjectByName('bigBurger');
      if (big) big.rotation.y += dt * 0.8;
      if (this.kioskPunch < 1) {
        this.kioskPunch += dt;
        const t = this.kioskPunch;
        this.kiosk.scale.setScalar(t < 1 ? 1 + 0.1 * Math.exp(-t * 6) * Math.sin(t * 26) : 1);
      }
    }
    this.updateCamera(dt);
    this.valueTimer -= dt;
    if (this.valueDirty && this.valueTimer <= 0) this.refreshValue();
    this.ui.setProgress(this.d / this.world.finishD);
  }

  private draw(): void {
    this.ing.begin();
    this.world.render(this.ing, this.d);
    if (!this.stackHidden) this.stack.render(this.ing);
    this.ing.end();
    this.plate.visible = !this.stackHidden;
    this.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------ value & recipes
  private upgradeMult(): number {
    return 1 + this.save.data.upgrades.burgerValue * BALANCE.upgrades.burgerValue.perLevel;
  }

  private refreshValue(): void {
    this.valueDirty = false;
    this.valueTimer = 0.08;
    const rec = this.stack.recipes();
    const mult = this.stack.multiplier() * this.upgradeMult();
    this.ui.setValue((this.stack.baseValue() + rec.bonus) * mult, mult);
    if (this.state === 'running' || this.state === 'finishing') {
      for (const r of RECIPES) {
        const prev = this.recipeCounts[r.id] ?? 0;
        const now = rec.counts[r.id] ?? 0;
        if (now > prev) {
          this.ui.toast(r.id, now > 1 ? `${r.name} x${now}` : r.name, r.bonus * (now - prev));
          this.audio.play('recipe');
          const top = this.stack.topWorld(tmpV);
          this.particles.sparkle(top.x, top.y + 0.3, top.z, r.color, 16, 3.5);
        }
      }
    }
    this.recipeCounts = rec.counts;
    this.ui.setRecipeCounts(rec.counts);
  }

  // ------------------------------------------------------------ collisions
  private checkCollisions(): void {
    const lvl = this.world.level;
    const R = BALANCE.player.hitRadius;
    // pickups
    this.hits.length = 0;
    this.world.pickupsAt(this.x, this.d, this.hits);
    for (const p of this.hits) this.collect(p);
    // stations
    for (const s of lvl.stations) {
      if (s.done) continue;
      this.maybeTip(s.type, s.d);
      if (this.d > s.d + s.len) { s.done = true; continue; }
      if (this.d >= s.d + 0.6 && Math.abs(this.x - s.x) < s.w / 2 + 0.1) { s.done = true; this.triggerStation(s); }
    }
    // gates
    for (const g of lvl.gates) {
      if (g.done) continue;
      this.maybeTip('gate', g.d);
      if (this.d >= g.d) {
        g.done = true;
        if (Math.abs(this.x - g.x) < g.w / 2) {
          if (g.pair) g.pair.done = true;
          this.triggerGate(g);
        }
      }
    }
    for (const dv of lvl.dividers) this.maybeTip('fork', dv.d);
    // hazards
    for (const h of lvl.hazards) {
      if (h.done) continue;
      this.maybeTip(h.type, h.d);
      if (this.d > h.d + h.len + 0.8) { h.done = true; continue; }
      const lateral = Math.abs(this.x - h.x);
      switch (h.type) {
        case 'knife':
          if (Math.abs(this.d - h.d) < 0.5 && lateral < h.r + R * 0.6) this.hitKnife(h);
          break;
        case 'hotplate':
          if (this.d >= h.d + 0.3 && this.d <= h.d + h.len && lateral < h.w / 2 + R * 0.4) this.hitHotplate(h);
          break;
        case 'spoiled':
          if (Math.abs(this.d - h.d) < 0.6 && lateral < R * 0.8 + 0.35) this.hitSpoiled(h);
          break;
        case 'press':
          if (Math.abs(this.d - h.d) < 0.85 && lateral < h.w / 2 + R * 0.5) this.hitPress(h);
          break;
      }
    }
  }

  private maybeTip(key: string, d: number): void {
    if (this.seenTips.has(key) || d - this.d > 22 || d < this.d) return;
    this.seenTips.add(key);
    this.platform.setItem('burgerTower.tips', JSON.stringify([...this.seenTips]));
    this.ui.toastTip(TIPS[key] ?? '');
  }

  private collect(p: Pickup): void {
    p.taken = true;
    const from = tmpV2.set(p.x, 0.35, -p.d);
    if (!this.stack.fly(p.kind, p.cook, from)) return;
    const chance = this.save.data.upgrades.multiplier * BALANCE.upgrades.multiplier.perLevel;
    let bonus = false;
    if (Math.random() < chance && this.stack.fly(p.kind, p.cook, from, 0.07)) bonus = true;
    this.combo++;
    this.comboTimer = BALANCE.stack.comboWindow;
    this.audio.play('collect', Math.min(10, this.combo - 1));
    this.audio.play(COLLECT_SFX[p.kind], Math.min(10, this.combo - 1));
    this.particles.sparkle(from.x, 0.6, from.z, KIND_COLOR[p.kind], 6, 2);
    const s = this.toScreen(from.x, 1.2, from.z);
    const v = INGREDIENTS[p.kind].value;
    const val = Array.isArray(v) ? v[p.cook] : v;
    this.ui.float(s.x, s.y, bonus ? `+$${val} x2!` : `+$${val}`, bonus ? '#ffe066' : '#ffffff', bonus ? 22 : 18, 0.7);
    if (this.combo >= 5 && this.combo % 5 === 0) {
      const t = this.toScreen(this.x, this.stack.height + 1.5, -this.d);
      this.ui.float(t.x, t.y - 30, `COMBO x${this.combo}!`, '#ffd23f', 26 + Math.min(14, this.combo), 1.0);
    }
  }

  private onLand(l: Layer, index: number): void {
    this.audio.play('land');
    const p = this.stack.layerWorldPos(index, tmpV);
    const big = this.combo >= 5;
    // crumbs/dust sized by the ingredient's weight
    const w = INGREDIENTS[l.kind].height;
    const y = p.y + w * 0.5;
    this.particles.crumbs(p.x, y, p.z, KIND_COLOR[l.kind], 3 + Math.round(w * 14) + (big ? 2 : 0), 1.8 + w * 4, 0.04 + w * 0.06);
    if (w >= 0.1) this.particles.dust(p.x, y, p.z, '#fff4e0', 4 + Math.round(w * 8), 0.55, 0.07 + w * 0.2);
    if (big) this.particles.sparkle(p.x, p.y + l.h, p.z, UP_COLORS[this.combo % 3], 5, 2.5);
    if (l.kind === 'bunTop' && this.state === 'finishing') {
      // the "ding": ring + fountain of sparkles, warm screen glow, a tiny freeze and a downward kick
      this.particles.ring(p.x, p.y + 0.4, p.z, '#fff3a0', 22, 5.5, 0.1);
      this.particles.sparkle(p.x, p.y + 0.6, p.z, '#fff3a0', 26, 5);
      this.particles.dust(p.x, p.y + 0.2, p.z, '#fff4e0', 10, 0.8, 0.16);
      this.ui.flash('#fff2b0', 0.4);
      this.hitStop = Math.max(this.hitStop, FEEL.hit.stopFinish);
      this.kick(0, -1.4);
      this.audio.play('recipe');
    }
  }

  private kick(x: number, y: number): void {
    this.kickVX += x;
    this.kickVY += y;
  }

  private stackFloat(text: string, color: string, size = 26): void {
    const t = this.stack.topWorld(tmpV);
    const s = this.toScreen(t.x, t.y + 1, t.z);
    this.ui.float(s.x, s.y, text, color, size, 1.1);
  }

  private triggerStation(s: Station): void {
    const top = this.stack.topWorld(tmpV);
    switch (s.type) {
      case 'grill':
      case 'hotgrill': {
        const r = this.stack.cookAll(s.type === 'hotgrill');
        this.audio.play('sizzle');
        // the tower itself steams/sizzles layer by layer (Stack reveal sweep); here the grill flares up
        for (let i = 0; i < 4; i++) this.particles.puff(this.x, 0.3 + Math.random() * 0.6, -this.d, '#f0ebe6', 1, 0.3);
        this.particles.sparkle(this.x, 0.4, -this.d, '#ff9a2a', 14, 3);
        this.particles.grease(this.x, 0.35, -this.d, s.type === 'hotgrill' ? '#ff5a1a' : '#ffb347', 10, 3.5, 0.8);
        if (r.burnt) this.particles.darkSmoke(this.x, 0.5, -this.d, 4, 0.25, 0.8);
        if (r.burnt) this.stackFloat(`BURNT x${r.burnt}!`, '#ff5a3a');
        else if (r.cooked) this.stackFloat(`COOKED x${r.cooked}!`, '#ffcf6a');
        if (r.burnt) this.audio.play('gate_bad');
        break;
      }
      case 'cheese': {
        let n = this.stack.meltCheese();
        if (n === 0) {
          for (let i = 0; i < BALANCE.stations.cheeseFallbackSlices; i++) this.stack.fly('cheese', 0, tmpV2.set(s.x, 4, -(s.d + s.len / 2)), i * 0.1);
          n = BALANCE.stations.cheeseFallbackSlices;
        }
        this.audio.play('cheese');
        for (let i = 0; i < 18; i++) this.particles.solid.emit({ x: this.x + (Math.random() - 0.5), y: top.y + 2 + Math.random(), z: -this.d, vy: -4, size: 0.07, color: '#ffc21f', life: 0.5, gravity: 10 });
        this.stackFloat(`MELTED x${n}!`, '#ffd23f');
        break;
      }
      case 'sauce': {
        const n = this.stack.addSauce();
        this.audio.play('sauce');
        s.active = 0.7;
        const stream = s.props.stream;
        if (stream) {
          const nozzleY = 3.2 + (s.props.lift?.position.y ?? 0);
          stream.scale.y = Math.max(0.2, nozzleY - top.y);
        }
        for (let i = 0; i < 16; i++) this.particles.solid.emit({ x: top.x + (Math.random() - 0.5) * 0.8, y: top.y + 0.1, z: top.z + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, size: 0.07, color: '#d9261a', life: 0.6, gravity: 14 });
        this.stackFloat(`SAUCE +${Math.round(BALANCE.stations.sauceMultiplier * 100)}%${n ? '' : ''}`, '#ff6a5a');
        break;
      }
    }
    this.valueDirty = true;
  }

  private triggerGate(g: Gate): void {
    const G = BALANCE.gates;
    const from = tmpV2.set(g.x, 2.2, -g.d);
    const info = Props.gateInfo(g.effect);
    const good = info.good;
    this.audio.play(good ? 'gate_good' : 'gate_bad');
    this.world.flashGate(g);
    this.particles.sparkle(this.x, 1.5, -this.d, good ? '#5dff7a' : '#ff5a4a', 22, 4);
    this.particles.ring(this.x, 0.6, -this.d, good ? '#7dff96' : '#ff6a5a', 16, 4.5);
    if (!good) this.ui.flash('#ff3b30', 0.45);
    this.stackFloat(info.label, good ? '#5dff7a' : '#ff6a5a', 34);
    const e: GateEffect = g.effect;
    let stagger = 0;
    // items pop out of different spots on the gate panel and arc onto the stack
    const fly = (k: Kind, c: CookState) => {
      from.set(g.x + (Math.random() - 0.5) * (g.w - 0.9), 1.3 + Math.random() * 1.5, -g.d);
      if (this.stack.fly(k, c, from, stagger)) stagger += BALANCE.stack.gateStagger;
    };
    if (e === 'add5') {
      const mix: Array<[Kind, CookState]> = [['patty', 1], ['cheese', 0], ['lettuce', 0], ['tomato', 0], ['cheese', 0]];
      for (let i = 0; i < G.addCount; i++) fly(...mix[i % mix.length]);
    } else if (e === 'x2patty') {
      const ps = this.stack.layers.filter((l) => l.kind === 'patty' && !l.spoiled).slice(-25);
      for (const l of ps) fly('patty', l.cook);
    } else if (e === 'x2cheese') {
      const n = Math.min(25, this.stack.tokens().cheese);
      for (let i = 0; i < n; i++) fly('cheese', 0);
      if (n === 0) { fly('cheese', 0); fly('cheese', 0); }
    } else if (e === 'quality') {
      this.stack.improveQuality();
    } else if (e === 'valueUp') {
      this.stack.valueMultiplier += G.valueUp;
    } else if (e === 'lose') {
      if (this.stack.loseTop(G.loseCount, 6, 'pull')) {
        this.audio.play('debris');
        this.hitStop = Math.max(this.hitStop, FEEL.hit.stopLose);
        this.kick(0, 1.6);
      }
      this.shake = 0.25;
    } else if (e === 'valueDown') {
      this.stack.valueMultiplier -= G.valueDown;
    } else if (e === 'burn') {
      this.stack.burnFraction(G.burnFraction);
      this.particles.puff(this.x, 1, -this.d, '#555', 6, 0.4);
      this.particles.grease(this.x, 0.6, -this.d, '#ff5a1a', 8, 3, 0.7);
    }
    this.valueDirty = true;
  }

  private hitKnife(h: Hazard): void {
    h.done = true;
    const side = this.x >= h.x ? 1 : -1; // layers slide off away from the blade
    const cut = this.stack.cutAbove(BALANCE.obstacles.knifeCutHeight - PLATE_TOP, BALANCE.obstacles.knifeMinCut, 'slice', side);
    if (!cut) return;
    this.audio.play('slice');
    this.audio.play('debris');
    const cy = BALANCE.obstacles.knifeCutHeight;
    this.particles.sparkle(this.x, cy, -this.d, '#ffffff', 18, 5);
    this.particles.ring(this.x, cy, -this.d, '#ffffff', 14, 5.5, 0.06);
    this.stackFloat(`-${cut} SLICED!`, '#ff5a4a', 30);
    this.ui.flash('#ff3b30', 0.4);
    this.hitStop = Math.max(this.hitStop, FEEL.hit.stopKnife);
    this.kick(side * 2.4, 0.6);
    this.shake = 0.2;
    this.valueDirty = true;
  }
  private hitHotplate(h: Hazard): void {
    h.done = true;
    const n = this.stack.burnLayers(BALANCE.obstacles.hotplateBurn, false);
    this.audio.play('sizzle');
    this.audio.play('hit');
    this.particles.puff(this.x, 0.5, -this.d, '#4a4a4a', 8, 0.4);
    this.particles.grease(this.x, 0.3, -this.d, '#ff5a1a', 12, 3.5, 0.8);
    this.stackFloat(n ? `BURNED x${n}!` : 'HOT!', '#ff5a3a');
    this.ui.flash('#ff7a1a', 0.3);
    this.kick(0, -0.8);
    this.shake = 0.15;
    this.valueDirty = true;
  }
  private hitSpoiled(h: Hazard): void {
    h.done = true;
    const n = this.stack.spoilTop(BALANCE.obstacles.spoiledLayers);
    this.audio.play('hit');
    this.particles.burst(h.x, 0.5, -h.d, '#8fbf3a', 14, 3, 0.1);
    this.particles.puff(h.x, 0.8, -h.d, '#9ccc3a', 5, 0.35);
    this.stackFloat(`SPOILED x${n}!`, '#9ccc3a');
    this.ui.flash('#8fd13a', 0.35);
    this.hitStop = Math.max(this.hitStop, FEEL.hit.stopSpoiled);
    this.kick(0, -0.8);
    this.shake = 0.12;
    this.valueDirty = true;
  }
  private hitPress(h: Hazard): void {
    const ramY = this.world.pressHeight(h);
    const top = this.stack.height + PLATE_TOP;
    if (ramY >= top) return; // passed under safely (keep checking while overlapping)
    h.done = true;
    const slam = ramY < 1.3;
    const n = slam ? this.stack.loseTop(Math.max(BALANCE.obstacles.pressLayers, this.countAbove(ramY)), 10, 'crush')
      : this.stack.cutAbove(ramY - PLATE_TOP, 1, 'crush');
    this.audio.play('press');
    if (n > 0) this.audio.play('debris');
    this.particles.burst(this.x, Math.max(0.5, ramY), -this.d, '#ffffff', 10, 4, 0.07);
    this.particles.dust(this.x, Math.max(0.3, ramY - 0.2), -this.d, '#f4efe8', 12, 0.9, 0.18);
    this.stackFloat(`-${n} CRUSHED!`, '#ff5a4a', 30);
    this.ui.flash('#ff3b30', 0.5);
    this.hitStop = Math.max(this.hitStop, FEEL.hit.stopPress);
    this.kick(0, -3.2);
    this.shake = 0.3;
    this.valueDirty = true;
  }
  private countAbove(y: number): number {
    return this.stack.count((l) => l.y + PLATE_TOP + l.h * 0.5 > y);
  }

  // ------------------------------------------------------------ finish
  /** Grill ambience that swells while the burger passes a grill station. */
  private updateGrillLoop(): void {
    let near = Infinity;
    for (const s of this.world.level.stations) {
      if (s.type !== 'grill' && s.type !== 'hotgrill') continue;
      const dist = Math.max(0, Math.abs(this.d - (s.d + s.len * 0.5)) - s.len * 0.5);
      if (dist < near) near = dist;
    }
    const k = 1 - near / GRILL_LOOP_RANGE;
    this.audio.loop('grill_loop', k > 0, k * k);
  }

  private beginFinish(): void {
    this.audio.stopLoops();
    this.state = 'finishing';
    this.platform.gameplayStop();
    this.finishT = 0;
    this.finishFlags = { bun: false, box: false, boxed: false, lid: false, sold: false, results: false };
    this.finishFrom = { d: this.d, x: this.x };
    this.ui.setHudVisible(false);
  }

  private updateFinish(dt: number): void {
    this.finishT += dt;
    const t = this.finishT;
    const F = this.world.finishD;
    const k = Math.min(1, t / 0.8);
    const e = 1 - Math.pow(1 - k, 3);
    const nd = this.finishFrom.d + (F + 7 - this.finishFrom.d) * e;
    this.world.finishClear = Math.min(60, Math.max(0, t - 0.2) * 40);
    this.vx = 0;
    this.x = this.finishFrom.x * (1 - e);
    this.d = nd;
    this.stack.frozen = true;
    if (!this.finishFlags.bun && t > 0.5 && this.stack.flyerCount === 0) {
      this.finishFlags.bun = true;
      this.audio.play('whoosh');
      const top = this.stack.topWorld(tmpV);
      this.stack.fly('bunTop', 0, tmpV2.set(top.x, top.y + 4, top.z), 0, true);
    }
    const H = this.stack.height;
    if (!this.finishFlags.box && this.finishFlags.bun && this.stack.flyerCount === 0 && t > 1.7) {
      this.finishFlags.box = true;
      this.finishFlags.boxed = false;
      this.box.visible = true;
      this.box.userData.t0 = t;
      this.computeResult();
    }
    if (this.finishFlags.box && !this.finishFlags.sold) {
      const bt = t - (this.box.userData.t0 as number);
      const bw = 2.5, bh = H + PLATE_TOP + 0.5;
      const lid = this.box.getObjectByName('lid')!;
      if (bt < 0.45) {
        const q = bt / 0.45;
        this.box.scale.set(bw, bh, bw);
        this.box.position.set(this.x, (bh + 6) * (1 - q * q), -this.d);
        lid.rotation.x = -2.0;
      } else if (bt < 0.75) {
        if (!this.finishFlags.boxed) {
          this.finishFlags.boxed = true;
          this.audio.play('box');
          this.particles.burst(this.x, 0.2, -this.d, '#ffb648', 14, 3, 0.1);
          this.particles.dust(this.x, 0.15, -this.d, '#fff4e0', 12, 1.3, 0.2);
          this.kick(0, -1.6);
          this.shake = 0.15;
        }
        this.box.position.y = 0;
        // landing squash of the box, lid slams shut with a small overshoot
        const bq = bt - 0.45;
        const sqz = 0.14 * Math.exp(-bq * 14) * Math.cos(bq * 40);
        this.box.scale.set(bw * (1 + sqz * 0.5), bh * (1 - sqz), bw * (1 + sqz * 0.5));
        const q = bq / 0.3;
        lid.rotation.x = -2.0 * (1 - easeOutBack(q));
        this.stackHidden = bt > 0.5;
      } else if (bt < 1.4) {
        this.stackHidden = true;
        lid.rotation.x = 0;
        if (!this.finishFlags.lid) {
          // boxed! a small confetti pop from the closed lid
          this.finishFlags.lid = true;
          this.audio.play('whoosh');
          const cy = Math.min(bh + 0.2, 3.5); // keep it in view even for very tall boxes
          this.particles.confettiBurst(this.x, cy, -this.d + bw * 0.5, 26, 5);
          this.particles.sparkle(this.x, cy, -this.d + bw * 0.5, '#fff3a0', 14, 4);
        }
        const q = (bt - 0.75) / 0.65;
        const e = easeInOutCubic(q);
        const s = 1 - e * 0.75;
        const kz = -(F + 19);
        this.box.scale.set(bw * s, bh * s, bw * s);
        this.box.position.set(this.x * (1 - e), Math.sin(q * Math.PI) * 4 + e * 1.6, -this.d + (kz + this.d) * e);
        this.box.rotation.y = e * Math.PI * 2;
      } else {
        this.finishFlags.sold = true;
        this.box.visible = false;
        this.box.rotation.y = 0;
        this.audio.play('complete');
        this.platform.happyTime();
        const kp = tmpV.set(0, 2.5, -(F + 19));
        this.particles.sparkle(kp.x, kp.y, kp.z, '#ffe066', 40, 7);
        this.particles.confettiBurst(kp.x, kp.y + 1, kp.z + 1.5, 60, 7);
        this.kioskPunch = 0;
        for (let i = 0; i < 30; i++) {
          const a = Math.random() * Math.PI * 2;
          this.particles.solid.emit({ x: kp.x, y: kp.y, z: kp.z + 1, vx: Math.cos(a) * 4, vy: 5 + Math.random() * 5, vz: Math.sin(a) * 2 + 2, size: 0.14, color: i % 3 ? '#ffcf1f' : '#ff6a3a', life: 1.4, gravity: 12 });
        }
      }
    }
    if (this.finishFlags.sold && !this.finishFlags.results && t - (this.box.userData.t0 as number) > 1.75) {
      this.finishFlags.results = true;
      this.showResults();
    }
  }

  private computeResult(): void {
    const s = this.stack;
    const E = BALANCE.economy;
    const ingredients = s.baseValue();
    const rec = s.recipes();
    const cooked = s.count((l) => l.kind === 'patty' && l.cook === 1 && !l.spoiled);
    const quality = cooked * E.qualityBonusPerCooked;
    const height = Math.round(s.layers.length * E.heightBonusPerLayer);
    const mult = s.multiplier() * this.upgradeMult();
    const total = Math.max(1, Math.round((ingredients + rec.bonus + quality + height) * mult));
    const recNames = RECIPES.filter((r) => rec.counts[r.id]).map((r) => `${r.name.replace(' Burger', '').replace('Cheeseburger', 'Cheese')} x${rec.counts[r.id]}`).join(', ');
    const rows = [
      { label: `🍔 Ingredients (${s.layers.length})`, value: `$${fmt(ingredients)}` },
      { label: `📜 Recipes${recNames ? ` (${recNames})` : ''}`, value: `+$${fmt(rec.bonus)}` },
      { label: `🔥 Perfectly cooked (${cooked})`, value: `+$${fmt(quality)}` },
      { label: '📏 Tower height', value: `+$${fmt(height)}` },
      { label: '✖️ Value multiplier', value: `x${mult.toFixed(2)}`, neg: mult < 1 },
    ];
    this.result = { total, rows };
    this.save.data.money += total;
    this.save.data.totalEarned += total;
    this.save.data.level = this.levelIndex + 1; // progress is kept even if the tab closes now
    this.save.write();
  }

  private upgradeViews(): UpgradeView[] {
    const u = this.save.data.upgrades;
    const U = BALANCE.upgrades;
    return [
      { id: 'startIngredients', name: 'Starting Ingredients', icon: '🥬', level: u.startIngredients, effect: `+${u.startIngredients * U.startIngredients.perLevel}` },
      { id: 'burgerValue', name: 'Burger Value', icon: '💰', level: u.burgerValue, effect: `+${Math.round(u.burgerValue * U.burgerValue.perLevel * 100)}%` },
      { id: 'multiplier', name: 'Ingredient Multiplier', icon: '✖️', level: u.multiplier, effect: `${Math.round(u.multiplier * U.multiplier.perLevel * 100)}% x2` },
    ];
  }

  private showResults(): void {
    this.state = 'results';
    const r = this.result!;
    this.ui.holdMoney(r.total); // credited coin by coin as they reach the counter
    this.ui.setMoney(this.save.data.money);
    this.ui.showResults({
      data: { rows: r.rows, total: r.total },
      money: () => this.save.data.money,
      upgrades: () => this.upgradeViews(),
      kiosk: () => {
        const tiers = BALANCE.kioskTiers;
        const tier = this.save.kioskTier;
        const lv = this.save.totalUpgradeLevels;
        if (tier >= tiers.length - 1) return { tier, progress: 1, next: null };
        const a = tiers[tier], b = tiers[tier + 1];
        return { tier, progress: (lv - a) / (b - a), next: b - lv };
      },
      onBuy: (id: UpgradeId) => this.buy(id),
      onNext: () => this.nextLevel(),
      onTotalShown: (x, y) => {
        const coins = Math.min(14, 4 + Math.floor(r.total / 40));
        this.ui.flyCoins(x, y, coins, r.total, () => this.audio.play('coin'), () => { this.ui.setMoney(this.save.data.money); this.audio.play('cash'); });
      },
    });
  }

  private buy(id: UpgradeId): boolean {
    const lvl = this.save.data.upgrades[id];
    const cost = upgradeCost(id, lvl);
    if (lvl >= BALANCE.upgrades[id].max || this.save.data.money < cost) return false;
    this.save.data.money -= cost;
    this.save.data.upgrades[id]++;
    this.save.write();
    this.ui.setMoney(this.save.data.money);
    this.audio.play('upgrade');
    if (this.buildKiosk(false)) {
      const kp = this.kiosk!.position;
      this.particles.sparkle(kp.x, 3, kp.z + 1, '#ffe066', 50, 7);
      this.audio.play('build');
      this.ui.toastTip('🏪 Kiosk upgraded!');
    }
    return true;
  }

  // ------------------------------------------------------------ camera
  private camTargets(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const C = BALANCE.camera;
    const H = this.zoomH;
    const portrait = this.camera.aspect < 1;
    const dist = (C.baseDistance + H * C.distancePerUnit) * (portrait ? 1.12 : 1);
    const z = -this.d;
    if (this.state === 'finishing' || this.state === 'results') {
      const t = this.finishT;
      const H2 = this.stack.height;
      const boxing = this.finishFlags.box && (t - (this.box.userData.t0 as number)) > 0.7;
      if (!boxing) {
        const a = Math.min(1, Math.max(0, (t - 0.2) / 1.2));
        const ang = 0.55 * (a * a * (3 - 2 * a));
        const R = Math.max(7.5, H2 * 1.1 + 5) * (portrait ? 1.25 : 1);
        outPos.set(Math.sin(ang) * R, H2 * 0.55 + 2.4, z + Math.cos(ang) * R);
        outLook.set(0, H2 * 0.45 + 0.5, z);
      } else {
        const kz = -(this.world.finishD + 19);
        outPos.set(4.5, 5.5 + (portrait ? 2 : 0), kz + 15 + (portrait ? 4 : 0));
        outLook.set(0, 3.2, kz);
      }
      return;
    }
    const lx = this.x * C.lateralFollow;
    outPos.set(lx, C.baseHeight + H * C.heightPerUnit, z + dist);
    outLook.set(lx * 0.7, H * C.lookHeightFactor, z - C.lookAhead - H * C.lookAheadPerUnit);
  }

  private snapCamera(): void {
    this.zoomH = this.stack.pendingHeight;
    this.camTargets(this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateCamera(dt: number): void {
    const C = BALANCE.camera;
    const targetH = Math.min(26, this.stack.pendingHeight);
    this.zoomH += (targetH - this.zoomH) * (1 - Math.exp(-C.zoomSmoothing * dt));
    this.camTargets(tmpV, tmpV2);
    const finishing = this.state === 'finishing' || this.state === 'results';
    const k = 1 - Math.exp(-(finishing ? 3 : C.followSmoothing) * dt);
    if (finishing) {
      this.camPos.lerp(tmpV, k);
    } else {
      // z follows exactly (no lag jitter), x/y smoothed
      this.camPos.x += (tmpV.x - this.camPos.x) * k;
      this.camPos.y += (tmpV.y - this.camPos.y) * k;
      this.camPos.z = tmpV.z;
    }
    this.camLook.lerp(tmpV2, finishing ? k : 1 - Math.exp(-10 * dt));
    if (!finishing) this.camLook.z = tmpV2.z;
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const s = this.shake * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    // directional kick: damped spring, shifts both eye and (half) target so the frame "punches"
    const K = FEEL.hit;
    this.kickVX += (-this.kickX * K.kickStiffness - this.kickVX * K.kickDamping) * dt;
    this.kickVY += (-this.kickY * K.kickStiffness - this.kickVY * K.kickDamping) * dt;
    this.kickX += this.kickVX * dt;
    this.kickY += this.kickVY * dt;
    this.camera.position.x += this.kickX;
    this.camera.position.y += this.kickY;
    tmpV3.set(this.camLook.x + this.kickX * 0.5, this.camLook.y + this.kickY * 0.5, this.camLook.z);
    this.camera.lookAt(tmpV3);
    // shadow frustum follows the burger and grows with it
    const H = this.stack.height;
    const ext = 10 + H * 0.6;
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - ext) > 0.5) {
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.far = 80 + H * 2;
      sc.updateProjectionMatrix();
    }
    const fz = -this.d - 6;
    this.sun.position.set(this.x + 8, 22 + H, fz + 10);
    this.sun.target.position.set(this.x, 0, fz);
  }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.camera.aspect < 1 ? BALANCE.camera.fovPortrait : BALANCE.camera.fovLandscape;
    this.camera.updateProjectionMatrix();
  }

  private toScreen(x: number, y: number, z: number): { x: number; y: number } {
    tmpV.set(x, y, z).project(this.camera);
    return { x: (tmpV.x * 0.5 + 0.5) * window.innerWidth, y: (-tmpV.y * 0.5 + 0.5) * window.innerHeight };
  }

  // ------------------------------------------------------------ test helpers
  /** Simple bot used for automated play-testing: chases pickups, dodges hazards. */
  private autoSteer(): number {
    const lvl = this.world.level;
    const lim = BALANCE.track.playerLimit;
    let best = this.targetX;
    let bestScore = -Infinity;
    for (let cx = -lim; cx <= lim + 0.01; cx += 0.25) {
      let score = -Math.abs(cx - this.x) * 0.4;
      for (const p of lvl.pickups) {
        if (p.taken || p.d < this.d + 1) continue;
        if (p.d > this.d + 16) break;
        if (Math.abs(p.x - cx) < 0.9) score += 2 / (1 + (p.d - this.d) * 0.15);
      }
      for (const h of lvl.hazards) {
        if (h.done || h.d < this.d - 1 || h.d > this.d + 14) continue;
        const span = h.type === 'knife' ? h.r : h.type === 'spoiled' ? 0.6 : h.w / 2;
        if (Math.abs(h.x - cx) < span + 1.0) score -= 20;
      }
      for (const g of lvl.gates) {
        if (g.done || g.d < this.d || g.d > this.d + 14) continue;
        if (Math.abs(g.x - cx) < g.w / 2 - 0.3) score += Props.gateInfo(g.effect).good ? 8 : -12;
      }
      for (const dv of lvl.dividers) {
        if (this.d > dv.d - 0.5 && this.d < dv.d + dv.len && Math.sign(cx || 1) !== Math.sign(this.x || 1)) score -= 100;
      }
      if (score > bestScore) { bestScore = score; best = cx; }
    }
    return best;
  }

  debugInfo(): Record<string, unknown> {
    return {
      state: this.state, level: this.levelIndex + 1, d: this.d.toFixed(1), length: this.world.finishD.toFixed(0),
      layers: this.stack.layers.length, height: this.stack.height.toFixed(2), fps: this.fps.toFixed(0),
      money: this.save.data.money, calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles,
    };
  }

  debugStart(): void { this.onPlayerInput(); }
  /** Advances the simulation deterministically (used by automated tests while the tab may be throttled). */
  debugStep(seconds: number, dt = 1 / 60): void {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) {
      if (this.state !== 'paused') this.update(dt);
      this.ui.updateFloats(dt);
    }
    this.draw();
  }
  debugLevelLengths(): Array<{ level: number; length: number; seconds: number; warnings: string[] }> {
    return [0, 1, 2, 3, 4].map((i) => {
      const def = levelDef(i);
      const { specs, length } = expandLevel(def);
      return { level: i + 1, length: Math.round(length), seconds: +(length / def.speed).toFixed(1), warnings: validateLevel(def, specs) };
    });
  }
}
