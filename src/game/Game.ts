// Game orchestrator: state machine, player movement, collisions, camera,
// finish sequence, progression and UI wiring.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BALANCE, KITCHEN_HAZARDS as KH, KITCHEN_STATIONS as KS } from '../config/balance';
import { FEEL, KIND_FX_COLOR as KIND_COLOR } from '../config/feel';
import { BUN_SKINS, INGREDIENTS, KIND_BY_ID, isTopBun, type CookState, type Kind } from '../config/ingredients';
import { activeRecipes, type RecipeDef, type RecipeToken } from '../config/recipes';
import { HAZARDS_V2, INGREDIENTS_V2, KITCHENS, STATIONS_V2, type KitchenId } from '../config/content';
import { PASSIVE, PAYOUT, UPGRADES_V2, type BusinessId, type UpgradeIdV2 } from '../config/economy';
import { ENDLESS } from '../config/progression';
import type { GateEffect } from '../config/segments';
import { Economy, applyPayoutMultiplier, isPayoutMilestone, kitchenMenuMultiplier } from '../meta/Economy';
import { Empire } from '../meta/Empire';
import { Passive, type OfflineResult } from '../meta/Passive';
import { allUnlocks, markUnlocksSeen, pendingUnlocks, seedSeenUnlocks } from '../meta/Unlocks';
import { AudioSystem, type SfxId } from '../audio/Audio';
import { Input } from '../core/Input';
import { Save } from '../core/Save';
import type { Platform } from '../platform/Platform';
import { Environment } from '../render/Environment';
import { IngredientRenderer } from '../render/IngredientRenderer';
import { buildPlate, PLATE_TOP } from '../render/IngredientModels';
import { Materials } from '../render/Materials';
import { collectGeometries, disposeOrphanGeometries, warmGpu } from '../render/geo';
import { Particles } from '../render/Particles';
import { Props } from '../render/Props';
import { renderIcons } from '../render/Icons';
import { loadEmpireAssets } from '../render/Assets';
import { UI, fmt, type ResultRow, type VolumeSetting } from '../ui/UI';
import { EmpireUI } from '../ui/EmpireUI';
import { UiIcons } from '../render/UiIcons';
import { EmpireScene } from './EmpireScene';
import { Stack, type Layer } from './Stack';
import { World, expandLevel, levelDef, validateLevel, type Gate, type Hazard, type Pickup, type Station } from './World';
import { kitchenOfLevel } from './LevelComposer';
import { expectedRunLayers, growthFeatures, type GrowthFeatures } from './LevelCheck';

type State = 'ready' | 'running' | 'finishing' | 'results' | 'paused' | 'empire';

/** One row of debugCampaign(): a simulated results screen with the "buy cheapest" policy. */
export interface CampaignRow {
  run: number; level: number; payout: number; passive: number; cumulative: number; money: number;
  incomePerMin: number; bought: string[];
}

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
// v0.2 tips come from the designer data (content.ts behaviour lines)
const TIP_ICON: Record<string, string> = {
  dispenser: '📦', doubleGrill: '🔥', toaster: '🍞', slicer: '🥬', bbq: '🍖', megaDispenser: '📦', recipeDispenser: '🧾',
  spatula: '🍳', hands: '🙌', flambe: '🔥', claw: '🦾', laser: '⚡',
};
for (const st of STATIONS_V2) if (!st.v01) TIPS[st.id] = `${TIP_ICON[st.id] ?? '⭐'} ${st.name}: ${st.behavior}`;
for (const hz of HAZARDS_V2) if (!hz.v01) TIPS[hz.id] = `${TIP_ICON[hz.id] ?? '⚠️'} ${hz.name}: ${hz.counterplay}`;
for (const ing of INGREDIENTS_V2) {
  const k = KIND_BY_ID[ing.id];
  if (k && ing.unlockLevel > 4) TIPS[`i:${k}`] = `🆕 New: ${ing.name}${ing.rule && !ing.rule.startsWith('Patty family') ? '' : ''}`;
}

/** Steering used by debugSim: bot (autoSteer), idle (no input) or reckless (full-width weaving). */
export type SimMode = 'bot' | 'idle' | 'reckless';

export interface SimResult {
  level: number; mode: SimMode; kitchen: KitchenId; archetype: string; payout: number; v01Payout: number;
  layers: number; maxLayers: number; capHit: boolean; seconds: number; runSeconds: number;
  recipes: Record<string, number>; hazardHits: number; savedLayers: number; warnings: string[];
  /** Items absorbed at the layer cap (value credited, no layer). */
  overflow: number;
  /** Visual growth: expected good-run count used for the curve; track progress (0..1) at which the drawn tower first
   *  reached >= 95% of FEEL.tower.maxVisualHeight (reachMax = reachHeight) or >= 95% of the shown-count cap
   *  (reachCount); -1 = never. `kAt` / `vAt` = real layers above the bun / visual height at every 5% of the track. */
  expected: number; reachMax: number; reachCount: number; reachHeight: number; finalVisual: number; kAt: number[];
  vAt: number[]; maxVisualRun: number; visualAtFinish: number;
}

/** Ingredient-specific pickup sound layered under the generic collect "plop". */
const COLLECT_SFX: Record<Kind, SfxId> = {
  bunBottom: 'collect_bun', bunTop: 'collect_bun', patty: 'collect_meat', cheese: 'collect_cheese',
  lettuce: 'collect_veg', tomato: 'collect_veg', pickle: 'collect_veg', bacon: 'collect_bacon',
  onion: 'collect_veg', chicken: 'collect_meat', egg: 'collect_cheese', swiss: 'collect_cheese', jalapeno: 'collect_veg',
  wagyu: 'collect_meat', mushroom: 'collect_veg', clubBun: 'collect_bun', plant: 'collect_meat',
  briocheBottom: 'collect_bun', briocheTop: 'collect_bun', charcoalBottom: 'collect_bun', charcoalTop: 'collect_bun',
};
/** Distance (track units) over which the grill loop fades in/out around a grill station. */
const GRILL_LOOP_RANGE = 10;

const UPGRADE_IDS: UpgradeIdV2[] = ['startIngredients', 'burgerValue', 'multiplier', 'protection', 'businessIncome'];
const BOT_OFFSETS = [-0.25, 0, 0.25];
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const FOG_NEAR = 55, FOG_FAR = 170;
const UP_COLORS = ['#ffe066', '#fff3a0', '#ffffff'];
/** Runs `fn` when the browser is idle (Safari has no requestIdleCallback: short timeout instead). */
const idle = (fn: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 1500 });
  else setTimeout(fn, 300);
};
const easeOutBack = (k: number) => { const c = 1.7; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const smoothstep = (k: number) => { const u = Math.min(1, Math.max(0, k)); return u * u * (3 - 2 * u); };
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
  readonly economy: Economy;
  readonly empire: Empire;
  readonly passive: Passive;
  private ui!: UI;
  /** 3D UI icons (coin, upgrades, businesses, kitchens, stations, obstacles). */
  uiIcons!: UiIcons;
  private empireUI!: EmpireUI;
  private empireScene: EmpireScene | null = null;
  private empireFrom: 'ready' | 'results' = 'ready';
  /** Offline claim seq already shown in a window (never two windows for one token). */
  private claimShownSeq = 0;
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
  private result: { total: number; rows: ResultRow[] } | null = null;
  private stackHidden = false;
  private seenTips: Set<string>;
  private hits: Pickup[] = [];
  private last = performance.now();
  private fpsAcc = 0; private fpsFrames = 0; fps = 60;
  timeScale = 1;
  autoplay = false;
  /** debugSim steering + bookkeeping (null outside simulations). */
  private simMode: SimMode | null = null;
  private simulating = false;
  private lastV01Payout = 0;
  private runTime = 0;
  private maxLayers = 0;
  /** Expected real layers of a good run on this level (visual growth curve, set at load). */
  private expectedLayers = 0;
  /** Pointer input can't start a run before this time (performance.now ms): a double click on NEXT. */
  private pointerGuardUntil = 0;
  /** platform.gameplayStart() was sent without its gameplayStop() yet. */
  private gameplayActive = false;
  private hazardHits = 0;
  /** Layers saved by Obstacle Protection this run. */
  private savedLayers = 0;
  private kitchen: KitchenId = 'classic';
  private recipeList: RecipeDef[] = activeRecipes('classic', 1);

  constructor(canvas: HTMLCanvasElement, private platform: Platform) {
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    // r187 removed PCFSoftShadowMap and silently fell back to PCFShadowMap (now a soft 5-tap Vogel-disk PCF)
    // at the first shadow render, which also invalidated every program compiled before it. Same look, set directly.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.save = new Save(platform);
    this.economy = new Economy(this.save);
    this.empire = new Empire(this.save, this.economy);
    this.passive = new Passive({
      save: this.save,
      incomePerMin: () => this.empire.incomePerMin(),
      storage: platform,
      onCredit: (amount) => this.onPassiveCredit(amount),
      onExternalReload: () => this.onExternalReload(),
    });
    // Save already folded the legacy `burgerTower.tips` key in (safely, corrupt values ignored).
    this.seenTips = new Set(this.save.data.tips);
    this.applyAudioSettings();
    this.audio.preload();

    const sky = new THREE.Color('#bfe6fb');
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, FOG_NEAR, FOG_FAR);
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
    this.world = new World(this.scene, this.props, this.particles, this.mats);
    this.plate = new THREE.Mesh(buildPlate(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.05 }));
    this.plate.castShadow = true;
    this.plate.receiveShadow = true;
    this.scene.add(this.plate);
    this.box = this.props.burgerBox();
    this.box.visible = false;
    this.scene.add(this.box);

    this.input = new Input(canvas);
    // a second click of a double click on NEXT lands on the canvas: it must not start the new run
    this.input.onFirstInput = () => { if (performance.now() >= this.pointerGuardUntil) this.onPlayerInput(); };
    // no browser context menu over the game (canvas + DOM overlay)
    (canvas.parentElement ?? canvas).addEventListener('contextmenu', (e) => e.preventDefault());
    this.stack.onLand = (l, i) => this.onLand(l, i);
    this.stack.onAbsorb = (k) => this.onAbsorb(k);
    this.stack.fx = this.particles;

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'running') this.pause();
        this.audio.suspend(true);
        this.passive.onHide();
      } else {
        this.audio.suspend(false);
        this.offerOffline(this.passive.onShow());
      }
    });
    // pagehide also fires on unload/bfcache: credit + stamp lastSeen + release the tab lock
    window.addEventListener('pagehide', () => this.passive.onHide());
    this.resize();
  }

  /** Builds icons/UI (needs a live renderer) and loads the saved level. */
  start(): void {
    const icons = renderIcons(this.renderer, this.ing);
    this.uiIcons = new UiIcons(this.renderer, {
      environment: this.scene.environment,
      food: { geometries: this.ing.geometries as Partial<Record<string, THREE.BufferGeometry>>, material: this.ing.matMatte },
    });
    this.ui = new UI(icons, this.uiIcons);
    this.ui.onPause = () => { this.audio.unlock(); this.pause(); };
    this.ui.onSfx = (id) => this.audio.play(id);
    this.ui.onMenu = (item) => {
      this.audio.unlock();
      if (this.state !== 'ready' || this.ui.modalOpen) return;
      this.audio.play('click');
      if (item === 'empire') this.openEmpire();
      else if (item === 'levels') this.showLevels();
      else this.showSettings();
    };
    this.ui.onPlay = () => {
      this.audio.unlock();
      if (this.state === 'ready' && !this.ui.modalOpen && performance.now() >= this.pointerGuardUntil) { this.audio.play('click'); this.onPlayerInput(); }
    };
    this.ui.incomeRate = () => this.passive.ratePerMin();
    this.empireUI = new EmpireUI(document.getElementById('ui')!, this.uiIcons);
    // icon warm-up waits while a run is on screen (each icon render is a GPU readback)
    this.uiIcons.busy = () => this.state === 'running' || this.state === 'finishing';
    this.ui.setMoney(this.save.data.money);
    this.loadLevel(this.save.data.level); // also compiles all programs + uploads textures (warmGpu)
    // meta: offline income window, then anything unlocked but never announced
    seedSeenUnlocks(this.save);
    this.offerOffline(this.passive.start(!document.hidden));
    this.showPendingUnlocks();
    // Empire models are optional and not needed for boot: fetch them in the background
    setTimeout(() => { void loadEmpireAssets(); }, 2500);
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ meta: passive income, unlocks, empire
  private onPassiveCredit(amount: number): void {
    if (!this.ui) return;
    this.ui.setMoney(this.save.data.money, false);
    // no "+$" spam during runs: the counter just counts up quietly
    if (this.state === 'ready' || this.state === 'results' || this.state === 'paused') this.ui.moneyTick(amount);
    if (this.state === 'results') this.ui.refreshResults();
    else if (this.state === 'ready') this.ui.setReadyGoal(this.empire.nextGoal());
  }

  private onExternalReload(): void {
    if (!this.ui) return;
    this.ui.setMoney(this.save.data.money);
    if (this.state !== 'running' && this.state !== 'finishing') this.buildKiosk(false);
    if (this.state === 'empire') { this.empireScene?.setInfos(this.empire.infos()); this.empireUI.refresh(); }
  }

  /** Shows the offline claim window once per token. */
  private offerOffline(r: OfflineResult): void {
    if (!this.ui) return;
    if (r.kind === 'silent' && r.amount > 0 && this.state !== 'running') this.ui.moneyTick(r.amount);
    if (r.kind !== 'claim' || r.seq === undefined || r.seq <= this.claimShownSeq) return;
    const seq = r.seq;
    this.claimShownSeq = seq;
    this.ui.showOffline({
      awayMs: r.awayMs, amount: r.amount, ratePerMin: this.passive.ratePerMin(), capHours: PASSIVE.offline.offlineCapHours,
      onClaim: () => {
        const got = this.passive.claim(seq);
        if (got > 0) { this.audio.play('offline_claim'); this.ui.setMoney(this.save.data.money); }
        else this.ui.setMoney(this.save.data.money);
        return got;
      },
      onCoin: () => this.audio.play('coin'),
      onDone: () => { this.audio.play('cash'); this.refreshMetaViews(); },
    });
  }

  /** Re-reads money-dependent views (results cards, empire). */
  private refreshMetaViews(): void {
    if (this.state === 'results') this.ui.refreshResults();
    if (this.state === 'empire') this.empireUI.refresh();
  }

  /** "NEW!" popup for everything reached but not yet announced (results screen / boot). */
  private showPendingUnlocks(): void {
    if (this.simulating) return;
    const list = pendingUnlocks(this.save);
    if (!list.length) return;
    this.audio.play('unlock');
    this.ui.showUnlocks(list, () => markUnlocksSeen(this.save, list));
  }

  private showLevels(): void {
    this.ui.showLevelSelect({
      current: this.save.data.level,
      maxReached: this.save.data.maxLevelReached,
      onPick: (i) => this.loadLevel(i),
    });
  }

  private onVolume = (kind: 'sfx' | 'music', v: VolumeSetting, commit: boolean): void => {
    const d = this.save.data;
    if (kind === 'sfx') { d.sound = v.on; d.settings.sfxVolume = v.volume; } else { d.music = v.on; d.settings.musicVolume = v.volume; }
    this.applyAudioSettings();
    if (commit) this.save.write();
  };

  private showSettings(): void {
    const d = this.save.data;
    this.ui.showSettings({
      sfx: { on: d.sound, volume: d.settings.sfxVolume }, music: { on: d.music, volume: d.settings.musicVolume }, onVolume: this.onVolume,
      onReset: () => { this.save.reset(); location.reload(); },
    });
  }

  private ensureEmpireScene(): EmpireScene {
    if (this.empireScene) return this.empireScene;
    const g = this.ing.geometries;
    this.empireScene = new EmpireScene({
      renderer: this.renderer,
      environment: this.scene.environment,
      standModel: (tier) => this.props.kiosk(tier, { top: g.bunTop, patty: g.pattyCooked, bottom: g.bunBottom, cheese: g.cheese, lettuce: g.lettuce }, this.ing.matMatte),
    });
    this.empireScene.onPick = (id) => {
      if (id) this.audio.play('click');
      this.empireUI.select(id);
      this.empireScene!.select(id);
    };
    return this.empireScene;
  }

  /** Most relevant plot to look at first: something affordable, else the next one for sale, else the stand. */
  private empireFocus(): BusinessId {
    const infos = this.empire.infos();
    return (infos.find((b) => b.affordable) ?? infos.find((b) => b.unlocked && !b.owned) ?? infos[0]).id;
  }

  openEmpire(focus?: BusinessId): void {
    if (this.state !== 'ready' && this.state !== 'results') return;
    this.empireFrom = this.state;
    this.state = 'empire';
    this.audio.stopLoops();
    this.audio.play('open');
    this.passive.flush();
    const es = this.ensureEmpireScene();
    es.resize(window.innerWidth, window.innerHeight);
    es.setInfos(this.empire.infos());
    es.open(focus ?? this.empireFocus());
    this.ui.setOverlayHidden(true);
    this.ui.setHudVisible(false);
    this.ui.setTopVisible(false);
    this.ui.setMenuVisible(false);
    this.ui.showHint(false);
    this.empireUI.show({
      infos: () => this.empire.infos(),
      money: () => this.save.data.money,
      incomePerMin: () => this.passive.ratePerMin(),
      incomeMult: () => this.economy.businessIncomeMultiplier(),
      onBuy: (id) => this.buyBusiness(id),
      onSelect: (id) => es.select(id),
      onBack: () => this.closeEmpire(),
      onSfx: (id) => this.audio.play(id),
      project: (i, out) => es.projectPlot(i, out),
    });
  }

  closeEmpire(): void {
    if (this.state !== 'empire') return;
    this.empireScene?.close();
    this.empireUI.hide();
    this.state = this.empireFrom;
    this.input.reset();
    this.last = performance.now();
    this.ui.setTopVisible(true);
    this.ui.setMoney(this.save.data.money);
    if (this.state === 'results') {
      this.ui.setOverlayHidden(false);
      this.ui.refreshResults();
    } else {
      this.ui.setHudVisible(true);
      this.ui.setMenuVisible(true);
      this.ui.setReadyGoal(this.empire.nextGoal());
      this.ui.showHint(true, this.levelIndex === 0 ? 'Drag to Move' : 'Drag to Start');
    }
    if (this.buildKiosk(false)) {
      // the finish kiosk is the Burger Stand: show its new stage right away
      const kp = this.kiosk!.position;
      this.particles.sparkle(kp.x, 3, kp.z + 1, '#ffe066', 50, 7);
      this.particles.confettiBurst(kp.x, 4, kp.z + 1.5, 40, 6);
      this.kioskPunch = 0;
    }
  }

  private buyBusiness(id: BusinessId): boolean {
    const before = this.empire.ownedCount();
    const name = this.empire.spec(id).name;
    const stage = this.empire.buy(id);
    if (!stage) return false;
    this.audio.play('build');
    this.ui.setMoney(this.save.data.money);
    const es = this.empireScene;
    if (es) { es.setInfos(this.empire.infos()); es.playBuild(id); }
    this.ui.toastTip(stage === 1 ? `${name} opened!` : `${name}: stage ${stage}!`, `biz_${id}`);
    if (before < 2 && this.empire.ownedCount() >= 2 && this.economy.isUnlocked('businessIncome')) this.ui.toastTip('New upgrade: Business Income', 'up_income');
    return true;
  }

  // ------------------------------------------------------------ level flow
  loadLevel(index: number): void {
    this.audio.stopLoops();
    this.gameplayStop(); // a run left mid-way (dev reload) still closes its gameplay window
    this.levelIndex = index;
    const lvl = this.world.build(index);
    const kitchen = kitchenOfLevel(index + 1);
    this.kitchen = kitchen.id;
    this.env.build(lvl.length + 30, kitchen.id);
    this.speed = lvl.def.speed;
    const skin = BUN_SKINS[kitchen.bun] ?? BUN_SKINS.bun!;
    this.stack.bunTop = skin.top;
    this.recipeList = activeRecipes(kitchen.id, index + 1);
    this.stack.recipeList = this.recipeList;
    this.stack.reset(skin.bottom);
    this.runTime = 0; this.maxLayers = 0; this.hazardHits = 0; this.savedLayers = 0;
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
    for (let i = 0; i < this.economy.startIngredients(); i++) starts.push(cyc[i % cyc.length]);
    starts.forEach(([k, c], i) => this.stack.fly(k, c, tmpV.set((Math.random() - 0.5) * 2, 5 + Math.random(), -1), 0.25 + i * 0.1));
    // visual growth curve: the drawn tower tops out near the end of a good run on this level with these upgrades
    this.expectedLayers = expectedRunLayers(growthFeatures(expandLevel(lvl.def).specs), starts.length, this.economy.doubleChance());
    this.stack.setGrowthTarget(this.expectedLayers, starts.length);
    this.state = 'ready';
    this.ui.closeOverlay();
    this.ui.setRecipes(this.recipeList);
    this.ui.resetRun();
    this.ui.setHudVisible(true);
    this.ui.setTopVisible(true);
    this.ui.setMenuVisible(true);
    this.ui.setLevel(index + 1, kitchen.id);
    this.ui.setProgressMarks(this.world.level.stations.map((st) => st.d / this.world.finishD));
    this.ui.setReadyGoal(this.empire.nextGoal());
    this.ui.setMoney(this.save.data.money);
    this.ui.setProgress(0);
    this.ui.showHint(true, lvl.def.tutorial && index === 0 ? 'Drag to Move' : 'Drag to Start');
    if (!this.simulating) {
      const n = index + 1;
      const k = KITCHENS.find((x) => x.id === kitchen.id);
      if (k && n === k.levels[0] && n > 1) this.ui.toastTip(`Welcome to the ${k.name}!`, `k_${k.id}`);
      else if (lvl.def.milestone && n > 5) this.ui.toastTip(lvl.def.name, lvl.def.boss ? 'crown' : 'star');
    }
    this.valueDirty = true;
    this.snapCamera();
    this.warmGpu();
    this.prepareTipIcons();
  }

  /** Load-time GPU warm-up (all programs incl. hidden props/box/kiosk/particles/gate flashes + textures),
   *  so nothing compiles or uploads mid-run. Repeated loads cost only lookups. */
  private warmGpu(): void {
    if (this.simulating || !this.ui) return;
    warmGpu(this.renderer, this.scene, this.camera);
  }

  /** Idle time on the results screen: compose the next level and build + upload its kitchen if it is a new one,
   *  so "Next" only lays things out (first visit of a kitchen was ~100-250 ms of CPU, see ARCHITECTURE perf). */
  private prepareNext(): void {
    if (this.state !== 'results') return;
    const next = this.levelIndex + 1;
    levelDef(next);
    const k = kitchenOfLevel(next + 1).id;
    if (k === this.kitchen) return;
    for (const t of this.env.prepare(k)) this.renderer.initTexture(t);
    this.uiIcons.warm([`k_${k}`]);
  }

  /** Queues the 3D icons of this level's first-time tips first in the idle warm-up (rendered on the ready screen,
   *  not at first sight mid-run). */
  private prepareTipIcons(): void {
    if (this.simulating || !this.ui) return;
    const lvl = this.world.level;
    const keys = new Set<string>();
    for (const s of lvl.stations) keys.add(s.type);
    if (lvl.gates.length) keys.add('gate');
    if (lvl.dividers.length) keys.add('fork');
    for (const p of lvl.pickups) keys.add(`i:${p.kind}`);
    for (const h of lvl.hazards) keys.add(h.type);
    this.ui.prepareTipIcons([...keys].filter((k) => TIPS[k] && !this.seenTips.has(k)));
  }

  private buildKiosk(force: boolean): boolean {
    const tier = this.save.kioskTier;
    if (!force && tier === this.kioskTier) return false;
    const changed = tier !== this.kioskTier && this.kioskTier >= 0;
    const oldGeos = new Set<THREE.BufferGeometry>();
    if (this.kiosk) {
      // procedural fallback kiosks own their geometry; the GLB stand shares the cached model's (also used by Empire)
      if (!this.kiosk.userData.glb) collectGeometries(this.kiosk, oldGeos);
      this.scene.remove(this.kiosk);
    }
    const g = this.ing.geometries;
    this.kiosk = this.props.kiosk(tier, { top: g.bunTop, patty: g.pattyCooked, bottom: g.bunBottom, cheese: g.cheese, lettuce: g.lettuce }, this.ing.matMatte);
    this.kiosk.position.set(0, 0, -(this.world.finishD + 19));
    this.scene.add(this.kiosk);
    this.kioskTier = tier;
    disposeOrphanGeometries(oldGeos, this.scene);
    // Built before empire.glb arrived (procedural fallback): swap in the Burger Stand model once it loads.
    if (this.kiosk.userData.empireMissing) {
      void loadEmpireAssets().then((root) => {
        if (!root || !this.kiosk?.userData.empireMissing || this.state === 'finishing') return;
        this.buildKiosk(true);
        // the swap can land mid-run: compile the stand's programs now, in parallel where the driver supports
        // KHR_parallel_shader_compile, instead of stalling the frame the kiosk first comes into view
        if (this.renderer.extensions.has('KHR_parallel_shader_compile')) void this.renderer.compileAsync(this.kiosk, this.camera, this.scene);
        else this.renderer.compile(this.kiosk, this.camera, this.scene);
      });
    }
    return changed;
  }

  private onPlayerInput(): void {
    this.audio.unlock();
    if (this.state === 'ready' && !this.ui.overlayOpen && !this.ui.modalOpen) {
      this.state = 'running';
      this.ui.setMenuVisible(false);
      this.gameplayStart();
      const tut = this.levelIndex === 0;
      if (tut) this.hintTimer = FEEL.tutorialHintTime;
      else this.ui.showHint(false);
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (this.ui.modalOpen) {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); this.ui.modalPrimary(); }
      return;
    }
    if (this.state === 'empire') {
      if (e.code === 'Escape') { this.audio.play('close'); this.closeEmpire(); }
      return;
    }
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
    this.gameplayStop();
    this.audio.stopLoops();
    const d = this.save.data;
    this.ui.showPause({
      sfx: { on: d.sound, volume: d.settings.sfxVolume },
      music: { on: d.music, volume: d.settings.musicVolume },
      onResume: () => this.resume(),
      onRestart: () => { this.audio.play('click'); this.loadLevel(this.levelIndex); },
      onVolume: this.onVolume,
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
    if (this.state === 'running') this.gameplayStart();
    this.last = performance.now();
  }

  /** platform gameplayStart/Stop always come in pairs (e.g. pausing on the ready screen sends nothing). */
  private gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    this.platform.gameplayStart();
  }

  private gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this.platform.gameplayStop();
  }

  nextLevel(): void {
    this.audio.play('click');
    this.pointerGuardUntil = performance.now() + FEEL.inputGuardMs;
    // replaying an earlier level never moves the saved progress back
    this.save.data.level = Math.max(this.save.data.level, this.levelIndex + 1);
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
    this.passive.update(); // online passive income accrues in every state
    if (this.state === 'empire') { this.drawEmpire(raw); return; }
    if (this.state === 'paused') { this.renderer.render(this.scene, this.camera); this.ui.updateFloats(raw); return; }
    const dt = Math.min(raw, 1 / 20) * this.timeScale;
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < steps; i++) this.update(dt / steps);
    this.draw();
    this.ui.updateFloats(raw);
  };

  private update(dt: number): void {
    if (this.state === 'running') this.runTime += dt;
    if (this.hitStop > 0) {
      // frozen frame: only the camera kick/shake keeps moving
      this.hitStop -= dt;
      this.updateCamera(dt);
      return;
    }
    const P = BALANCE.player;
    const lim = BALANCE.track.playerLimit;
    let delta = this.input.consume(dt);
    if (this.state === 'running') {
      if (this.autoplay || this.simMode === 'bot') delta = this.autoSteer() - this.targetX;
      else if (this.simMode === 'idle') delta = -this.targetX;
      else if (this.simMode === 'reckless') delta = lim * Math.sin(this.d * 0.21) - this.targetX;
    }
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
    // overhead props lift over the drawn tower (visual); hazard hits below use the real stack
    this.world.update(dt, this.d, this.stack.visualHeight + PLATE_TOP);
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

  private drawEmpire(raw: number): void {
    const es = this.empireScene!;
    es.update(Math.min(raw, 1 / 20));
    this.empireUI.update();
    es.render();
    this.ui.updateFloats(raw);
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
    return this.economy.valueMultiplier();
  }

  /** Obstacle Protection: the single gate every hazard layer loss goes through (never red gates).
   *  `eligible` = layers the hazard would really affect. Returns the layers actually lost. */
  private protect(n: number): number {
    if (n <= 0) return 0;
    const k = this.economy.protectedLoss(n);
    const saved = n - k;
    if (saved > 0) {
      this.savedLayers += saved;
      if (!this.simulating) {
        const t = this.stack.topWorld(tmpV3);
        this.ui.shield();
        this.particles.ring(t.x, t.y + 0.3, t.z, '#6ad1ff', 18, 4.5, 0.09);
        this.particles.sparkle(t.x, t.y + 0.5, t.z, '#bfeaff', 12, 3);
        const sc = this.toScreen(t.x, t.y + 1.8, t.z);
        this.ui.float(sc.x, sc.y - 34, `Saved ${saved}!`, '#6ad1ff', 24, 1.0);
      }
    }
    return k;
  }

  private refreshValue(): void {
    this.valueDirty = false;
    this.valueTimer = 0.08;
    const rec = this.stack.recipes();
    const mult = this.stack.multiplier() * this.upgradeMult();
    this.ui.setValue((this.stack.baseValue() + rec.bonus) * mult, mult);
    if ((this.state === 'running' || this.state === 'finishing') && !this.simulating) {
      for (const r of this.recipeList) {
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
    if (this.stack.layers.length > this.maxLayers) this.maxLayers = this.stack.layers.length;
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
    if (!this.simulating) {
      // first sighting of a v0.2 ingredient
      for (const p of lvl.pickups) {
        if (p.d < this.d) continue;
        if (p.d > this.d + 22) break;
        if (TIPS[`i:${p.kind}`]) this.maybeTip(`i:${p.kind}`, p.d);
      }
    }
    // hazards
    for (const h of lvl.hazards) {
      if (h.done) continue;
      this.maybeTip(h.type, h.d);
      if (this.d > h.d + h.len + 0.8) { h.done = true; continue; }
      const lateral = Math.abs(this.x - h.x);
      switch (h.type) {
        case 'spatula':
          if (Math.abs(this.d - h.d) < 0.5 && Math.abs(this.x - this.world.spatulaX(h)) < KH.spatula.bladeHalf + R * 0.5) {
            this.hitTake(h, KH.spatula.layers, 'pull', 'FLIPPED!', Math.sign(this.x - this.world.spatulaX(h)) || 1);
          }
          break;
        case 'hands':
          if (Math.abs(this.d - h.d) < 0.6 && this.world.cycle(h) === 2 && this.inHandsZone(h, this.x)) {
            this.hitTake(h, KH.hands.layers, 'pull', 'GRABBED!', Math.sign(this.x) || 1);
          }
          break;
        case 'flambe':
          if (this.d >= h.d + 0.3 && this.d <= h.d + h.len && lateral < h.w / 2 + R * 0.4 && this.world.cycle(h) === 2) this.hitFlambe(h);
          break;
        case 'claw':
          if (Math.abs(this.d - h.d) < 0.5 && Math.abs(this.x - this.world.clawX(h)) < KH.claw.ring + R * 0.4) {
            this.hitTake(h, KH.claw.layers, 'pull', 'SNATCHED!', 0);
          }
          break;
        case 'laser':
          if (Math.abs(this.d - h.d) < 0.4 && lateral < h.w / 2 + R * 0.3 && this.world.cycle(h) === 2) this.hitLaser(h);
          break;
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
    if (this.simulating || this.seenTips.has(key) || d - this.d > 22 || d < this.d) return;
    this.seenTips.add(key);
    this.save.markTip(key);
    this.ui.toastTip(TIPS[key] ?? '', key);
  }

  private collect(p: Pickup): void {
    p.taken = true;
    const from = tmpV2.set(p.x, 0.35, -p.d);
    // at the layer cap the item still flies in and is absorbed by the tower (its value counts, no layer)
    this.stack.fly(p.kind, p.cook, from);
    const chance = this.economy.doubleChance();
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
      const t = this.toScreen(this.x, this.stack.visualHeight + 1.5, -this.d);
      this.ui.float(t.x, t.y - 30, `COMBO x${this.combo}!`, '#ffd23f', 26 + Math.min(14, this.combo), 1.0);
    }
  }

  /** An item reached the tower at the layer cap: no layer, but its value counts; a soft pop on the drawn top. */
  private onAbsorb(kind: Kind): void {
    this.valueDirty = true;
    if (this.simulating) return;
    this.audio.play('land');
    const t = this.stack.topWorld(tmpV);
    this.particles.crumbs(t.x, t.y + 0.05, t.z, KIND_COLOR[kind], 4, 1.8, 0.045);
    this.particles.sparkle(t.x, t.y + 0.15, t.z, '#fff3c4', 3, 1.6);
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
    if (isTopBun(l.kind) && this.state === 'finishing') {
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
      default:
        this.triggerKitchenStation(s);
        break;
    }
    this.valueDirty = true;
  }

  /** v0.2 stations (dispensers, double grill, toaster, slicer, BBQ smoker, recipe printer). */
  private triggerKitchenStation(s: Station): void {
    const top = this.stack.topWorld(tmpV);
    const lift = s.props.lift?.position.y ?? 0;
    s.active = 0.7;
    const dropFrom = (i: number, n: number) => tmpV2.set(s.x + (n > 1 ? ((i % 4) / 3 - 0.5) * Math.min(s.w - 0.6, 2.4) : 0), 3.0 + lift, -(s.d + s.len / 2));
    switch (s.type) {
      case 'dispenser':
      case 'megaDispenser': {
        const kind = s.kind ?? 'patty';
        const n = s.n ?? KH.dispenserCount;
        const stag = s.type === 'megaDispenser' ? KS.megaStagger : KS.dispenserStagger;
        let got = 0;
        for (let i = 0; i < n; i++) if (this.stack.fly(kind, 0, dropFrom(i, n), i * stag)) got++;
        this.audio.play('mechanism');
        this.audio.play('gate_good');
        this.particles.sparkle(s.x, 2.6 + lift, -(s.d + s.len / 2), s.type === 'megaDispenser' ? '#6ab8ff' : '#7dff96', 18, 3.5);
        if (got) this.stackFloat(`+${got} ${INGREDIENTS[kind].label.toUpperCase()}!`, '#7dff96', 30);
        break;
      }
      case 'recipeDispenser': {
        const kit = this.recipeKit(s.kitIndex);
        let i = 0;
        for (const [kind, cook] of kit.items) if (this.stack.fly(kind, cook, dropFrom(i, kit.items.length), (i++) * KS.dispenserStagger)) { /* landed later */ }
        this.audio.play('mechanism');
        this.audio.play('recipe');
        this.particles.sparkle(s.x, 2 + lift, -(s.d + s.len / 2), '#7ff6ff', 26, 4);
        this.stackFloat(kit.name ? `${kit.name.toUpperCase()} KIT!` : 'KIT!', '#7ff6ff', 28);
        break;
      }
      case 'doubleGrill': {
        const r = this.stack.cookAll(false);
        const bonus = Math.min(KS.doubleGrillMaxBonus, r.cooked * KS.doubleGrillBonusPerCooked);
        for (let i = 0; i < bonus; i++) {
          const src = this.stack.layers[r.indices[r.indices.length - 1 - (i % r.indices.length)]];
          this.stack.fly(src ? src.kind : 'patty', 1, tmpV2.set(s.x + (Math.random() - 0.5) * 1.5, 1.2, -(s.d + s.len / 2)), 0.15 + i * 0.08);
        }
        this.audio.play('sizzle');
        this.particles.sparkle(this.x, 0.4, -this.d, '#ff9a2a', 18, 3.5);
        this.particles.grease(this.x, 0.35, -this.d, '#ffb347', 12, 3.5, 0.8);
        this.stackFloat(r.cooked ? `COOKED x${r.cooked}${bonus ? ` +${bonus}!` : '!'}` : 'GRILL x2', '#ffcf6a', 30);
        break;
      }
      case 'toaster': {
        const n = this.stack.toast();
        this.audio.play('toaster');
        for (let i = 0; i < 6; i++) this.particles.puff(this.x + (Math.random() - 0.5), 0.6 + Math.random() * 2, -this.d, '#f4e2c8', 1, 0.25);
        this.particles.sparkle(top.x, top.y, top.z, '#ffcf7a', 14, 3);
        this.stackFloat(n ? `TOASTED +${Math.round(KS.toasterValue * 100)}%!` : 'ALREADY TOASTED', '#ffcf7a', 28);
        break;
      }
      case 'slicer': {
        const n = this.stack.slice();
        this.audio.play('mechanism');
        this.particles.sparkle(top.x, top.y, top.z, '#9cff6a', 16, 3);
        this.stackFloat(n ? `SLICED +${n}!` : 'NO VEGGIES', n ? '#9cff6a' : '#ffffff', 28);
        break;
      }
      case 'bbq': {
        this.stack.addBbq();
        this.audio.play('sauce');
        const stream = s.props.stream;
        if (stream) stream.scale.y = Math.max(0.2, 2.6 + lift - top.y);
        for (let i = 0; i < 16; i++) this.particles.solid.emit({ x: top.x + (Math.random() - 0.5) * 0.8, y: top.y + 0.1, z: top.z + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, size: 0.07, color: '#5a2412', life: 0.6, gravity: 14 });
        this.stackFloat(`BBQ +${Math.round(KS.bbqMultiplier * 100)}%`, '#e08a5a');
        break;
      }
      default: break;
    }
  }

  /** Cooked kit of one featured recipe (only pickup tokens, max KS.recipeKitMaxItems items). */
  private recipeKit(index: number): { name: string; items: Array<[Kind, CookState]> } {
    const k = KITCHENS.find((x) => x.id === this.kitchen) ?? KITCHENS[0];
    const pattyId = k.pools.patty.find(([id]) => (INGREDIENTS_V2.find((i) => i.id === id)?.unlockLevel ?? 1) <= this.levelIndex + 1)?.[0] ?? 'patty';
    const tokenKind: Partial<Record<RecipeToken, Kind>> = {
      cookedPatty: KIND_BY_ID[pattyId] ?? 'patty', cookedChicken: 'chicken', cookedWagyu: 'wagyu', cookedPlant: 'plant',
      cheese: 'cheese', swiss: 'swiss', lettuce: 'lettuce', tomato: 'tomato', pickle: 'pickle', bacon: 'bacon', onion: 'onion',
      egg: 'egg', jalapeno: 'jalapeno', mushroom: 'mushroom', clubBun: 'clubBun',
    };
    const fits = this.recipeList.filter((r) => {
      let n = 0;
      for (const t in r.needs) { if (!tokenKind[t as RecipeToken]) return false; n += r.needs[t as RecipeToken] ?? 0; }
      return n <= KS.recipeKitMaxItems;
    });
    if (!fits.length) return { name: '', items: [['patty', 1], ['cheese', 0]] };
    const r = fits[index % fits.length];
    const items: Array<[Kind, CookState]> = [];
    for (const t in r.needs) {
      const kind = tokenKind[t as RecipeToken]!;
      for (let i = 0; i < (r.needs[t as RecipeToken] ?? 0); i++) items.push([kind, INGREDIENTS[kind].cookable ? 1 : 0]);
    }
    return { name: r.name.replace(' Burger', ''), items };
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
      const ps = this.stack.layers.filter((l) => INGREDIENTS[l.kind].cookable && !l.spoiled).slice(-25);
      for (const l of ps) fly(l.kind, l.cook);
    } else if (e === 'x2cheese') {
      const n = Math.min(25, this.stack.cheeseCount());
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
    const cut = this.stack.cutAbove(BALANCE.obstacles.knifeCutHeight - PLATE_TOP, BALANCE.obstacles.knifeMinCut, 'slice', side, this.protectFn);
    if (!cut) return;
    this.hazardHits++;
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
    const n = this.stack.burnLayers(this.protect(Math.min(BALANCE.obstacles.hotplateBurn, this.stack.countBurnable())), false);
    if (n) this.hazardHits++;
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
    const n = this.stack.spoilTop(this.protect(Math.min(BALANCE.obstacles.spoiledLayers, this.stack.countSpoilable())));
    if (n) this.hazardHits++;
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
    const n = slam ? this.stack.loseTop(this.protect(Math.min(this.stack.layers.length - 1, Math.max(BALANCE.obstacles.pressLayers, this.countAbove(ramY)))), 10, 'crush')
      : this.stack.cutAbove(ramY - PLATE_TOP, 1, 'crush', 0, this.protectFn);
    if (n) this.hazardHits++;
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
  private protectFn = (n: number) => this.protect(n);

  private inHandsZone(h: Hazard, x: number): boolean {
    const e = Math.abs(x) + BALANCE.player.hitRadius * 0.5;
    if (e <= KH.hands.reach) return false;
    return h.side === 0 || Math.sign(x) === h.side;
  }

  /** Spatula / hands / claw: the top N layers are knocked off (protectable). */
  private hitTake(h: Hazard, layers: number, style: 'pull' | 'pop', label: string, side: number): void {
    h.done = true;
    const n = this.stack.loseTop(this.protect(Math.min(layers, this.stack.layers.length - 1)), 8, style, side);
    this.audio.play(h.type === 'claw' ? 'mechanism' : 'whoosh');
    if (n) { this.audio.play('debris'); this.hazardHits++; }
    const t = this.stack.topWorld(tmpV);
    this.particles.burst(t.x, t.y + 0.2, t.z, '#ffffff', 12, 4, 0.07);
    this.stackFloat(n ? `-${n} ${label}` : label, '#ff5a4a', 30);
    this.ui.flash('#ff3b30', 0.4);
    this.hitStop = Math.max(this.hitStop, FEEL.hit.stopLose);
    this.kick(side * 1.6, 1.2);
    this.shake = 0.2;
    this.valueDirty = true;
  }

  private hitFlambe(h: Hazard): void {
    h.done = true;
    const n = this.stack.burnLayers(this.protect(Math.min(KH.flambe.layers, this.stack.countBurnable())), true);
    if (n) this.hazardHits++;
    this.audio.play('sizzle');
    this.audio.play('hit');
    const t = this.stack.topWorld(tmpV);
    this.particles.grease(t.x, t.y, t.z, '#ff8a1a', 14, 4, 0.8);
    this.particles.darkSmoke(t.x, t.y + 0.3, t.z, 4, 0.25, 0.7);
    this.stackFloat(n ? `CHARRED x${n}!` : 'HOT!', '#ff7a2a');
    this.ui.flash('#ff7a1a', 0.35);
    this.kick(0, -0.8);
    this.shake = 0.15;
    this.valueDirty = true;
  }

  private hitLaser(h: Hazard): void {
    const y = h.h - PLATE_TOP;
    if (this.stack.cutCount(y, KH.laser.minCut) === 0) return; // below the beam: keep checking while overlapping
    h.done = true;
    const side = this.x >= h.x ? 1 : -1;
    const cut = this.stack.cutAbove(y, KH.laser.minCut, 'slice', side, this.protectFn);
    if (!cut) return;
    this.hazardHits++;
    this.audio.play('slice');
    this.audio.play('debris');
    this.particles.sparkle(this.x, h.h, -this.d, '#ff6bff', 20, 5);
    this.particles.ring(this.x, h.h, -this.d, '#ff6bff', 14, 5.5, 0.06);
    this.stackFloat(`-${cut} ZAPPED!`, '#ff6bff', 30);
    this.ui.flash('#d500f9', 0.4);
    this.hitStop = Math.max(this.hitStop, FEEL.hit.stopKnife);
    this.kick(side * 2.0, 0.6);
    this.shake = 0.2;
    this.valueDirty = true;
  }

  // ------------------------------------------------------------ finish
  /** Grill ambience that swells while the burger passes a grill station. */
  private updateGrillLoop(): void {
    let near = Infinity;
    for (const s of this.world.level.stations) {
      if (s.type !== 'grill' && s.type !== 'hotgrill' && s.type !== 'doubleGrill') continue;
      const dist = Math.max(0, Math.abs(this.d - (s.d + s.len * 0.5)) - s.len * 0.5);
      if (dist < near) near = dist;
    }
    const k = 1 - near / GRILL_LOOP_RANGE;
    this.audio.loop('grill_loop', k > 0, k * k);
  }

  private beginFinish(): void {
    this.audio.stopLoops();
    this.state = 'finishing';
    this.gameplayStop();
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
      this.stack.fly(this.stack.bunTop, 0, tmpV2.set(top.x, top.y + 4, top.z), 0, true);
    }
    const H = this.stack.visualHeight; // the box wraps the drawn tower
    if (!this.finishFlags.box && this.finishFlags.bun && this.stack.flyerCount === 0 && t > 1.7) {
      this.finishFlags.box = true;
      this.finishFlags.boxed = false;
      this.box.visible = true;
      this.box.userData.t0 = t;
      this.computeResult();
    }
    if (this.finishFlags.box && !this.finishFlags.sold) {
      const bt = t - (this.box.userData.t0 as number);
      const bw = FEEL.hero.boxWidth, bh = H + PLATE_TOP + FEEL.hero.boxHeadroom;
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
        // a very tall box shrinks to a kiosk-sized one, its height early in the flight so it stays in frame
        // (normal boxes end at bh/4 on the same curve as before)
        const endH = Math.min(bh * 0.25, FEEL.boxFlyMaxHeight);
        const eh = endH < bh * 0.25 ? 1 - Math.pow(1 - Math.min(1, q), 3) : e;
        this.box.scale.set(bw * s, bh + (endH - bh) * eh, bw * s);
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
    // the four value rows carry the density compensation (fewer track pickups, same money per run)
    const comp = PAYOUT.densityPayoutComp;
    const ingredients = Math.round(s.baseValue() * comp);
    const rec = s.recipes();
    const recipes = Math.round(rec.bonus * comp);
    const cooked = s.count((l) => INGREDIENTS[l.kind].cookable && l.cook === 1 && !l.spoiled);
    const quality = Math.round(cooked * E.qualityBonusPerCooked * comp);
    const height = Math.round(s.layers.length * E.heightBonusPerLayer * comp);
    const mult = s.multiplier() * this.upgradeMult();
    const v01 = Math.max(1, Math.round((ingredients + recipes + quality + height) * mult));
    // v0.2: kitchen menu x milestone (x endless) multiplier; exactly 1 for levels 1-5
    const total = applyPayoutMultiplier(v01, this.levelIndex);
    const level = this.levelIndex + 1;
    const menu = kitchenMenuMultiplier(level);
    const recNames = this.recipeList.filter((r) => rec.counts[r.id]).map((r) => `${r.name.replace(' Burger', '').replace('Cheeseburger', 'Cheese')} x${rec.counts[r.id]}`).join(', ');
    const rows: ResultRow[] = [
      { label: 'Layers', icon: 'burger', count: s.layers.length, value: `$${fmt(ingredients)}` },
      { label: 'Recipes', icon: 'recipe', count: rec.bonus > 0 ? Object.values(rec.counts).reduce((a, b) => a + b, 0) : undefined, detail: recNames || undefined, value: `+$${fmt(recipes)}` },
      { label: 'Cooked', icon: 'cooked', count: cooked, value: `+$${fmt(quality)}` },
      { label: 'Tower height', icon: 'tower', value: `+$${fmt(height)}` },
      { label: 'Multiplier', icon: 'mult', value: `x${mult.toFixed(2)}`, neg: mult < 1 },
    ];
    if (this.savedLayers > 0) rows.push({ label: 'Protected', icon: 'protect', value: `${this.savedLayers} saved`, neg: false });
    if (Math.abs(menu - 1) > 1e-9) {
      const name = level > ENDLESS.startsAfterLevel ? 'Endless' : (KITCHENS.find((k) => k.id === this.kitchen)?.name ?? 'Kitchen');
      rows.push({ label: `${name} menu`, icon: level > ENDLESS.startsAfterLevel ? 'kitchen:endless' : `kitchen:${this.kitchen}`, value: `x${+menu.toFixed(2)}`, neg: false });
    }
    if (isPayoutMilestone(level)) rows.push({ label: this.world.level.def.boss ? 'Boss bonus' : 'Milestone bonus', icon: this.world.level.def.boss ? 'boss' : 'milestone', value: `x${PAYOUT.milestoneMult}`, neg: false });
    this.result = { total, rows };
    this.lastV01Payout = v01;
    if (this.simulating) return;
    // progress is kept even if the tab closes now; replays never move it back
    this.save.data.level = Math.max(this.save.data.level, this.levelIndex + 1);
    this.save.recordRun(total, this.runTime + this.finishT, s.layers.length);
  }

  private showResults(): void {
    this.state = 'results';
    if (this.simulating) return;
    idle(() => this.prepareNext());
    const r = this.result!;
    this.passive.flush();
    this.ui.setMenuVisible(false);
    this.ui.holdMoney(r.total); // credited coin by coin as they reach the counter
    this.ui.setMoney(this.save.data.money);
    this.ui.showResults({
      data: { rows: r.rows, total: r.total },
      money: () => this.save.data.money,
      upgrades: () => this.economy.infos(),
      goal: () => this.empire.nextGoal(),
      onBuy: (id: UpgradeIdV2) => this.buy(id),
      onNext: () => this.nextLevel(),
      onEmpire: () => this.openEmpire(),
      onLevels: () => this.showLevels(),
      onTotalShown: (x, y) => {
        const coins = Math.min(14, 4 + Math.floor(r.total / 40));
        this.ui.flyCoins(x, y, coins, r.total, () => this.audio.play('coin'), () => {
          this.ui.setMoney(this.save.data.money);
          this.audio.play('cash');
          this.showPendingUnlocks();
        });
      },
    });
  }

  private buy(id: UpgradeIdV2): boolean {
    if (!this.economy.buy(id)) return false;
    this.ui.setMoney(this.save.data.money);
    this.audio.play('upgrade');
    return true;
  }

  // ------------------------------------------------------------ camera
  /**
   * Camera targets. The run camera frames the drawn (visual) tower, which is bounded (FEEL.tower), so it
   * stops pulling back at camMaxHeight: the tower top stays at about mid-screen and the sightline over it
   * meets the belt < 10 u ahead. The finish orbit (FEEL.hero) is a low 3/4 view of the drawn tower.
   */
  private camTargets(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const C = BALANCE.camera;
    const H = this.zoomH;
    const portrait = this.camera.aspect < 1;
    const dist = (C.baseDistance + H * C.distancePerUnit) * (portrait ? 1.12 : 1);
    const z = -this.d;
    if (this.state === 'finishing' || this.state === 'results') {
      const t = this.finishT;
      const E = FEEL.hero;
      const bt = this.finishFlags.box ? t - (this.box.userData.t0 as number) : -1;
      // subject: the drawn tower (plate to top bun; the bun counts before it lands), blending to the open box
      const Hv = this.stack.visualHeight;
      const bunPending = !this.finishFlags.bun || this.stack.flyerCount > 0;
      let fh = PLATE_TOP + Hv + (bunPending ? INGREDIENTS[this.stack.bunTop].height : 0);
      let fw = E.towerWidth;
      let fill = portrait ? E.fillPortrait : E.fillLandscape;
      if (bt >= 0) {
        const b = smoothstep(bt / E.boxBlendTime);
        fill += (E.boxFill - fill) * b;
        fh += (PLATE_TOP + Hv + E.boxHeadroom + E.boxLidRoom - fh) * b;
        fw += (E.boxWidth * E.boxSilhouette - fw) * b;
        const pf = smoothstep((bt - E.flightPrepStart) / E.flightPrepTime);
        fh += (Math.max(fh, E.flightFrameHeight) - fh) * pf;
      }
      // distance that makes the subject fill `fill` of the frame height (and at most maxWidthFill of its width)
      const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
      const tanH = tanV * this.camera.aspect;
      const D = Math.max(E.minDistance, (fh * 0.5) / (tanV * fill), (fw * 0.5) / (tanH * E.maxWidthFill));
      const pitch = THREE.MathUtils.degToRad(E.pitchLow + (E.pitchTall - E.pitchLow) * Math.min(1, Math.max(0, (fh - 2.4) / (E.pitchRefHeight - 2.4))));
      const a = Math.min(1, Math.max(0, (t - E.orbitDelay) / E.orbitTime));
      const ang = E.swing * smoothstep(a) + E.drift * Math.max(0, t - E.orbitDelay);
      const lookY = fh * E.lookFrac, hr = D * Math.cos(pitch);
      outPos.set(Math.sin(ang) * hr, lookY + D * Math.sin(pitch), z + Math.cos(ang) * hr);
      outLook.set(0, lookY, z);
      if (bt > 0.7) {
        // box flight: the look follows the box, then the eye and look blend to the v0.1 kiosk view
        const w = smoothstep((bt - 0.7) / E.flightCamTime);
        const kz = -(this.world.finishD + 19);
        const bx = this.box.position, by = bx.y + this.box.scale.y * 0.5;
        const f = smoothstep((bt - 0.7) / 0.25); // ease the look onto the box so there is no snap at lift-off
        outLook.set(outLook.x + (bx.x - outLook.x) * f, outLook.y + (by - outLook.y) * f, outLook.z + (bx.z - outLook.z) * f);
        outPos.lerp(tmpV3.set(4.5, 5.5 + (portrait ? 2 : 0), kz + 15 + (portrait ? 4 : 0)), w);
        outLook.lerp(tmpV3.set(0, 3.2, kz), w);
      }
      return;
    }
    const lx = this.x * C.lateralFollow;
    // tall drawn towers: the eye rises and looks further ahead (blended in past the knee; k <= 15 is the v0.1 framing)
    const T = FEEL.tower;
    const blend = Math.min(1, Math.max(0, (this.stack.layers.length - 1 - T.knee) / T.camBlendLayers));
    const ex = blend * Math.max(0, H - T.camRiseFrom);
    outPos.set(lx, C.baseHeight + H * C.heightPerUnit + ex * T.camRise, z + dist);
    outLook.set(lx * 0.7, H * C.lookHeightFactor, z - C.lookAhead - H * C.lookAheadPerUnit - ex * T.camLookFar);
  }

  private snapCamera(): void {
    this.zoomH = Math.min(FEEL.tower.camMaxHeight, this.stack.pendingHeight);
    this.camTargets(this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateCamera(dt: number): void {
    const C = BALANCE.camera;
    const targetH = Math.min(FEEL.tower.camMaxHeight, this.stack.pendingHeight);
    this.zoomH += (targetH - this.zoomH) * (1 - Math.exp(-C.zoomSmoothing * dt));
    this.camTargets(tmpV, tmpV2);
    const finishing = this.state === 'finishing' || this.state === 'results';
    const k = 1 - Math.exp(-(finishing ? 3 : C.followSmoothing) * dt);
    // while the box flies the look tracks it faster, so the rising box never leaves the frame
    const flying = finishing && this.finishFlags.box && this.finishT - (this.box.userData.t0 as number) > 0.7;
    const kl = flying ? 1 - Math.exp(-FEEL.hero.flightLookRate * dt) : k;
    if (finishing) {
      this.camPos.lerp(tmpV, k);
    } else {
      // z follows exactly (no lag jitter), x/y smoothed
      this.camPos.x += (tmpV.x - this.camPos.x) * k;
      this.camPos.y += (tmpV.y - this.camPos.y) * k;
      this.camPos.z = tmpV.z;
    }
    this.camLook.lerp(tmpV2, finishing ? kl : 1 - Math.exp(-10 * dt));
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
    // shadow frustum follows the burger and grows with the drawn tower
    const H = this.stack.visualHeight;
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
    this.empireScene?.resize(w, h);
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
        if (h.kit) { if (this.botDanger(h, cx)) score -= 20; continue; }
        const span = h.type === 'knife' ? h.r : h.type === 'spoiled' ? 0.6 : h.w / 2;
        if (Math.abs(h.x - cx) < span + 1.0) score -= 20;
      }
      for (const st of lvl.stations) {
        // v0.2 stations are all positive: steer under them (v0.1 stations keep the v0.1 bot behaviour)
        if (!st.kit || st.done || st.d < this.d || st.d > this.d + 14) continue;
        if (Math.abs(st.x - cx) < st.w / 2 - 0.2) score += 6;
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

  /** Bot: would standing at lateral cx be hit by a v0.2 hazard when the burger reaches it? */
  private botDanger(h: Hazard, cx: number): boolean {
    const w = this.world;
    const tArr = w.now + Math.max(0, h.d - this.d) / this.speed;
    const R = BALANCE.player.hitRadius;
    switch (h.type) {
      case 'spatula':
        for (const o of BOT_OFFSETS) if (Math.abs(w.spatulaX(h, tArr + o) - cx) < KH.spatula.bladeHalf + R * 0.5 + 0.4) return true;
        return false;
      case 'claw':
        for (const o of BOT_OFFSETS) if (Math.abs(w.clawX(h, tArr + o) - cx) < KH.claw.ring + R * 0.4 + 0.4) return true;
        return false;
      case 'hands':
        if (!this.inHandsZone(h, cx + Math.sign(cx) * 0.3)) return false;
        for (const o of BOT_OFFSETS) if (w.cycle(h, tArr + o) === 2) return true;
        return false;
      case 'flambe': {
        if (Math.abs(h.x - cx) >= h.w / 2 + R * 0.4 + 0.3) return false;
        const pass = h.len / this.speed;
        if (w.cycle(h, tArr - 0.2) === 2 || w.cycle(h, tArr + pass * 0.5) === 2 || w.cycle(h, tArr + pass + 0.2) === 2) return true;
        return false;
      }
      case 'laser':
        if (Math.abs(h.x - cx) >= h.w / 2 + R * 0.3 + 0.3) return false;
        if (this.stack.height + PLATE_TOP < h.h - 0.1) return false;
        for (const o of BOT_OFFSETS) if (w.cycle(h, tArr + o) === 2) return true;
        return false;
      default: return false;
    }
  }

  debugInfo(): Record<string, unknown> {
    return {
      state: this.state, level: this.levelIndex + 1, d: this.d.toFixed(1), length: this.world.finishD.toFixed(0),
      layers: this.stack.layers.length, height: this.stack.height.toFixed(2), fps: this.fps.toFixed(0),
      shown: this.stack.disp.length, visualHeight: this.stack.visualHeight.toFixed(2),
      money: this.save.data.money, calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles,
    };
  }

  debugStart(): void { this.onPlayerInput(); }
  /** Dev: replaces the tower with exactly `n` layers of a run-like mix (bypasses the 220 cap; testing only). */
  debugStack(n: number): Record<string, unknown> {
    this.stack.debugFill(n);
    this.stack.rebuildDisplay();
    this.valueDirty = true;
    return { layers: this.stack.layers.length, height: +this.stack.height.toFixed(2), shown: this.stack.disp.length, visualHeight: +this.stack.visualHeight.toFixed(2) };
  }
  /** Advances the simulation deterministically (used by automated tests while the tab may be throttled). */
  debugStep(seconds: number, dt = 1 / 60): void {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) {
      if (this.state !== 'paused') this.update(dt);
      this.ui.updateFloats(dt);
    }
    this.draw();
  }
  /** Dev: growth-estimate features per level (calibration of FEEL.tower.growth against debugSim). */
  debugGrowthFeatures(count = 110): Array<GrowthFeatures & { level: number; start: number; pickups: number }> {
    const out = [];
    for (let i = 0; i < count; i++) {
      const def = levelDef(i);
      const specs = expandLevel(def).specs;
      out.push({ level: i + 1, start: def.start?.length ?? 0, pickups: specs.filter((s) => s.t === 'pickup').length, ...growthFeatures(specs) });
    }
    return out;
  }

  /** Lengths + validator warnings for levels 1..count (default 100 + 10 endless). */
  debugLevelLengths(count = 110): Array<{ level: number; kitchen: string; archetype: string; length: number; seconds: number; speed: number; warnings: string[] }> {
    const out = [];
    for (let i = 0; i < count; i++) {
      const def = levelDef(i);
      const { specs, length } = expandLevel(def);
      out.push({
        level: i + 1, kitchen: def.kitchen ?? 'classic', archetype: def.archetype ?? '', length: Math.round(length),
        seconds: +(length / def.speed).toFixed(1), speed: +def.speed.toFixed(2), warnings: validateLevel(def, specs, length),
      });
    }
    return out;
  }

  /**
   * Runs one level headlessly to the results with bot / idle / reckless steering (deterministic, no
   * rendering, no save writes). Upgrades default to 0 (the balance reference); pass overrides to test them.
   */
  debugSim(levelIndex: number, mode: SimMode = 'bot', upgrades: Partial<Record<UpgradeIdV2, number>> = {}): SimResult {
    const d = this.save.data;
    const keep = { ...d.upgrades };
    const autoplay = this.autoplay;
    for (const id of UPGRADE_IDS) d.upgrades[id] = upgrades[id] ?? 0;
    this.simulating = true;
    try {
      this.loadLevel(levelIndex);
      this.autoplay = false;
      this.simMode = mode;
      this.onPlayerInput();
      const dt = 1 / 60;
      let t = 0;
      const T = FEEL.tower;
      const kAt: number[] = [];
      let reachCount = -1, reachHeight = -1, maxVisualRun = 0, visualAtFinish = -1;
      const vAt: number[] = [];
      while (this.state !== 'results' && t < 300) {
        this.update(dt); t += dt;
        if (visualAtFinish < 0 && this.state === 'finishing') visualAtFinish = +this.stack.visualHeight.toFixed(2);
        if (this.state !== 'running') continue;
        maxVisualRun = Math.max(maxVisualRun, this.stack.visualHeight);
        while (vAt.length <= Math.floor(Math.min(1, this.d / this.world.finishD) * 20 + 1e-9)) vAt.push(+this.stack.visualHeight.toFixed(2));
        const p = Math.min(1, this.d / this.world.finishD);
        const k = this.stack.layers.length - 1;
        while (kAt.length <= Math.floor(p * 20 + 1e-9)) kAt.push(k);
        if (reachCount < 0 && this.stack.disp.length - 1 >= 0.95 * (T.knee + T.plateauExtra)) reachCount = +p.toFixed(3);
        if (reachHeight < 0 && this.stack.visualHeight >= 0.95 * T.maxVisualHeight) reachHeight = +p.toFixed(3);
      }
      while (kAt.length < 21) kAt.push(this.stack.layers.length - 2);
      const def = this.world.level.def;
      const { specs, length } = expandLevel(levelDef(levelIndex));
      const rec = this.stack.recipes();
      return {
        level: levelIndex + 1, mode, kitchen: this.kitchen, archetype: def.archetype ?? '', payout: this.result?.total ?? 0,
        v01Payout: this.lastV01Payout, layers: this.stack.layers.length, maxLayers: this.maxLayers,
        capHit: this.maxLayers >= BALANCE.stack.maxLayers || this.stack.overflow > 0, overflow: this.stack.overflow,
        expected: +this.expectedLayers.toFixed(1), reachMax: reachHeight, reachCount, reachHeight, finalVisual: +this.stack.visualHeight.toFixed(2), kAt, vAt, maxVisualRun: +maxVisualRun.toFixed(2), visualAtFinish,
        seconds: +(length / def.speed).toFixed(1), runSeconds: +this.runTime.toFixed(1), recipes: rec.counts,
        hazardHits: this.hazardHits, savedLayers: this.savedLayers, warnings: validateLevel(def, specs, length),
      };
    } finally {
      for (const id of UPGRADE_IDS) d.upgrades[id] = keep[id];
      this.simMode = null;
      this.simulating = false;
      this.autoplay = autoplay;
    }
  }

  /** Dev: pretend the player was away `minutes` (moves lastSeen/highWater back) and opens the claim window. */
  debugOffline(minutes: number): OfflineResult {
    const p = this.save.data.passive;
    const t = Date.now() - minutes * 60000;
    p.lastSeenWallMs = t;
    p.highWaterWallMs = t;
    this.save.write();
    const r = this.passive.onShow();
    this.offerOffline(r);
    return r;
  }

  /** Dev: adds money (saved). */
  debugMoney(amount: number): number {
    this.save.addMoney(amount);
    this.save.write();
    this.ui.setMoney(this.save.data.money);
    if (this.state === 'results') this.ui.refreshResults();
    if (this.state === 'empire') this.empireUI.refresh();
    return this.save.data.money;
  }

  /** Dev: shows the unlock popup for one 1-based level (does not mark anything seen). */
  debugUnlocks(level: number): number {
    const list = allUnlocks().filter((u) => u.level === level);
    if (list.length) { this.audio.play('unlock'); this.ui.showUnlocks(list, () => undefined); }
    return list.length;
  }

  /**
   * Dev: simulated campaign from a fresh save (scratch storage, the real save is untouched).
   * Each run = debugSim(level, 'bot', current upgrades) × `skill`, plus passive income for `minPerRun`
   * minutes; then the "buy the cheapest available item" policy repeats until nothing is affordable.
   */
  debugCampaign(runs = 30, skill = 0.8, minPerRun = 1.1): CampaignRow[] {
    const mem = new Map<string, string>();
    const save = new Save({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); } });
    const eco = new Economy(save);
    const emp = new Empire(save, eco);
    const rows: CampaignRow[] = [];
    for (let run = 1; run <= runs; run++) {
      const level = save.data.level; // 0-based
      const sim = this.debugSim(level, 'bot', { ...save.data.upgrades });
      const payout = Math.max(1, Math.round(sim.payout * skill));
      const passive = Math.floor(emp.incomePerMin() * minPerRun);
      save.data.level = level + 1;
      save.recordRun(payout, sim.runSeconds, sim.layers);
      save.addMoney(passive);
      const bought: string[] = [];
      for (;;) {
        let best: { cost: number; buy: () => void; name: string } | null = null;
        for (const u of eco.infos()) {
          if (!u.unlocked || u.cost === null || (best && u.cost >= best.cost)) continue;
          const id = u.id;
          best = { cost: u.cost, name: `${UPGRADES_V2[id].name} ${u.level + 1}`, buy: () => eco.buy(id) };
        }
        for (const b of emp.infos()) {
          if (!b.unlocked || b.nextCost === null || (best && b.nextCost >= best.cost)) continue;
          const id = b.id;
          best = { cost: b.nextCost, name: `${b.name} S${b.stage + 1}`, buy: () => emp.buy(id) };
        }
        if (!best || best.cost > save.data.money) break;
        best.buy();
        bought.push(best.name);
      }
      save.write();
      rows.push({
        run, level: level + 1, payout, passive, cumulative: save.data.totalEarned, money: save.data.money,
        incomePerMin: Math.round(emp.incomePerMin()), bought,
      });
    }
    return rows;
  }
}
