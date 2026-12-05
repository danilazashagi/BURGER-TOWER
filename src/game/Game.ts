// Game orchestrator: state machine, player movement, collisions, camera,
// finish sequence, progression and UI wiring.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BALANCE, KITCHEN_HAZARDS as KH, KITCHEN_STATIONS as KS } from '../config/balance';
import { FEEL, KIND_FX_COLOR as KIND_COLOR } from '../config/feel';
import { TALL, setTowerMode } from '../config/towerMode';
import { ACTIVE_RUN_CAM, CAM_PRESET, FINISH_WHOLE, TOP_H, setCamPreset, type CamPreset, type RunCamAspect } from '../config/camera';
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
import { SAVE_KEYS, Save } from '../core/Save';
import type { Platform } from '../platform/Platform';
import { Environment } from '../render/Environment';
import { IngredientRenderer } from '../render/IngredientRenderer';
import { buildPlate, PLATE_TOP } from '../render/IngredientModels';
import { Materials } from '../render/Materials';
import { warmGpu } from '../render/geo';
import { Particles, col } from '../render/Particles';
import { Props } from '../render/Props';
import { renderIcons } from '../render/Icons';
import { setSignFood } from '../render/SignIcons';
import { loadFinishAssets } from '../render/Assets';
import { FinishProps } from '../render/FinishProps';
import { UI, fmt, type ResultRow, type VolumeSetting } from '../ui/UI';
import { TownUI } from '../ui/TownUI';
import { UiIcons } from '../render/UiIcons';
import { TownScene, prefetchTownModels, type TownSfx } from './TownScene';
import { TOWN_OPEN_LEVEL, ZONES, padFillTime } from '../config/town';
import { Stack, type Layer } from './Stack';
import { Finale, customersFor } from './Finale';
import { World, expandLevel, levelDef, validateLevel, type Gate, type Hazard, type Pickup, type Station } from './World';
import { kitchenOfLevel } from './LevelComposer';
import { expectedRunLayers, growthFeatures, type GrowthFeatures } from './LevelCheck';

type State = 'ready' | 'running' | 'finishing' | 'results' | 'paused' | 'town';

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
  dispenser: '📦', doubleGrill: '🔥', toaster: '🍞', slicer: '🥬', megaDispenser: '📦', recipeDispenser: '🧾',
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
/** Plaza sounds missing from the manifest fall back to these (money_tick stays silent). */
const TOWN_SFX_FALLBACK: Record<TownSfx, SfxId | null> = { pad_coin: 'coin', pad_done: 'cash', build: 'build', zone_open: 'unlock', money_tick: null, click: 'click', error: 'error' };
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
const tmpV4 = new THREE.Vector3();
const tmpSpout2 = new THREE.Vector3();
const FOG_NEAR = 55, FOG_FAR = 170;
/** Run sun: fixed direction (offset 8, 25, 10 = the old height-driven sun at a mid-run drawn height of 3 u; it used
 *  to swing from 8, 22, 10 at an empty plate to 8, 27.6, 10 at the plateau) and its light-space basis (texel
 *  snapping; matches the shadow camera's lookAt basis with up = +y). */
const SUN_DIR = new THREE.Vector3(8, 25, 10).normalize();
const SUN_DIST = Math.hypot(8, 22, 10);
/** Fixed extra light distance (covers the drawn tower; the shadow reads <= ~6.4 u in both modes) and depth range. */
const SUN_BACK = 7;
const SUN_FAR = 80 + 3 * SUN_BACK;
/** Shadow-only warm-up camera: on a layer nothing uses, so a warm render runs the shadow pass only. */
const WARM_CAM = new THREE.PerspectiveCamera();
WARM_CAM.layers.set(31);
const SUN_X = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const SUN_Y = new THREE.Vector3().crossVectors(SUN_DIR, SUN_X);
const UP_COLORS = ['#ffe066', '#fff3a0', '#ffffff'];
/** Juice: kinds that drip + glint when they land (FEEL.juice.wetDrips). */
const WET_KINDS: ReadonlySet<Kind> = new Set<Kind>(['tomato', 'cheese', 'swiss', 'egg', 'pickle', 'jalapeno']);
const PATTY_KINDS: ReadonlySet<Kind> = new Set<Kind>(['patty', 'chicken', 'wagyu', 'plant']);
const isPattyKind = (k: Kind): boolean => PATTY_KINDS.has(k);
/** Runs `fn` when the browser is idle (Safari has no requestIdleCallback: short timeout instead). */
const idle = (fn: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 1500 });
  else setTimeout(fn, 300);
};
/** Resolves when the GPU has finished every command issued so far (fence polled from timers: no main-thread stall). */
const gpuIdle = (r: THREE.WebGLRenderer): Promise<void> => new Promise((done) => {
  const gl = r.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) { done(); return; }
  gl.flush();
  const poll = (): void => {
    if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(poll, 8); return; }
    gl.deleteSync(sync);
    done();
  };
  poll();
});
const smoothstep = (k: number) => { const u = Math.min(1, Math.max(0, k)); return u * u * (3 - 2 * u); };
/** World y of a prop handle part (stream nozzle, hopper), with its parents' matrices brought up to date. */
const partWorld = (o: THREE.Object3D, out: THREE.Vector3) => { o.updateWorldMatrix(true, false); return out.setFromMatrixPosition(o.matrixWorld); };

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
  private townUI!: TownUI;
  private town: TownScene | null = null;
  private townFrom: 'ready' | 'results' = 'ready';
  /** Save + Empire the town pads pay into (swapped for a scratch pair by debugTownCheck). */
  private townMeta: { save: Save; empire: Empire; lock: () => boolean };
  /** Offline claim seq already shown in a window (never two windows for one token). */
  private claimShownSeq = 0;
  private plate: THREE.Mesh;
  /** Finish pickup zone (counter, worker, customers, portions) and its sequence. */
  private finishZone: FinishProps;
  private finale: Finale;
  /** Track distance of the pickup counter (the belt ends there). */
  private counterD = 0;
  /** finish.glb / people.glb arrived: swapped in at the next level load (never mid-run). */
  private finishGlbPending = false;
  /** One-time shadow-pass warm-up of the skinned people (renderer.compile skips depth programs). */
  private finishWarm = false;
  private finishWarmKitchen: KitchenId | null = null;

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
  private zoomH = 0;
  /** TALL mode: smoothed lateral 3/4 offset and lateral follow of the run camera (rule B). */
  private camSide = 0;
  private camSpeed = 0; // camera presets: smoothed level speed (u/s)
  private camFollow: number = BALANCE.camera.lateralFollow;
  /** TALL mode: finish size factor z (0 = the classic finish; set at the finish line from the drawn height). */
  private finishZ = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private valueDirty = true;
  private valueTimer = 0;
  private recipeCounts: Record<string, number> = {};
  private finishT = 0;
  private finishFlags = { bun: false, landed: false, hop: false, serve: false, results: false, skipped: false };
  private finishFrom = { d: 0, x: 0, v: 0, T: 1, landT: -1, hopT: -1 };
  /** Stack base height (the burger hops onto the pickup counter). */
  private baseY = 0;
  /** Results Space/Enter/NEXT ignored until this time (a skip tap must not also press NEXT). */
  private resultsGuardUntil = 0;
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
    this.townMeta = { save: this.save, empire: this.empire, lock: () => this.passive.hasLock };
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
    // fixed light distance + depth range (see updateCamera); bias = the old -0.0004 over the old mid range (~85 u)
    this.sun.shadow.bias = -0.0004 * 85 / SUN_FAR;
    this.sun.shadow.camera.far = SUN_FAR;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.env = new Environment(this.scene, this.mats);
    this.props = new Props(this.mats);
    this.ing = new IngredientRenderer(this.scene);
    this.particles = new Particles(this.scene);
    this.world = new World(this.scene, this.props, this.particles, this.mats);
    this.world.onSlam = (h) => this.onSpatulaSlam(h);
    this.world.onTape = () => { if (!this.simulating) this.audio.play('whoosh'); };
    this.plate = new THREE.Mesh(buildPlate(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.05 }));
    this.plate.castShadow = true;
    this.plate.receiveShadow = true;
    this.scene.add(this.plate);
    this.finishZone = new FinishProps(this.mats);
    this.scene.add(this.finishZone.group);
    this.finale = new Finale(this.finishZone, this.stack, this.particles, {
      onPay: (share, at) => this.onCustomerPay(share, at),
      sfx: (id, fb) => { if (!this.simulating) this.audio.playOr(id, fb); },
    });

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
    // tap / click anywhere skips the finish sequence (after a short guard)
    window.addEventListener('pointerdown', () => { if (this.state === 'finishing') this.skipFinish(); });
    document.addEventListener('visibilitychange', () => this.onVisibility(document.hidden));
    // pagehide also fires on unload/bfcache: credit + stamp lastSeen + release the tab lock
    window.addEventListener('pagehide', () => this.passive.onHide());
    this.resize();
  }

  /** Tab hidden/shown. A finish in progress is not paused: it simply continues (its payout is already saved). */
  private onVisibility(hidden: boolean): void {
    if (hidden) {
      if (this.state === 'running') this.pause();
      // a pad drain stops at once (the deposit is written); it resumes only after the player steps on again
      if (this.state === 'town') this.town?.stopAllDrains();
      this.audio.suspend(true);
      this.passive.onHide();
    } else {
      this.audio.suspend(false);
      this.offerOffline(this.passive.onShow());
    }
  }

  /** Builds icons/UI (needs a live renderer) and loads the saved level. Resolves once the first frame is drawn
   *  (the boot screen stays up until then). */
  start(): Promise<void> {
    const icons = renderIcons(this.renderer, this.ing);
    setSignFood(icons); // station / gate signs draw our food icons (render/SignIcons.ts)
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
      if (item === 'town') this.openTown('saved');
      else if (item === 'levels') this.showLevels();
      else this.showSettings();
    };
    this.ui.onPlay = () => {
      this.audio.unlock();
      if (this.state === 'ready' && !this.ui.modalOpen && performance.now() >= this.pointerGuardUntil) { this.audio.play('click'); this.onPlayerInput(); }
    };
    this.ui.incomeRate = () => this.passive.ratePerMin();
    this.ui.onBuild = (id) => {
      this.audio.unlock();
      if (this.state !== 'ready' || this.ui.modalOpen) return;
      this.audio.play('click');
      this.openTown(id);
    };
    this.townUI = new TownUI(document.getElementById('ui')!, this.uiIcons);
    // icon warm-up waits while a run is on screen (each icon render is a GPU readback)
    this.uiIcons.busy = () => this.state === 'running' || this.state === 'finishing';
    this.ui.setMoney(this.save.data.money);
    this.loadLevel(this.save.data.level); // also compiles all programs + uploads textures (warmGpu)
    // meta: offline income window, then anything unlocked but never announced
    seedSeenUnlocks(this.save);
    this.offerOffline(this.passive.start(!document.hidden));
    this.showPendingUnlocks();
    // Burger Plaza models (lazy): fetched once the plaza is open; each arrival is applied in idle slices on the
    // ready / results screens and the scene is compiled in the background, so the first open is instant.
    // (empire.glb is no longer fetched: nothing uses it since the Plaza replaced the Empire screen.)
    setTimeout(() => {
      if (this.save.data.maxLevelReached >= TOWN_OPEN_LEVEL) prefetchTownModels(() => this.prepareTown());
    }, 2500);
    // finish counter + people models (optional): fetched right after boot so even a first run that starts at once
    // ends at the real counter; swapped in on an idle screen, early in a run (counter far ahead) or at a level load
    setTimeout(() => {
      void loadFinishAssets().then(({ finish, people }) => {
        if (!finish && !people) return;
        this.finishGlbPending = true;
        this.applyFinishGlb();
      });
    }, 300);
    // Boot warm-up behind the loader: wait until every program has linked (KHR_parallel_shader_compile: the links run
    // on driver threads instead of stalling the first frames one program at a time), then draw the first frame here
    // too (shadow-depth programs, first-use texture binds). Capped so a slow driver never blocks the boot.
    // The GPU's share of that first frame (driver-side shader work, shadow map, uploads) is awaited with a fence too,
    // so it is not paid by the first visible frame either.
    // The plaza scene (placeholder build, ~0.1-0.3 s of CPU) is constructed while the GPU works on that frame.
    const ready = this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined).then(() => {
      this.draw();
      this.uiIcons.renderFront(); // this level's tip icons (a run started at once must not render them mid-run)
      const gpu = gpuIdle(this.renderer);
      if (this.save.data.maxLevelReached >= TOWN_OPEN_LEVEL) this.ensureTown();
      return gpu;
    });
    return Promise.race([ready, new Promise<void>((r) => setTimeout(r, 4000))]).then(() => {
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    });
  }

  // ------------------------------------------------------------ meta: passive income, unlocks, empire
  private onPassiveCredit(amount: number): void {
    if (!this.ui) return;
    this.ui.setMoney(this.save.data.money, false);
    // no "+$" spam during runs: the counter just counts up quietly
    if (this.state === 'ready' || this.state === 'results' || this.state === 'paused' || this.state === 'town') this.ui.moneyTick(amount);
    if (this.state === 'results') this.ui.refreshResults();
    else if (this.state === 'ready') this.ui.setReadyGoal(this.empire.nextGoal());
    else if (this.state === 'town') this.town?.coinTick();
  }

  private onExternalReload(): void {
    if (!this.ui) return;
    this.ui.setMoney(this.save.data.money);
    if (this.state === 'town') this.town?.syncState();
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
    if (this.state === 'town') this.town?.syncState();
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
      tall: TALL, onTall: (on) => { this.save.write(); setTowerMode(on ? 'tall' : 'classic'); },
      cam: TALL ? CAM_PRESET : undefined, onCam: (p: CamPreset) => { this.save.write(); setCamPreset(p); },
    });
  }

  /** Burger Town scene (built on first use or in results idle time). Pads pay through `townMeta`. */
  private ensureTown(): TownScene {
    if (this.town) return this.town;
    const m = () => this.townMeta;
    this.town = new TownScene({
      renderer: this.renderer,
      environment: this.scene.environment,
      info: (id) => m().empire.info(id),
      money: () => m().save.data.money,
      maxLevel: () => m().save.data.maxLevelReached,
      pay: (id, amount) => m().empire.deposit(id, amount),
      write: () => m().save.write(),
      canDrain: () => m().lock(),
      districtsSeen: () => m().save.data.town.districtsSeen,
      markDistrictsSeen: (mask) => { m().save.data.town.districtsSeen = mask; m().save.write(); },
      sfx: (id, step) => { if (this.state === 'town') this.townSfx(id, step); },
      onBuilt: (id, stage) => this.onTownBuilt(id, stage),
      onDrain: () => { if (m().save === this.save) this.ui.setMoney(this.save.data.money, false); },
      onPlayStop: () => this.leaveTown(),
      modelsArrived: () => { if (this.state === 'results' || this.state === 'ready') idle(() => this.prepareTown()); },
      icons: this.uiIcons,
    });
    this.town.resize(window.innerWidth, window.innerHeight);
    return this.town;
  }

  /** Results idle time: build the town, fetch its models and compile its programs before the first open. */
  private prepareTown(): void {
    if (this.plazaPrep || this.save.data.maxLevelReached < TOWN_OPEN_LEVEL) return;
    this.plazaPrep = true;
    // one slice per idle callback (scene build, one model file, async compile, final warm-up); stops outside the
    // ready / results screens (the next results screen or model arrival resumes it)
    const step = (): void => {
      if (this.state !== 'results' && this.state !== 'ready') { this.plazaPrep = false; return; }
      const more = this.town ? this.town.prepareStep() : (this.ensureTown(), true);
      if (more) idle(step); else this.plazaPrep = false;
    };
    idle(step);
  }
  private plazaPrep = false;

  /** Opens Burger Town from the ready or results screen. `spawn`: a business (BUILD shortcut), 'saved' or 'home'. */
  openTown(spawn: BusinessId | 'saved' | 'home' = 'saved'): boolean {
    if (this.state !== 'ready' && this.state !== 'results') return false;
    if (this.save.data.maxLevelReached < TOWN_OPEN_LEVEL) {
      this.audio.play('error');
      this.ui.toastTip(`Burger Plaza opens at level ${TOWN_OPEN_LEVEL}`, 'ui_empire');
      return false;
    }
    this.townFrom = this.state;
    this.state = 'town';
    this.audio.stopLoops();
    this.audio.play('open');
    this.passive.flush();
    const t = this.ensureTown();
    t.resize(window.innerWidth, window.innerHeight);
    const td = this.save.data.town;
    const fresh = t.open(spawn, td.pos);
    this.ui.setOverlayHidden(true);
    this.ui.setHudVisible(false);
    this.ui.setMenuVisible(false);
    this.ui.setPauseVisible(false);
    this.ui.setTopVisible(true);
    this.ui.showHint(false);
    this.ui.setMoney(this.save.data.money);
    const touch = matchMedia('(pointer: coarse)').matches;
    this.townUI.show({
      pads: () => t.pads,
      project: (x, y, z, out) => t.project(x, y, z, out),
      stick: t.controls.stick,
      zone: () => t.currentZone(),
      maxLevel: () => this.save.data.maxLevelReached,
      nextLevel: () => this.townFrom === 'results' ? this.levelIndex + 2 : this.levelIndex + 1,
      playStop: () => t.playStopPos(tmpV),
      zoneBoard: (id) => t.zoneBoard(id, tmpV) ? tmpV : null,
      plotHeight: (id) => t.plotHeight(id),
      touch,
      firstVisit: !td.firstVisitDone,
      onPlay: () => { this.audio.unlock(); this.leaveTown(); },
    });
    if (fresh.length) this.townUI.zoneOpen(fresh);
    if (!td.firstVisitDone) { td.firstVisitDone = true; this.save.write(); }
    return true;
  }

  /** Leaves the town straight into the next level's ready state (from results) or back to the ready screen. */
  leaveTown(): void {
    if (this.state !== 'town' || !this.town) return;
    this.save.data.town.pos = this.town.close();
    this.save.write();
    this.townUI.hide();
    this.ui.setPauseVisible(true);
    this.input.reset();
    this.last = performance.now();
    this.pointerGuardUntil = performance.now() + FEEL.inputGuardMs;
    if (this.townFrom === 'results') {
      // results panel is replaced by the next level (loadLevel closes the overlay)
      this.state = 'results';
      this.nextLevel();
      return;
    }
    this.state = 'ready';
    this.audio.play('close');
    this.ui.setTopVisible(true);
    this.ui.setHudVisible(true);
    this.ui.setMenuVisible(true);
    this.ui.setMoney(this.save.data.money);
    this.ui.setReadyGoal(this.empire.nextGoal());
    this.ui.setTownLocked(this.save.data.maxLevelReached < TOWN_OPEN_LEVEL);
    this.ui.showHint(true, this.levelIndex === 0 ? 'Drag to Move' : 'Drag to Start');
  }

  /** A stage was completed on a pad (Empire.deposit already bought it and saved). */
  private onTownBuilt(id: BusinessId, stage: number): void {
    if (this.townMeta.save !== this.save) return; // debugTownCheck scratch save
    const name = this.empire.spec(id).name;
    this.ui.setMoney(this.save.data.money);
    this.townUI.built();
    this.ui.toastTip(stage === 1 ? `${name} opened!` : `${name}: stage ${stage}!`, `biz_${id}`);
    if (stage === 1 && this.empire.spec(id).kind === 'big' && this.economy.bigOwned() === 3 && this.economy.isUnlocked('businessIncome')) this.ui.toastTip('New upgrade: Business Income', 'up_income');
  }

  /** Plaza sounds: new manifest events with fallbacks to existing ones while the audio pass is pending. */
  private townSfx(id: TownSfx, step = 0): void {
    if (this.audio.has(id)) { this.audio.play(id, step); return; }
    const fb = TOWN_SFX_FALLBACK[id];
    if (fb) this.audio.play(fb);
  }

  // ------------------------------------------------------------ level flow
  loadLevel(index: number): void {
    this.audio.stopLoops();
    this.gameplayStop(); // a run left mid-way (dev reload) still closes its gameplay window
    this.levelIndex = index;
    const lvl = this.world.build(index);
    const kitchen = kitchenOfLevel(index + 1);
    this.kitchen = kitchen.id;
    // the belt ends at the pickup counter (first conveyor module edge >= counterGap past the finish line)
    this.counterD = Environment.beltEndAfter(lvl.length + FEEL.finish.counterGap);
    this.env.build(lvl.length + 30, kitchen.id, this.counterD);
    if (this.finishGlbPending && !this.simulating) this.applyFinishGlb(false);
    this.finishZone.build(kitchen.id);
    this.finale.origin.set(0, -this.finishZone.beltTop, -this.counterD);
    this.finale.reset();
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
    this.hitStop = 0; this.hintTimer = 0; this.baseY = 0;
    this.kickX = this.kickY = this.kickVX = this.kickVY = 0;
    this.particles.clear();
    this.result = null;
    this.recipeCounts = {};
    this.input.reset();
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
    this.ui.resetRun();
    this.ui.hideReadout();
    this.finishZ = 0;
    this.ui.setHudVisible(true);
    this.ui.setTopVisible(true);
    this.ui.setMenuVisible(true);
    this.ui.setLevel(index + 1, kitchen.id);
    this.ui.setProgressMarks(this.world.level.stations.map((st) => st.d / this.world.finishD));
    this.ui.setReadyGoal(this.empire.nextGoal());
    this.ui.setTownLocked(this.save.data.maxLevelReached < TOWN_OPEN_LEVEL);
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

  /** Load-time GPU warm-up (all programs incl. hidden props/finish zone/particles/gate flashes + textures),
   *  so nothing compiles or uploads mid-run. Repeated loads cost only lookups. */
  private warmGpu(): void {
    if (this.simulating || !this.ui) return;
    warmGpu(this.renderer, this.scene, this.camera);
    // plain (non-instanced, non-skinned) shadow casters whose material has not been through a shadow pass yet
    // (e.g. a level's finish pillars): a proxy mesh with the same geometry + material links the same depth program
    const proxies: THREE.Mesh[] = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.castShadow || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
      if (Array.isArray(m.material) || this.depthWarmed.has(m.material) || m.geometry.morphAttributes.position) return;
      this.depthWarmed.add(m.material);
      const p = new THREE.Mesh(m.geometry, m.material);
      p.castShadow = true; p.frustumCulled = false; p.position.copy(this.finale.origin); p.customDepthMaterial = m.customDepthMaterial;
      proxies.push(p);
    });
    if (!this.finishWarm || this.finishWarmKitchen !== this.kitchen || proxies.length) {
      // renderer.compile() builds no shadow-depth programs: draw the zone once (culling off) so the skinned people's
      // depth (shadow) program exists before they first enter the sun's shadow frustum. Drawn alone in a scratch
      // scene with the same light rig, fog and environment (same program keys) into a tiny target: the old warm-up
      // re-rendered the whole level with a 2048 shadow pass (a ~0.4 s GPU hitch when finish.glb arrived after boot).
      this.finishWarm = true;
      this.finishWarmKitchen = this.kitchen; // each kitchen's counter has its own materials (e.g. the Future deck glow)
      const list: THREE.Object3D[] = [];
      this.finishZone.allMeshes(list);
      const keep = list.map((o) => [o.frustumCulled, o.visible] as const);
      const grp = this.finishZone.group, parent = grp.parent, gVis = grp.visible;
      const vis: THREE.Object3D[] = [];
      grp.traverse((o) => { if (!o.visible) { vis.push(o); o.visible = true; } });
      for (const o of list) { o.frustumCulled = false; o.visible = true; }
      const tmp = new THREE.Scene();
      tmp.fog = this.scene.fog; tmp.environment = this.scene.environment; tmp.environmentIntensity = this.scene.environmentIntensity;
      const hemi = this.scene.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight | undefined;
      const sun = new THREE.DirectionalLight(0xffffff, 1);
      sun.castShadow = true;
      // lights are layer-tested: both stay visible to WARM_CAM (light counts are in every program key, depth included;
      // the sun runs the shadow pass); the extra shadow-camera layer makes the shadow pass test layer 0, not WARM_CAM's
      sun.layers.enable(31);
      sun.shadow.camera.layers.enable(1);
      sun.shadow.mapSize.set(16, 16);
      sun.target.position.copy(this.finale.origin);
      sun.position.copy(this.finale.origin).add(tmpV.set(8, 22, 10));
      const sc = sun.shadow.camera; sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.far = 120;
      const hemi2 = new THREE.HemisphereLight(hemi?.color ?? 0xffffff, hemi?.groundColor ?? 0xffffff, 1);
      hemi2.layers.enable(31);
      tmp.add(hemi2, sun, sun.target, grp, ...proxies);
      this.warmRt ??= new THREE.WebGLRenderTarget(16, 16);
      const prev = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.warmRt);
      // the main pass draws nothing (camera on an unused layer: an off-screen main pass would only link
      // NoToneMapping variants nobody uses); the shadow pass draws every caster
      WARM_CAM.position.copy(this.camera.position); WARM_CAM.quaternion.copy(this.camera.quaternion);
      // compile first: three runs the shadow pass before it sets up the lights of a scene's render state, so a first
      // render of a fresh scene would link depth programs keyed for zero lights (not the ones the game uses); compile()
      // sets that light state up (its main-pass programs are the scene's, already linked: lookups only)
      this.renderer.compile(tmp, WARM_CAM);
      this.renderer.render(tmp, WARM_CAM);
      this.renderer.setRenderTarget(prev);
      sun.shadow.dispose();
      parent?.add(grp);
      grp.visible = gVis;
      for (const o of vis) o.visible = false;
      list.forEach((o, i) => { o.frustumCulled = keep[i][0]; o.visible = keep[i][1]; });
      this.finale.reset();
    }
  }
  private warmRt: THREE.WebGLRenderTarget | null = null;
  private depthWarmed = new WeakSet<THREE.Material>();

  /** Swaps finish.glb / people.glb in (between runs only) and compiles their programs. */
  private applyFinishGlb(rebuild = true): void {
    if (!this.finishGlbPending) return;
    void loadFinishAssets().then(({ finish, people }) => {
      // mid-run only while the counter is still far ahead (out of view); otherwise the next level load picks them up
      if (this.state === 'finishing' || (this.state === 'running' && this.counterD - this.d < FEEL.finish.glbSwapAhead)) return;
      if (this.state === 'paused' || this.state === 'town') return;
      this.finishGlbPending = false;
      if (!this.finishZone.applyGlb(finish, people)) return;
      this.finishWarm = false;
      if (rebuild) {
        this.finishZone.build(this.kitchen);
        if (this.state === 'ready' || this.state === 'running') this.finale.reset();
        // link the new programs in the background (KHR_parallel_shader_compile), then the cheap warm-up
        this.renderer.compileAsync(this.finishZone.group, this.camera, this.scene).catch(() => undefined).then(() => this.warmGpu());
      }
    });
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
    if (this.state === 'town') {
      // Space / Enter / Esc: straight back to the run (the town's Play button)
      if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') && !e.repeat) { e.preventDefault(); this.leaveTown(); }
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.state === 'running') this.pause();
      else if (this.state === 'paused') { this.audio.play('close'); this.ui.closeOverlay(); this.resume(); }
    }
    if (e.code === 'Space' || e.code === 'Enter') {
      if (this.state === 'finishing') { e.preventDefault(); this.skipFinish(); }
      else if (this.state === 'results' && performance.now() >= this.resultsGuardUntil) this.nextLevel();
    }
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
      tall: TALL, onTall: (on) => { this.save.write(); setTowerMode(on ? 'tall' : 'classic'); },
      cam: TALL ? CAM_PRESET : undefined, onCam: (p: CamPreset) => { this.save.write(); setCamPreset(p); },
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
    if (this.state === 'town') { this.drawTown(raw); return; }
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
      else if (this.simMode === 'reckless') delta = lim * Math.sin((this.d / BALANCE.track.zScale) * 0.21) - this.targetX;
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
    this.stack.base.set(this.x, this.baseY, -this.d);
    this.plate.position.copy(this.stack.base);
    this.plate.rotation.z = -this.vx * 0.012;
    this.updatePlateOut();
    const landed = this.stack.update(dt, this.vx);
    if (landed.length) this.valueDirty = true;
    // overhead props lift over the drawn tower (visual); hazard hits below use the real stack
    this.world.update(dt, this.d, this.baseY + this.stack.visualHeight + PLATE_TOP, this.x);
    this.particles.update(dt);
    // the pickup zone only animates / draws while it can be seen (the whole finish and results)
    const near = this.state === 'finishing' || this.state === 'results' || this.counterD - this.d < FEEL.finish.showDistance;
    this.finishZone.group.visible = near;
    if (!this.simulating) this.finale.update(dt, near);
    this.updateCamera(dt);
    this.valueTimer -= dt;
    if (this.valueDirty && this.valueTimer <= 0) this.refreshValue();
    this.ui.setProgress(this.d / this.world.finishD);
  }

  private drawTown(raw: number): void {
    const t = this.town!;
    const dt = Math.min(raw, 1 / 20);
    t.update(dt);
    if (this.state !== 'town') return; // the Play stop left the town this frame
    this.townUI.update(dt);
    t.render();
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
        if (p.d > this.d + 22 * BALANCE.track.zScale) break;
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
          // barrier arm down over its side: the top layers flip off toward the free side
          if (Math.abs(this.d - h.d) < KH.spatula.depth && this.world.cycle(h) === 2 && this.world.inSpatulaBand(h, this.x)) {
            h.hitTimer = 0.3; // World: the arm rests on the burger top (impact frame) + blade squash
            this.hitTake(h, KH.spatula.layers, 'pull', 'FLIPPED!', -h.side);
            if (!this.simulating) this.audio.play('hit');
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
    if (this.simulating || this.seenTips.has(key) || d - this.d > 22 * BALANCE.track.zScale || d < this.d) return;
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
    // anticipation pop: a quick kind-tinted glow ring where the item leaves the belt
    if (!this.simulating) this.particles.ring(from.x, 0.5, from.z, KIND_COLOR[p.kind], FEEL.juice.pickupRing, FEEL.juice.pickupRingSpeed, 0.06);
    const s = this.toScreen(from.x, 1.2, from.z);
    const v = INGREDIENTS[p.kind].value;
    const val = Array.isArray(v) ? v[p.cook] : v;
    this.ui.float(s.x, s.y, bonus ? `+$${val} x2!` : `+$${val}`, bonus ? '#ffe066' : '#ffffff', bonus ? 22 : 18, 0.7);
    if (this.combo >= 5 && this.combo % 5 === 0) {
      const t = this.toScreen(this.x, this.stack.visualHeight + 1.5, -this.d);
      this.ui.float(t.x, t.y - 30, `COMBO x${this.combo}!`, '#ffd23f', 26 + Math.min(14, this.combo), 1.0, true);
      if (!this.simulating) {
        const top = this.stack.topWorld(tmpV);
        this.particles.ring(top.x, top.y + 0.2, top.z, '#ffd23f', FEEL.juice.comboRing, 4.2, 0.09);
      }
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
    // per-kind splat: wet layers drip and glint, cooked patties spit a little grease
    if (!this.simulating) {
      if (WET_KINDS.has(l.kind)) {
        this.particles.drips(p.x, p.y + l.h, p.z, KIND_COLOR[l.kind], FEEL.juice.wetDrips, 0.7, 0.045);
        this.particles.sparkle(p.x, p.y + l.h + 0.05, p.z, '#ffffff', 2, 1.4);
      } else if (l.cook === 1 && isPattyKind(l.kind)) {
        this.particles.grease(p.x, p.y + l.h, p.z, '#ffc25a', FEEL.juice.pattySpits, 2.2, 0.6);
      }
    }
    if (isTopBun(l.kind) && this.state === 'finishing') {
      // the "ding": ring + fountain of sparkles, warm screen glow, a tiny freeze and a downward kick
      this.particles.ring(p.x, p.y + 0.4, p.z, '#fff3a0', 22, 5.5, 0.1);
      this.particles.sparkle(p.x, p.y + 0.6, p.z, '#fff3a0', 26, 5);
      this.particles.dust(p.x, p.y + 0.2, p.z, '#fff4e0', 10, 0.8, 0.16);
      this.ui.flash('#fff2b0', 0.4);
      if (TALL) this.particles.confettiBurst(p.x, p.y + l.h + 0.3, p.z, Math.round(FEEL.tall.finish.confetti * (1 + this.finishZ)), 6 + 2 * this.finishZ);
      this.hitStop = Math.max(this.hitStop, FEEL.hit.stopFinish);
      this.kick(0, -1.4);
      this.audio.play('recipe');
    }
  }

  /** Juice: ember fountain off the grill bed + a steam burst rolling up the tower base (visual only). */
  private grillJuice(hot: boolean): void {
    if (this.simulating) return;
    const P = this.particles, c = col(hot ? '#ff6a1a' : '#ffb347');
    for (let i = 0; i < FEEL.juice.grillSparks; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 0.5;
      P.glow.emitRaw(this.x + Math.cos(a) * r, 0.35, -this.d + Math.sin(a) * r, Math.cos(a) * 0.8, 3.5 + Math.random() * 3, Math.sin(a) * 0.8,
        0.03 + Math.random() * 0.03, c, 0.45 + Math.random() * 0.3, 9, 1.2);
    }
    P.steam(this.x, 0.5, -this.d, FEEL.juice.grillSteam, 0.24, 0.9);
  }

  /** Juice: a flat splat ring of sauce drops at the top of the tower (ketchup). */
  private sauceSplat(top: THREE.Vector3, color: string): void {
    if (this.simulating) return;
    this.particles.crumbs(top.x, top.y + 0.05, top.z, color, FEEL.juice.sauceSplat, 2.8, 0.06);
    this.particles.sparkle(top.x, top.y + 0.1, top.z, '#ffffff', 2, 1.2);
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
        this.grillJuice(s.type === 'hotgrill');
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
        if (!this.simulating) {
          // cheese shine: a gold glint ring around the top + a few bright glints down the tower
          this.particles.ring(top.x, top.y + 0.1, top.z, '#ffe27a', FEEL.juice.cheeseShine, 2.4, 0.07);
          this.particles.sparkle(top.x, top.y * 0.6, top.z, '#fff6c0', 4, 1.6);
        }
        this.stackFloat(`MELTED x${n}!`, '#ffd23f');
        break;
      }
      case 'sauce': {
        const n = this.stack.addSauce();
        this.audio.play('sauce');
        s.active = 0.7;
        const stream = s.props.stream;
        if (stream) {
          // TALL: the nozzle height comes from the stream handle (open-top models put the bottle on a side arm)
          const nozzleY = TALL ? partWorld(stream, tmpV3).y : 3.2 + (s.props.lift?.position.y ?? 0);
          stream.scale.y = Math.max(0.2, nozzleY - top.y);
        }
        for (let i = 0; i < 16; i++) this.particles.solid.emit({ x: top.x + (Math.random() - 0.5) * 0.8, y: top.y + 0.1, z: top.z + (Math.random() - 0.5) * 0.8, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, size: 0.07, color: '#d9261a', life: 0.6, gravity: 14 });
        this.sauceSplat(top, '#d9261a');
        this.stackFloat(`SAUCE +${Math.round(BALANCE.stations.sauceMultiplier * 100)}%${n ? '' : ''}`, '#ff6a5a');
        break;
      }
      default:
        this.triggerKitchenStation(s);
        break;
    }
    this.valueDirty = true;
  }

  /** v0.2 stations (dispensers, double grill, toaster, slicer, recipe printer). */
  private triggerKitchenStation(s: Station): void {
    const top = this.stack.topWorld(tmpV);
    const lift = s.props.lift?.position.y ?? 0;
    s.active = 0.7;
    // TALL: items come out of the chute mouth (`spout`; the mega dispenser alternates `spout` / `spout2`), else the
    // hopper handle (open-top models hang it on a side boom); classic: under the arch
    const P = TALL ? s.kit?.parts : undefined;
    const hop = P ? (P.spout ?? P.hopper) : undefined;
    const hop2 = P && P.spout && P.spout2 ? P.spout2 : undefined;
    if (hop) partWorld(hop, tmpV3);
    if (hop2) partWorld(hop2, tmpSpout2);
    const dropFrom = (i: number, n: number) => {
      if (!hop) return tmpV2.set(s.x + (n > 1 ? ((i % 4) / 3 - 0.5) * Math.min(s.w - 0.6, 2.4) : 0), 3.0 + lift, -(s.d + s.len / 2));
      const o = hop2 && i % 2 ? tmpSpout2 : tmpV3;
      return tmpV2.set(o.x, o.y, o.z + (n > 1 ? ((((hop2 ? i >> 1 : i) % 3) / 2) - 0.5) * 0.5 : 0));
    };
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
        this.grillJuice(false);
        this.stackFloat(r.cooked ? `COOKED x${r.cooked}${bonus ? ` +${bonus}!` : '!'}` : 'GRILL x2', '#ffcf6a', 30);
        break;
      }
      case 'toaster': {
        const n = this.stack.toast();
        this.audio.play('toaster');
        for (let i = 0; i < 6; i++) this.particles.puff(this.x + (Math.random() - 0.5), 0.6 + Math.random() * 2, -this.d, '#f4e2c8', 1, 0.25);
        this.particles.sparkle(top.x, top.y, top.z, '#ffcf7a', 14, 3);
        if (!this.simulating) this.particles.grease(this.x, 0.6, -this.d, '#ff9a3a', FEEL.juice.toastEmbers, 2.4, 0.9);
        this.stackFloat(n ? `TOASTED +${Math.round(KS.toasterValue * 100)}%!` : 'ALREADY TOASTED', '#ffcf7a', 28);
        break;
      }
      case 'slicer': {
        const n = this.stack.slice();
        this.audio.play('mechanism');
        this.particles.sparkle(top.x, top.y, top.z, '#9cff6a', 16, 3);
        if (n && !this.simulating) this.particles.burst(top.x, top.y * 0.6, top.z, '#8fe35a', FEEL.juice.slicerChips, 2.6, 0.06);
        this.stackFloat(n ? `SLICED +${n}!` : 'NO VEGGIES', n ? '#9cff6a' : '#ffffff', 28);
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

  /** A spatula slammed onto the empty belt (World): a thud and a small kick only when it is close ahead. */
  private onSpatulaSlam(h: Hazard): void {
    if (this.simulating || this.state !== 'running') return;
    const ahead = h.d - this.d;
    if (ahead < -2 || ahead > 16 * BALANCE.track.zScale) return;
    this.audio.play('hit');
    if (ahead < 9 * BALANCE.track.zScale) { this.kick(0, -0.45); this.shake = Math.max(this.shake, 0.06); }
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
    this.ui.showHint(false);
    this.finishT = 0;
    this.finishFlags = { bun: false, landed: false, hop: false, serve: false, results: false, skipped: false };
    const F = FEEL.finish;
    // glide: starts at run speed, decelerates to a stop just before the belt end (Hermite, no overshoot: v·T <= 3·dist)
    const dist = Math.max(0.5, this.counterD - F.plateStop - this.d);
    const T = Math.min(F.glideMax, Math.max(F.glideMin, (2 * dist) / Math.max(1, this.speed)));
    this.finishFrom = { d: this.d, x: this.x, v: Math.min(this.speed, (3 * dist) / T), T, landT: -1, hopT: -1 };
    this.ui.setHudVisible(false);
    // TALL: the bigger the drawn tower at the line, the bigger the spectacle (z = 0: classic finish + readout)
    const TF = FEEL.tall.finish;
    this.finishZ = TALL ? smoothstep((this.stack.visualHeight - TF.zFrom) / (TF.zTo - TF.zFrom)) : 0;
    // customers served (visual only): newcomers start walking to the counter now
    const rec = this.stack.recipes();
    let recipes = 0;
    for (const id in rec.counts) recipes += rec.counts[id];
    if (!this.simulating) this.finale.begin(customersFor(this.stack.layers.length - 1, recipes, this.stack.multiplier()));
  }

  private updateFinish(dt: number): void {
    this.finishT += dt;
    const t = this.finishT;
    const F = FEEL.finish;
    const ff = this.finishFrom;
    const fl = this.finishFlags;
    this.world.finishClear = Math.min(60, t * F.archRise); // the arch shoots up out of frame before the orbit swings
    this.vx = 0;
    this.stack.frozen = true;
    if (!fl.hop) {
      const u = Math.min(1, t / ff.T), u2 = u * u, u3 = u2 * u;
      this.d = (2 * u3 - 3 * u2 + 1) * ff.d + (u3 - 2 * u2 + u) * ff.T * ff.v + (3 * u2 - 2 * u3) * (this.counterD - F.plateStop);
      this.x = ff.x * (1 - smoothstep(u));
    }
    // the top bun drops (the existing satisfying drop: ring, sparkles, flash, hit-stop in onLand)
    // TALL: a big tower gets extra time (crane tilt-up before the bun, the scale shot after it); 0 in classic
    const ex = FEEL.tall.finish.extra * this.finishZ;
    if (!fl.bun && t > F.bunAt + ex && this.stack.flyerCount === 0) this.dropTopBun();
    // closed: the payout is computed now, exactly once (shown and distributed by the customers' coins)
    if (fl.bun && !fl.landed && this.stack.flyerCount === 0) {
      fl.landed = true;
      ff.landT = t;
      this.computeResult();
      if (this.simulating) { this.showResults(); return; }
      this.finale.setTotal(this.result!.total);
      if (TALL) this.tallLanding();
    }
    // hop from the belt end onto the counter's handoff tray
    if (fl.landed && !fl.hop && t >= ff.T + ex) { fl.hop = true; ff.hopT = t; }
    if (fl.hop) {
      const q = Math.min(1, (t - ff.hopT) / F.hopTime);
      this.placeOnCounter(smoothstep(q), Math.sin(Math.PI * q) * F.hopArc);
      if (q >= 1 && !fl.serve) {
        fl.serve = true;
        const b = this.stack.base;
        this.particles.dust(b.x, b.y + 0.1, b.z, '#fff4e0', 10, 1.2, 0.16);
        this.kick(0, -0.8);
        this.audio.play('land');
        this.finale.startServe();
      }
    }
    if (fl.serve && !fl.results && (this.finale.finished || t > F.maxTime)) {
      fl.results = true;
      this.showResults();
    }
  }

  private dropTopBun(): void {
    this.finishFlags.bun = true;
    if (!this.simulating) this.audio.playOr('finish_bun', 'whoosh');
    const top = this.stack.topWorld(tmpV);
    this.stack.fly(this.stack.bunTop, 0, tmpV2.set(top.x, top.y + 4 + (TALL ? FEEL.tall.finish.bunHigher * this.finishZ : 0), top.z), 0, true);
  }

  /** TALL: the top bun has landed: the size readout, and on a big tower the queue looks up and cheers. */
  private tallLanding(): void {
    const TF = FEEL.tall.finish;
    const n = this.stack.layers.length;
    const ratio = (PLATE_TOP + this.stack.visualHeight) / TF.chefHeight;
    const tier = n < 30 ? 'Nice!' : n < 80 ? 'Big!' : n < 150 ? 'HUGE!' : 'MEGA TOWER!';
    this.ui.showReadout(n, ratio >= 2 ? Math.floor(ratio) : 0, tier, TF.readoutTime);
    if (this.finishZ > 0.05) this.finale.admire(this.finishZ);
  }

  /** Finish: once the last portion has left, the empty plate swells, pops away with a puff (the pad ends clean). */
  private updatePlateOut(): void {
    const k = this.state === 'finishing' || this.state === 'results' ? this.finale.plateOut : -1;
    if (k < 0) { this.plate.scale.setScalar(1); this.plateGone = false; return; }
    const F = FEEL.finish;
    const u = (k - F.plateDelay) / F.plateTime;
    this.plate.scale.setScalar(u <= 0 ? 1 : u < 0.35 ? 1 + 0.5 * u : Math.max(0, 1.175 * (1 - (u - 0.35) / 0.65)));
    if (u >= 0.35 && !this.plateGone) {
      this.plateGone = true;
      const b = this.stack.base;
      this.particles.puff(b.x, b.y + 0.15, b.z, '#ffffff', 4, 0.2);
      this.particles.sparkle(b.x, b.y + 0.2, b.z, '#fff3a0', 10, 2.6);
    }
  }
  private plateGone = false;

  /** Burger position between the belt end (e = 0) and the handoff tray (e = 1), lifted by `lift`. */
  private placeOnCounter(e: number, lift: number): void {
    const o = this.finale.origin, h = this.finishZone.anchors.handoff;
    const d0 = this.counterD - FEEL.finish.plateStop;
    this.d = d0 + (-(o.z + h.z) - d0) * e;
    this.x = (o.x + h.x) * e;
    this.baseY = (o.y + h.y) * e + lift;
  }

  /** Tap / click / Space / Enter during the finish: straight to the results with the same burger and payout. */
  private skipFinish(): void {
    const fl = this.finishFlags;
    if (this.state !== 'finishing' || fl.skipped || this.finishT < FEEL.finish.skipGuard) return;
    fl.skipped = true;
    // land everything in flight and the top bun now: same layers, same payout as the full sequence
    this.stack.landAllNow();
    if (!fl.bun) { this.dropTopBun(); this.stack.landAllNow(); }
    if (!fl.landed) {
      fl.landed = true;
      this.finishFrom.landT = this.finishT;
      this.computeResult();
      this.finale.setTotal(this.result!.total);
    }
    fl.hop = true;
    this.placeOnCounter(1, 0);
    if (!fl.serve) { fl.serve = true; this.finale.startServe(); }
    this.finale.skip();
    this.ui.settleCoins(); // the held payout (saved once in computeResult) counts up now
    fl.results = true;
    this.hitStop = 0;
    this.showResults();
  }

  /** A customer pays: its share of the (already saved) payout flies from its hand into the money counter. */
  private onCustomerPay(share: number, at: THREE.Vector3): void {
    if (this.simulating || share <= 0) return;
    const sc = this.toScreen(at.x, at.y, at.z);
    this.ui.flyCoins(sc.x, sc.y, FEEL.finish.coinsPerCustomer, share, () => this.audio.play('coin'), () => undefined);
    this.audio.playOr('coin_burst', null);
  }

  private computeResult(): void {
    if (this.result) return; // exactly once per run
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
    // the HUD holds the new money back: it arrives coin by coin from the paying customers (or at once on a skip)
    this.ui.holdMoney(total);
    this.ui.setMoney(this.save.data.money);
  }

  private showResults(): void {
    this.state = 'results';
    if (this.simulating) return;
    this.ui.hideReadout();
    idle(() => this.prepareNext());
    idle(() => this.prepareTown());
    const r = this.result!;
    this.passive.flush();
    this.audio.play('complete');
    this.platform.happyTime();
    this.resultsGuardUntil = performance.now() + FEEL.inputGuardMs;
    this.ui.setMenuVisible(false);
    this.ui.setMoney(this.save.data.money);
    this.ui.showResults({
      data: { rows: r.rows, total: r.total },
      money: () => this.save.data.money,
      upgrades: () => this.economy.infos(),
      goal: () => this.empire.nextGoal(),
      onBuy: (id: UpgradeIdV2) => this.buy(id),
      onNext: () => { if (performance.now() >= this.resultsGuardUntil) this.nextLevel(); },
      onTown: () => this.openTown('saved'),
      onBuild: (id) => this.openTown(id),
      onLevels: () => this.showLevels(),
      // the customers' coins already carried the payout into the counter
      onTotalShown: () => { this.audio.play('cash'); this.showPendingUnlocks(); },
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
    const z = -this.d;
    if (this.state === 'finishing' || this.state === 'results') {
      // phase 1: the low 3/4 orbit on the drawn tower (plate to top bun; the bun counts before it lands)
      const t = this.finishT;
      const E = FEEL.hero;
      const bunH = !this.finishFlags.bun || this.stack.flyerCount > 0 ? INGREDIENTS[this.stack.bunTop].height : 0;
      const fh = PLATE_TOP + this.stack.drawnHeight + bunH;
      const fill = portrait ? E.fillPortrait : E.fillLandscape;
      const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
      const tanH = tanV * this.camera.aspect;
      const D = Math.max(E.minDistance, (fh * 0.5) / (tanV * fill), (E.towerWidth * 0.5) / (tanH * E.maxWidthFill));
      const pitch = THREE.MathUtils.degToRad(E.pitchLow + (E.pitchTall - E.pitchLow) * Math.min(1, Math.max(0, (fh - 2.4) / (E.pitchRefHeight - 2.4))));
      const a = Math.min(1, Math.max(0, (t - E.orbitDelay) / E.orbitTime));
      const ang = E.swing * smoothstep(a) + E.drift * Math.max(0, t - E.orbitDelay);
      const lookY = this.baseY + fh * E.lookFrac, hr = D * Math.cos(pitch);
      outPos.set(this.x + Math.sin(ang) * hr, lookY + D * Math.sin(pitch), z + Math.cos(ang) * hr);
      outLook.set(this.x, lookY, z);
      const zf = this.finishZ, TF = FEEL.tall.finish;
      // TALL, big tower: crane tilt-up from the plate to the drawn top before the bun drops
      if (zf > 0 && ACTIVE_RUN_CAM) {
        // camera presets: the whole burger (plate to the landing top bun) instead of the crane tilt-up
        this.wholeShot(t, bunH, tanV, tanH, portrait, tmpV3, tmpV4);
        outPos.lerp(tmpV3, zf);
        outLook.lerp(tmpV4, zf);
      } else if (zf > 0) {
        const c = smoothstep((t - TF.craneFrom) / (TF.craneTo - TF.craneFrom));
        const y0 = this.baseY + PLATE_TOP, top = this.baseY + fh;
        const cd = portrait ? TF.craneDistPortrait : TF.craneDist;
        const a2 = TF.craneYaw + TF.craneDrift * Math.max(0, t - TF.craneFrom);
        tmpV3.set(this.x + Math.sin(a2) * cd, y0 + TF.craneEyeY + (top - 1.0 - y0 - TF.craneEyeY) * c, z + Math.cos(a2) * cd);
        tmpV4.set(this.x, y0 + 0.6 + (top + 0.4 - y0 - 0.6) * c, z);
        outPos.lerp(tmpV3, zf);
        outLook.lerp(tmpV4, zf);
      }
      // phase 2 (once the bun has landed): the pickup shot, the burger on the counter + the served customers
      const lt = this.finishFrom.landT;
      if (zf > 0 && this.finishFlags.landed && lt >= 0) {
        // TALL: pull back to the scale shot (the whole tower next to the worker) first
        const wb = smoothstep((t - lt) / TF.scaleTime) * zf;
        this.scaleShot(bunH, tanV, tanH, portrait, tmpV3, tmpV4);
        outPos.lerp(tmpV3, wb);
        outLook.lerp(tmpV4, wb);
      }
      if (this.finishFlags.landed && lt >= 0) {
        const w = smoothstep((t - lt - TF.extra * zf) / FEEL.finish.cam.blendTime);
        this.pickupShot(t - lt, bunH, tanV, tanH, portrait, tmpV3, tmpV4);
        outPos.lerp(tmpV3, w);
        outLook.lerp(tmpV4, w);
      }
      return;
    }
    const lx = this.x * C.lateralFollow;
    // TALL: rule A = this classic formula up to the classic plateau, then blended into rule B (tallRunCam)
    const Hc = TALL ? Math.min(H, FEEL.tall.cam.from) : H;
    const dist = (C.baseDistance + Hc * C.distancePerUnit) * (portrait ? 1.12 : 1);
    // tall drawn towers: the eye rises and looks further ahead (blended in past the knee; k <= 15 is the v0.1 framing)
    const T = FEEL.tower;
    const blend = Math.min(1, Math.max(0, (this.stack.layers.length - 1 - T.knee) / T.camBlendLayers));
    const ex = blend * Math.max(0, Hc - T.camRiseFrom);
    outPos.set(lx, C.baseHeight + Hc * C.heightPerUnit + ex * T.camRise, z + dist);
    outLook.set(lx * 0.7, Hc * C.lookHeightFactor, z - C.lookAhead - Hc * C.lookAheadPerUnit - ex * T.camLookFar);
    if (ACTIVE_RUN_CAM) {
      // camera presets (src/config/camera.ts): the classic formula up to `from`, then the preset rule
      const A = portrait ? ACTIVE_RUN_CAM.portrait : ACTIVE_RUN_CAM.desktop;
      const w = smoothstep((H - A.from) / A.blend);
      if (w > 0) {
        this.presetRunCam(A, H, z, tmpV3, tmpV4);
        outPos.lerp(tmpV3, w);
        outLook.lerp(tmpV4, w);
      }
    } else if (TALL && H > FEEL.tall.cam.from) {
      const w = smoothstep((H - FEEL.tall.cam.from) / FEEL.tall.cam.blend);
      this.tallRunCam(H, portrait, z, tmpV3, tmpV4);
      outPos.lerp(tmpV3, w);
      outLook.lerp(tmpV4, w);
    }
  }

  /**
   * TALL run camera, rule B (drawn pending height H above the classic plateau; GAME_DESIGN [P] tall spec §2):
   * almost no pull-back (D), the eye height solves the occlusion exactly (the sightline over the top meets the belt
   * a(H) ahead of the plate), the pitch puts the plate (desktop) / the top (portrait) at a fixed screen fraction, and
   * a fixed lateral offset to +x (3/4 view) moves the tower's occlusion diagonally off the player's own lane.
   */
  private tallRunCam(H: number, portrait: boolean, z: number, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const K = FEEL.tall.cam;
    const h = H - K.from, top = H + 0.08;
    const D = (K.dist + K.distPerUnit * h) * (portrait ? 1.12 : 1);
    const a = portrait ? Math.min(K.shadowPMax, K.shadowP + K.shadowPPerUnit * h) : Math.min(K.shadowLMax, K.shadowL + K.shadowLPerUnit * h);
    const Y = top * (1 + D / a);
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) * 0.5);
    let pitch: number;
    if (portrait) {
      const f = K.topFracLo + (K.topFracHi - K.topFracLo) * Math.min(1, Math.max(0, (H - 8) / 4.5));
      pitch = Math.atan(top / a) - Math.atan((f - 0.5) * 2 * tanV);
    } else pitch = Math.atan(Y / D) - Math.atan((K.plateFrac - 0.5) * 2 * tanV);
    const px = this.x, ex = this.camFollow * px + this.camSide;
    const R = D + K.lookAhead;
    const aim = portrait ? K.aimPortrait : K.aimLandscape;
    outPos.set(ex, Y, z + D);
    outLook.set(ex + (aim * (px - ex) * R) / D, Y - R * Math.tan(pitch), z - K.lookAhead);
  }

  /**
   * Camera preset run rule (src/config/camera.ts header), centred: saturating curves of the drawn height (plus the
   * level-speed term) for pitch, distance, look-ahead and look height; the look point lies straight down the belt and
   * the eye and look point follow the plate x with the same factor (no yaw, no rotation from steering).
   */
  private presetRunCam(A: RunCamAspect, H: number, z: number, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const P = ACTIVE_RUN_CAM!;
    const x = Math.min(1, Math.max(0, (H - A.from) / (TOP_H - A.from)));
    const e = 1 - Math.pow(1 - x, A.ease);
    const sp = Math.min(1, Math.max(0, (this.camSpeed - P.speedLo) / (P.speedHi - P.speedLo)));
    const pitch = THREE.MathUtils.degToRad(A.pitch[0] + (A.pitch[1] - A.pitch[0]) * e + P.speedPitch * sp);
    const dist = Math.min(A.maxDist, A.dist[0] + (A.dist[1] - A.dist[0]) * e + P.speedDist * sp);
    const ahead = A.ahead[0] + (A.ahead[1] - A.ahead[0]) * e + P.speedAhead * sp;
    const ly = A.lookY[0] + (A.lookY[1] - A.lookY[0]) * e;
    const f = A.follow * this.x;
    outPos.set(f, ly + (dist + ahead) * Math.tan(pitch), z + dist);
    outLook.set(f, ly, z - ahead);
  }

  /**
   * Camera presets, finish phase 1 on a big tower: the whole burger (plate to the landing top bun) in frame, an exact
   * frustum fit (fitFrame) from a low 3/4 view with a slow drift (FINISH_WHOLE).
   */
  private wholeShot(t: number, bunH: number, tanV: number, tanH: number, portrait: boolean, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const W = portrait ? FINISH_WHOLE.portrait : FINISH_WHOLE.desktop, m = FINISH_WHOLE.margin;
    const b = this.stack.base, pts = this.framePts, r = 1.25;
    const top = b.y + PLATE_TOP + this.stack.drawnHeight + bunH + m;
    pts[0].set(b.x - r, b.y, b.z); pts[1].set(b.x + r, b.y, b.z); pts[2].set(b.x, b.y, b.z - r); pts[3].set(b.x, b.y, b.z + r);
    pts[4].set(b.x - r, top, b.z); pts[5].set(b.x + r, top, b.z); pts[6].set(b.x, top, b.z - r); pts[7].set(b.x, top, b.z + r);
    this.tmpV6.copy(b);
    this.fitFrame(8, W.yaw + FINISH_WHOLE.drift * t, W.pitch, tanH * W.fillW, tanV * W.fillH, W.lowBias, this.tmpV6, W.nearDist, 0, outPos, outLook);
  }

  /** TALL lateral offset progress (0 below sideFrom, 1 at sideFrom + sideSpan) for drawn height H. */
  private tallSideK(H: number): number {
    const K = FEEL.tall.cam;
    return smoothstep((H - K.sideFrom) / K.sideSpan);
  }

  /** TALL scale shot (after the bun lands on a big tower): the whole drawn tower next to the worker, low and wide. */
  private scaleShot(bunH: number, tanV: number, tanH: number, portrait: boolean, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const C = FEEL.finish.cam, TF = FEEL.tall.finish;
    const P = portrait ? C.portrait : C.landscape;
    const o = this.finale.origin, A = this.finishZone.anchors, b = this.stack.base;
    const pts = this.framePts;
    const top = b.y + PLATE_TOP + this.stack.drawnHeight + bunH + 0.3;
    pts[0].set(b.x - 1.2, b.y, b.z); pts[1].set(b.x - 1.2, top, b.z); pts[2].set(b.x + 1.2, b.y, b.z); pts[3].set(b.x + 1.2, top, b.z);
    pts[4].set(o.x + A.worker.x, o.y, o.z + A.worker.z); pts[5].set(o.x + A.worker.x, o.y + C.headY, o.z + A.worker.z);
    this.tmpV6.copy(b);
    this.fitFrame(6, P.yaw, TF.scalePitch, tanH * TF.scaleFillW, tanV * TF.scaleFillH, 0.5, this.tmpV6, P.nearDistance, 0, outPos, outLook);
  }

  /** Pickup shot: 3/4 from the staff side, fitted (by FOV) to the burger on the counter and the served customers. */
  /**
   * Pickup "money shot" (phase 2): a low 3/4 view from the staff/left side (the queue curves away to the right, so
   * it recedes into depth and the right-wing signs stay out of the sightline). The camera distance is an exact
   * projective fit over the framed points: the burger column on the hand-off pad, the worker and the front
   * `frontSlots` customers (feet + head), each kept inside `fill*` of the frame. During the serve it pushes in a
   * little and drifts toward the queue.
   */
  private pickupShot(t: number, bunH: number, tanV: number, tanH: number, portrait: boolean, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const C = FEEL.finish.cam;
    const P = portrait ? C.portrait : C.landscape;
    const o = this.finale.origin, A = this.finishZone.anchors;
    const pts = this.framePts;
    let n = 0;
    const add = (x: number, y: number, z: number) => { pts[n++].set(o.x + x, o.y + y, o.z + z); };
    // burger column (it shrinks during the split: the frame relaxes onto the people)
    const burgerTop = this.baseY - o.y + PLATE_TOP + this.stack.drawnHeight + bunH;
    const h = A.handoff;
    const bt = Math.max(h.y + 1.2, burgerTop + 0.3);
    add(h.x - 1.2, h.y, h.z); add(h.x - 1.2, bt, h.z); add(h.x + 1.2, h.y, h.z); add(h.x + 1.2, bt, h.z);
    if (P.worker) { add(A.worker.x, 0, A.worker.z); add(A.worker.x, C.headY, A.worker.z); }
    const front = Math.min(Math.max(1, this.finale.served || FEEL.finish.preQueue), P.frontSlots);
    for (let i = 0; i < front; i++) { const q = A.queue[i]; add(q.x, 0, q.z); add(q.x, C.headY, q.z); }
    const push = smoothstep((t - C.pushFrom) / C.pushTime);
    const yaw = P.yaw + C.drift * t;
    // the serve push-in widens the fill instead of moving the camera, so every framed point stays in view
    const grow = 1 + C.push * push;
    // never closer than `nearDistance` to the handoff plate (the nearest framed thing)
    this.tmpV6.set(o.x + h.x, o.y + h.y, o.z + h.z);
    this.fitFrame(n, yaw, P.pitch, tanH * Math.min(0.98, P.fillW * grow), tanV * Math.min(0.98, P.fillH * grow), P.lowBias, this.tmpV6, P.nearDistance, P.lookLift, outPos, outLook);
  }

  /**
   * Exact frustum fit for a fixed orientation (yaw, pitch in degrees) over framePts[0..n): kx / ky = tan of the
   * allowed half extents. In the (r, u, f) basis a point p is inside when |p.r - c.r| <= kx (p.f - c.f) and
   * |p.u - c.u| <= ky (p.f - c.f). The tightest camera per axis pair solves c.r - kx c.f = max(p.r - kx p.f) and
   * -c.r - kx c.f = max(-p.r - kx p.f); the farther of the two depths wins. Never closer than `nearDist` to `near`.
   */
  private fitFrame(n: number, yaw: number, pitchDeg: number, kx: number, ky: number, lowBias: number, near: THREE.Vector3, nearDist: number, lookLift: number, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const C = FEEL.finish.cam;
    const pts = this.framePts;
    const pitch = THREE.MathUtils.degToRad(pitchDeg);
    const f = this.camF.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); // forward
    const r = this.camR.set(Math.cos(yaw), 0, -Math.sin(yaw)); // right
    const u = this.tmpV5.crossVectors(r, f); // up
    let ax = -Infinity, bx = -Infinity, ay = -Infinity, by = -Infinity, fMean = 0;
    for (let i = 0; i < n; i++) {
      const px = pts[i].dot(r), py = pts[i].dot(u), pz = pts[i].dot(f);
      ax = Math.max(ax, px - kx * pz); bx = Math.max(bx, -px - kx * pz);
      ay = Math.max(ay, py - ky * pz); by = Math.max(by, -py - ky * pz);
      fMean += pz / n;
    }
    const czx = -(ax + bx) / (2 * kx), czy = -(ay + by) / (2 * ky);
    const cz = Math.min(czx, czy, fMean - C.minDistance, near.dot(f) - nearDist);
    // vertical slack (a width-limited fit) goes above the content (`lowBias` 0.5 = centred, 1 = content at the frame bottom)
    const lo = ay + ky * cz, hi = -by - ky * cz;
    const cx = (ax - bx) / 2, cy = lo + (hi - lo) * lowBias;
    outPos.set(0, 0, 0).addScaledVector(r, cx).addScaledVector(u, cy).addScaledVector(f, cz);
    outLook.copy(outPos).addScaledVector(f, fMean - cz);
    outLook.y += lookLift;
  }
  private framePts = Array.from({ length: 24 }, () => new THREE.Vector3());
  private tmpV5 = new THREE.Vector3();
  private tmpV6 = new THREE.Vector3();
  private camF = new THREE.Vector3();
  private camR = new THREE.Vector3();

  private snapCamera(): void {
    this.zoomH = Math.min(FEEL.tower.camMaxHeight, this.stack.pendingHeight);
    if (ACTIVE_RUN_CAM) this.camSpeed = this.speed;
    else if (TALL) {
      const k = this.tallSideK(this.zoomH), K = FEEL.tall.cam, pt = this.camera.aspect < 1;
      this.camSide = (pt ? K.sidePortrait : K.side) * k;
      this.camFollow = K.followLo + ((pt ? K.followHiPortrait : K.followHi) - K.followLo) * k;
    }
    this.camTargets(this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateCamera(dt: number): void {
    const C = BALANCE.camera;
    const targetH = Math.min(FEEL.tower.camMaxHeight, this.stack.pendingHeight);
    // TALL: a falling tall tower (knife 13 -> 3 u) lowers the camera more slowly than it rises (no whip)
    const zr = ACTIVE_RUN_CAM ? (targetH < this.zoomH ? ACTIVE_RUN_CAM.zoomFall : ACTIVE_RUN_CAM.zoomRise)
      : TALL && targetH < this.zoomH && this.zoomH > FEEL.tall.cam.from ? FEEL.tall.cam.zoomFall : C.zoomSmoothing;
    this.zoomH += (targetH - this.zoomH) * (1 - Math.exp(-zr * dt));
    if (ACTIVE_RUN_CAM) {
      this.camSpeed += (this.speed - this.camSpeed) * (1 - Math.exp(-ACTIVE_RUN_CAM.speedRate * dt));
    } else if (TALL) {
      const K = FEEL.tall.cam, k = this.tallSideK(this.zoomH), ks = 1 - Math.exp(-K.sideRate * dt), pt = this.camera.aspect < 1;
      this.camSide += ((pt ? K.sidePortrait : K.side) * k - this.camSide) * ks;
      this.camFollow += (K.followLo + ((pt ? K.followHiPortrait : K.followHi) - K.followLo) * k - this.camFollow) * ks;
    }
    this.camTargets(tmpV, tmpV2);
    const finishing = this.state === 'finishing' || this.state === 'results';
    const k = 1 - Math.exp(-(finishing ? 3 : C.followSmoothing) * dt);
    const kl = k;
    if (finishing) {
      this.camPos.lerp(tmpV, k);
    } else {
      // z follows exactly (no lag jitter), x/y smoothed
      this.camPos.x += (tmpV.x - this.camPos.x) * k;
      this.camPos.y += (tmpV.y - this.camPos.y) * k;
      this.camPos.z = tmpV.z;
    }
    // camera presets: the look point is smoothed like the eye, so steering never rotates the view
    this.camLook.lerp(tmpV2, finishing || ACTIVE_RUN_CAM ? kl : 1 - Math.exp(-10 * dt));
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
    // TALL: sized as at the classic plateau (texel density at the plate = classic); the tall tower still fits
    const H = TALL ? Math.min(this.stack.visualHeight, FEEL.tall.shadowMaxH) : this.stack.visualHeight;
    const ext = 10 + H * 0.6;
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - ext) > 0.5) {
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
      sc.updateProjectionMatrix();
    }
    // Constant sun: it used to sit at y 22 + H (and far = 80 + 2H), so every landing / loss turned the light, shifted
    // the shading of the whole scene and moved the shadow depth range / bias (the "lighting flicker" when ingredients
    // appear). Now the direction, distance and depth range are fixed (backed off once for the tallest drawn tower),
    // and the frustum centre snaps to whole shadow texels in light space so shadow edges don't crawl while the burger moves.
    const texel = (2 * sc.right) / this.sun.shadow.mapSize.x;
    const tx = this.x, tz = -this.d - 6;
    const a = Math.round((tx * SUN_X.x + tz * SUN_X.z) / texel) * texel;
    const b = Math.round((tx * SUN_Y.x + tz * SUN_Y.z) / texel) * texel;
    const c = tx * SUN_DIR.x + tz * SUN_DIR.z;
    const t = this.sun.target.position.set(0, 0, 0).addScaledVector(SUN_X, a).addScaledVector(SUN_Y, b).addScaledVector(SUN_DIR, c);
    this.sun.position.copy(t).addScaledVector(SUN_DIR, SUN_DIST + SUN_BACK);
  }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.camera.aspect < 1 ? BALANCE.camera.fovPortrait : BALANCE.camera.fovLandscape;
    this.camera.updateProjectionMatrix();
    this.town?.resize(w, h);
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
    // look-ahead distances are authored units x zScale: the same seconds ahead at the scaled speed
    const Z = BALANCE.track.zScale;
    for (let cx = -lim; cx <= lim + 0.01; cx += 0.25) {
      let score = -Math.abs(cx - this.x) * 0.4;
      for (const p of lvl.pickups) {
        if (p.taken || p.d < this.d + 1) continue; // physical: the pickup capture window is +-0.7 u
        if (p.d > this.d + 16 * Z) break;
        if (Math.abs(p.x - cx) < 0.9) score += 2 / (1 + ((p.d - this.d) / Z) * 0.15);
      }
      for (const h of lvl.hazards) {
        if (h.done || h.d < this.d - 1 || h.d > this.d + 14 * Z) continue;
        if (h.kit) { if (this.botDanger(h, cx)) score -= 20; continue; }
        const span = h.type === 'knife' ? h.r : h.type === 'spoiled' ? 0.6 : h.w / 2;
        if (Math.abs(h.x - cx) < span + 1.0) score -= 20;
      }
      for (const st of lvl.stations) {
        // v0.2 stations are all positive: steer under them (v0.1 stations keep the v0.1 bot behaviour)
        if (!st.kit || st.done || st.d < this.d || st.d > this.d + 14 * Z) continue;
        if (Math.abs(st.x - cx) < st.w / 2 - 0.2) score += 6;
      }
      for (const g of lvl.gates) {
        if (g.done || g.d < this.d || g.d > this.d + 14 * Z) continue;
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
        if (!w.inSpatulaBand(h, cx, 0.4)) return false;
        for (const o of BOT_OFFSETS) if (w.cycle(h, tArr + o) === 2) return true;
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

  /**
   * Dev (QA camera presets): metrics of the rendered camera this frame. Occlusion: rays from the eye to belt points
   * (y = 0, x in +-3.6, s = 0..40 u ahead of the plate) against the drawn tower (a cylinder of radius `r` from the
   * plate to the drawn top, its axis following the sway); `occAll` = farthest hidden s on any lane, `occLane` on the
   * plate's lane (|x - px| <= 1.25), `occSide` on the neighbour lanes (|x - px| >= 2.4). Screen fractions are from the top-left. `fin*` = the finish column (plate to the
   * landing top bun).
   */
  debugCam(r = 1.05, far = 24.3): Record<string, number | string> {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const b = this.stack.base, eye = cam.position;
    const top = this.stack.topWorld(new THREE.Vector3());
    const by = b.y, ty = top.y, H = Math.max(0.01, ty - by);
    const hidden = (x: number, s: number): boolean => {
      const pz = b.z - s;
      for (let i = 0; i <= 24; i++) {
        const z = b.z - r + (2 * r * i) / 24;
        const t = (eye.z - z) / (eye.z - pz);
        if (t <= 0 || t >= 1) continue;
        const y = eye.y + (0 - eye.y) * t;
        if (y < by || y > ty) continue;
        const ax = b.x + (top.x - b.x) * ((y - by) / H);
        const x0 = eye.x + (x - eye.x) * t;
        if ((x0 - ax) * (x0 - ax) + (z - b.z) * (z - b.z) < r * r) return true;
      }
      return false;
    };
    let occAll = 0, occLane = 0, occSide = 0;
    for (let s = 0; s <= 40; s += 0.25) for (let x = -3.6; x <= 3.601; x += 0.1) {
      if (!hidden(x, s)) continue;
      occAll = Math.max(occAll, s);
      if (Math.abs(x - b.x) <= 1.25) occLane = Math.max(occLane, s);
      else if (Math.abs(x - b.x) >= 2.4) occSide = Math.max(occSide, s);
    }
    const P = (x: number, y: number, z: number) => { const v = tmpV.set(x, y, z).project(cam); return { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5, z: v.z }; };
    const pl = P(b.x, by + 0.1, b.z), tp = P(top.x, ty + 0.1, top.z);
    const crop = tp.y < 0 ? Math.min(1, -tp.y / Math.max(1e-3, pl.y - tp.y)) : 0;
    let farIn = 0, farY = 1;
    for (const x of [-3.6, b.x, 3.6]) { const q = P(x, 0, b.z - far); if (q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1) farIn++; farY = Math.min(farY, q.y); }
    const fwd = tmpV2.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const bunH = !this.finishFlags.bun || this.stack.flyerCount > 0 ? INGREDIENTS[this.stack.bunTop].height : 0;
    const fTop = by + PLATE_TOP + this.stack.drawnHeight + bunH;
    const fa = P(b.x - 1.2, by, b.z), fb = P(b.x + 1.2, by, b.z), fc = P(b.x - 1.2, fTop, b.z), fd = P(b.x + 1.2, fTop, b.z);
    const r3 = (v: number) => +v.toFixed(3);
    return {
      preset: TALL ? CAM_PRESET : 'classic', state: this.state, layers: this.stack.layers.length, drawn: r3(this.stack.visualHeight), zoomH: r3(this.zoomH), px: r3(b.x),
      occAll, occLane, occSide, plateX: r3(pl.x), plateY: r3(pl.y), topY: r3(tp.y), crop: r3(crop), farIn, farY: r3(farY),
      distH: r3(Math.hypot(eye.x - b.x, eye.z - b.z)), dist3: r3(eye.distanceTo(b)), eyeY: r3(eye.y),
      pitch: r3(THREE.MathUtils.radToDeg(Math.asin(-fwd.y))), yaw: r3(THREE.MathUtils.radToDeg(Math.atan2(fwd.x, -fwd.z))),
      finMinX: r3(Math.min(fa.x, fb.x, fc.x, fd.x)), finMaxX: r3(Math.max(fa.x, fb.x, fc.x, fd.x)), finTopY: r3(Math.min(fc.y, fd.y)), finBotY: r3(Math.max(fa.y, fb.y)),
    };
  }

  /**
   * Dev (QA camera smoothness): steps `seconds` frame by frame (dt 1/60) and records the base camera (camPos/camLook,
   * before the hit kick and shake) per frame: the largest per-frame change of pitch, yaw (deg) and horizontal eye-plate
   * distance (steering moves the plate under the lagging eye) and of the eye height, and when. `at` = {time: js} hooks (e.g. a forced knife cut) run before that frame.
   */
  debugCamTrace(seconds: number, at: Record<string, () => void> = {}): Record<string, number> {
    const ang = () => {
      const dx = this.camLook.x - this.camPos.x, dy = this.camLook.y - this.camPos.y, dz = this.camLook.z - this.camPos.z;
      return { p: THREE.MathUtils.radToDeg(Math.atan2(-dy, Math.hypot(dx, dz))), y: THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)), d: Math.hypot(this.camPos.x - this.stack.base.x, this.camPos.z - this.stack.base.z), e: this.camPos.y };
    };
    const hooks = Object.entries(at).map(([k, f]) => ({ t: Number(k), f, done: false }));
    let prev = ang();
    const out = { dPitch: 0, dPitchT: 0, dYaw: 0, dYawT: 0, dDist: 0, dDistT: 0, dEyeY: 0, dEyeYT: 0, minPitch: 90, maxPitch: -90, minYaw: 180, maxYaw: -180, maxDist: 0, frames: 0 };
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      const t = i / 60;
      for (const h of hooks) if (!h.done && t >= h.t) { h.done = true; h.f(); }
      if (this.state !== 'running') break;
      this.update(1 / 60);
      const a = ang();
      const dp = Math.abs(a.p - prev.p), dy = Math.abs(a.y - prev.y), dd = Math.abs(a.d - prev.d);
      if (dp > out.dPitch) { out.dPitch = dp; out.dPitchT = t; }
      if (dy > out.dYaw) { out.dYaw = dy; out.dYawT = t; }
      if (dd > out.dDist) { out.dDist = dd; out.dDistT = t; }
      if (Math.abs(a.e - prev.e) > out.dEyeY) { out.dEyeY = Math.abs(a.e - prev.e); out.dEyeYT = t; }
      out.minPitch = Math.min(out.minPitch, a.p); out.maxPitch = Math.max(out.maxPitch, a.p);
      out.minYaw = Math.min(out.minYaw, a.y); out.maxYaw = Math.max(out.maxYaw, a.y); out.maxDist = Math.max(out.maxDist, a.d);
      out.frames++;
      prev = a;
    }
    for (const k of Object.keys(out) as Array<keyof typeof out>) out[k] = +out[k].toFixed(3);
    this.draw();
    return out;
  }

  debugStart(): void { this.onPlayerInput(); }
  /** Dev: replaces the tower with exactly `n` layers of a run-like mix (bypasses the 220 cap; testing only). */
  debugStack(n: number): Record<string, unknown> {
    this.stack.debugFill(n);
    this.stack.rebuildDisplay();
    this.valueDirty = true;
    return { layers: this.stack.layers.length, height: +this.stack.height.toFixed(2), shown: this.stack.disp.length, visualHeight: +this.stack.visualHeight.toFixed(2) };
  }
  /**
   * Dev (QA): jumps straight into the finish with exactly `layers` layers (debugStack, bypasses the cap) on the
   * current level, or on the first level of `kitchen`. Step it with debugStep(); skip with debugSkip().
   */
  debugFinish(layers: number, kitchen?: KitchenId): Record<string, unknown> {
    if (kitchen) {
      const k = KITCHENS.find((x) => x.id === kitchen);
      if (k) this.loadLevel(k.levels[0] - 1);
    } else this.loadLevel(this.levelIndex);
    // dev: start from a clean ready state whatever was on screen (results overlay, unlock popups)
    this.ui.closeOverlay();
    for (let i = 0; i < 8 && this.ui.modalOpen; i++) this.ui.modalPrimary();
    this.stack.landAllNow();
    this.debugStack(layers);
    this.onPlayerInput();
    this.d = this.world.finishD - 0.05;
    this.snapCamera();
    this.update(1 / 60);
    return { state: this.state, layers: this.stack.layers.length, customers: this.finale.served, counterAt: +(this.counterD - this.world.finishD).toFixed(1), glbFinish: this.finishZone.glbFinish, glbPeople: this.finishZone.glbPeople };
  }
  /** Dev: tap-to-skip as the player would (respects the guard). */
  debugSkip(): string { this.skipFinish(); return this.state; }
  /** Dev: finish timeline probe (seconds since the line). */
  debugFinishTrace(): Record<string, number | boolean> {
    return { t: +this.finishT.toFixed(2), glideT: +this.finishFrom.T.toFixed(2), landT: +this.finishFrom.landT.toFixed(2), hopT: +this.finishFrom.hopT.toFixed(2), serve: this.finishFlags.serve, results: this.finishFlags.results, ...this.finale.debugTrace() };
  }

  /**
   * Dev check (QA): the payout is credited exactly once whether the finish plays out or is skipped (at any time,
   * repeatedly), and across a tab hide/show mid-finish. Runs on a copy of the save and restores it afterwards.
   */
  debugFinishCheck(layers = 40): { ok: boolean; cases: Array<Record<string, unknown>> } {
    const snap = JSON.stringify(this.save.data);
    const level = this.levelIndex;
    const cases: Array<Record<string, unknown>> = [];
    // passive income would also move the balance during the check: paused for its duration
    // (results call flush() and a tab hide calls onHide(): both credit real-time accrual, $1 now and then)
    const passiveUpdate = this.passive.update, passiveFlush = this.passive.flush, passiveHide = this.passive.onHide;
    this.passive.update = () => undefined;
    this.passive.flush = () => 0;
    this.passive.onHide = () => undefined;
    const run = (name: string, act: (t: number) => void) => {
      this.debugFinish(layers);
      const m0 = this.save.data.money, r0 = this.save.data.stats.runs;
      let t = 0;
      const step = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { this.update(1 / 60); this.ui.updateFloats(1 / 60); } };
      while (this.state === 'finishing' && t < 12) { act(t); if (this.state !== 'finishing') break; step(1 / 60); t += 1 / 60; }
      const total = this.result?.total ?? -1;
      const dm1 = this.save.data.money - m0;
      // keep going after the results: nothing may credit again (customers leave, coins land, more taps)
      this.skipFinish();
      step(2.5);
      const dm = this.save.data.money - m0;
      const runs = this.save.data.stats.runs - r0;
      const ok = this.state === 'results' && total > 0 && dm1 === total && dm === total && runs === 1;
      cases.push({ name, ok, state: this.state, total, credited: dm, runs, seconds: +t.toFixed(2), customers: this.finale.served });
    };
    try {
      run('full', () => undefined);
      for (const at of [0.1, 0.35, 0.9, 1.6, 2.4, 3.3]) run(`skip@${at}`, (t) => { if (t >= at) this.skipFinish(); });
      run('rapid taps', (t) => { if (t >= 0.32) for (let i = 0; i < 6; i++) { this.skipFinish(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); } });
      run('hide/show', (t) => { if (Math.abs(t - 1.2) < 0.009) { this.onVisibility(true); for (let i = 0; i < 30; i++) this.update(1 / 60); this.onVisibility(false); } });
      run('hide+skip', (t) => { if (Math.abs(t - 2.0) < 0.009) { this.onVisibility(true); this.skipFinish(); this.onVisibility(false); } });
    } finally {
      this.passive.update = passiveUpdate;
      this.passive.flush = passiveFlush;
      this.passive.onHide = passiveHide;
      this.save.data = JSON.parse(snap) as typeof this.save.data;
      this.save.write();
      this.loadLevel(level);
      this.ui.settleCoins();
      this.ui.setMoney(this.save.data.money);
    }
    return { ok: cases.every((c) => c.ok), cases };
  }

  /** Advances the simulation deterministically (used by automated tests while the tab may be throttled). */
  debugStep(seconds: number, dt = 1 / 60): void {
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) {
      if (this.state === 'town') { this.town!.update(dt); if (this.state === 'town') this.townUI.update(dt); }
      else if (this.state !== 'paused') this.update(dt);
      this.ui.updateFloats(dt);
    }
    if (this.state === 'town') { this.townUI.update(0); this.town!.render(); } else this.draw();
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
    if (this.state === 'town') this.town?.syncState();
    return this.save.data.money;
  }

  /** Dev: opens Burger Town (spawn at a business pad, 'saved' or 'home'). Needs the ready or results screen. */
  debugTown(spawn: BusinessId | 'saved' | 'home' = 'home'): boolean { return this.openTown(spawn); }
  /** Dev: town steering override (world x/z, magnitude 0..1; null = real input) or a teleport. */
  debugTownMove(x: number | null, z = 0): void { if (this.town) this.town.moveOverride = x === null ? null : { x, z }; }
  debugTownTeleport(x: number, z: number): void { this.town?.debugTeleport(x, z); }
  debugTownShadowAB(legacy: boolean): void { this.town?.debugShadowAB(legacy); }
  debugTownInfo(): Record<string, unknown> | null { return this.town ? { state: this.state, ...this.town.debugInfo() } : null; }
  /**
   * Dev (screenshots): WRITES THE REAL SAVE. Sets the reached level (1-based), optionally every unlocked business to
   * `ownAll` = 'max' | a stage count, money, and `moment` = replay the opening moment of the newest open zone; then
   * opens the plaza at 'home'. Needs the ready or results screen.
   */
  debugPlaza(level: number, ownAll: 'max' | number | false = false, money?: number, moment = false): boolean {
    if (this.state === 'town') this.leaveTown();
    const d = this.save.data;
    d.maxLevelReached = Math.max(1, Math.floor(level));
    if (ownAll !== false) {
      for (const b of this.empire.infos()) {
        if (!b.unlocked) continue;
        d.businesses[b.id] = ownAll === 'max' ? b.maxStage : Math.min(b.maxStage, Math.max(b.id === 'stand' ? 1 : 0, ownAll));
        d.town.deposits[b.id] = 0;
      }
    }
    if (money !== undefined) d.money = money;
    if (moment) {
      let top = 0;
      for (const z of ZONES) if (z.openLevel <= d.maxLevelReached) top = z.id;
      if (top > 1) d.town.districtsSeen &= ~(1 << (top - 1));
    }
    this.save.write();
    this.town?.syncState();
    this.ui.setMoney(d.money);
    return this.openTown('home');
  }

  /**
   * Dev: pad credit-once check on scratch saves (the real save is untouched). Drives the town scene at dt 1/60:
   * full drain, partial deposit, step off / Play / tab hide mid-drain, no cross-tab lock, rapid on/off, two stages
   * in a row, a locked business. Each case checks money + deposits + bought stage prices are conserved, the stage
   * moves at most once per completed price, and the stored save equals memory after every stop.
   */
  debugTownCheck(): { ok: boolean; cases: Array<{ name: string; ok: boolean; detail: string }> } {
    if (this.state === 'town') return { ok: false, cases: [{ name: 'leave the town first', ok: false, detail: '' }] };
    const t = this.ensureTown();
    const real = this.townMeta;
    const cases: Array<{ name: string; ok: boolean; detail: string }> = [];
    let id: BusinessId = 'stand';
    let pad = t.pads.find((p) => p.id === id)!;
    const use = (b: BusinessId) => { id = b; pad = t.pads.find((p) => p.id === b)!; };
    const step = (sec: number) => { for (let i = 0, n = Math.round(sec * 60); i < n; i++) t.update(1 / 60); };
    const on = () => t.debugTeleport(pad.x, pad.z);
    const off = () => t.debugTeleport(pad.x, pad.z + pad.d * 0.5 + 2.5);
    const run = (name: string, startStage: number, money: number, body: (x: { emp: Empire; save: Save; disk: () => { money: number; dep: number; stage: number }; lock: (v: boolean) => void; cost: number }) => string | null) => {
      const mem = new Map<string, string>();
      const save = new Save({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); } });
      save.data.level = 99; save.data.maxLevelReached = 100;
      save.data.businesses[id] = startStage;
      save.data.money = money;
      save.write();
      const emp = new Empire(save, new Economy(save));
      let lock = true;
      this.townMeta = { save, empire: emp, lock: () => lock };
      const spent0 = () => { let s2 = 0; for (let k = 0; k < save.data.businesses[id]; k++) s2 += emp.spec(id).stages[k].cost; return s2; };
      const total0 = save.data.money + save.data.town.deposits[id] + spent0();
      const disk = () => {
        const o = JSON.parse(mem.get(SAVE_KEYS.main) ?? '{}') as { money?: number; town?: { deposits?: Record<string, number> }; businesses?: Record<string, number> };
        return { money: o.money ?? -1, dep: o.town?.deposits?.[id] ?? -1, stage: o.businesses?.[id] ?? -1 };
      };
      t.syncState();
      off(); step(0.1);
      let err: string | null;
      try { err = body({ emp, save, disk, lock: (v) => { lock = v; }, cost: emp.nextCost(id) ?? 0 }); } catch (e) { err = String(e); }
      t.stopAllDrains();
      const total1 = save.data.money + save.data.town.deposits[id] + spent0();
      if (!err && total1 !== total0) err = `not conserved ${total0} -> ${total1}`;
      const d = disk();
      if (!err && (d.money !== save.data.money || d.dep !== save.data.town.deposits[id] || d.stage !== save.data.businesses[id])) err = `disk ${JSON.stringify(d)} != memory`;
      cases.push({ name, ok: !err, detail: err ?? `money ${save.data.money} deposit ${save.data.town.deposits[id]} stage ${save.data.businesses[id]}` });
    };
    try {
      run('full drain buys once', 1, 5000, ({ emp, save, disk, cost }) => {
        on(); step(0.3);
        if (save.data.money !== 5000) return 'paid during the dwell';
        step(padFillTime(cost) + 0.8);
        if (emp.stage(id) !== 2) return `stage ${emp.stage(id)}`;
        if (save.data.money !== 5000 - cost) return `money ${save.data.money}`;
        if (disk().stage !== 2) return 'purchase not written';
        step(3); // still standing on it: re-arm needed, no second purchase
        return emp.stage(id) !== 2 || save.data.money !== 5000 - cost ? 'second drain without stepping off' : null;
      });
      run('partial deposit kept', 1, 150, ({ emp, save }) => {
        on(); step(4);
        if (save.data.money !== 0 || save.data.town.deposits[id] !== 150 || emp.stage(id) !== 1) return `money ${save.data.money} dep ${save.data.town.deposits[id]}`;
        off(); step(0.2);
        return emp.remaining(id) === emp.nextCost(id)! - 150 ? null : 'remaining wrong';
      });
      run('step off mid-drain', 1, 5000, ({ save, cost }) => {
        on(); step(0.4 + padFillTime(cost) * 0.4);
        off(); step(0.05);
        const d1 = save.data.town.deposits[id];
        step(1);
        return d1 > 0 && d1 < cost && save.data.town.deposits[id] === d1 ? null : `deposit ${d1} -> ${save.data.town.deposits[id]}`;
      });
      run('Play mid-drain', 1, 5000, ({ save, disk, cost }) => {
        on(); step(0.4 + padFillTime(cost) * 0.5);
        const d1 = save.data.town.deposits[id];
        t.stopAllDrains(); // what close() / the Play stop / Space do first
        const d = disk();
        if (d.dep !== d1 || d.money !== save.data.money) return 'not written on stop';
        step(1); // standing on the pad again after reopening: no drain until stepped off
        return d1 > 0 && save.data.town.deposits[id] === d1 ? null : `deposit ${d1} -> ${save.data.town.deposits[id]}`;
      });
      run('tab hide mid-drain', 1, 5000, ({ save, disk, cost }) => {
        on(); step(0.4 + padFillTime(cost) * 0.3);
        t.stopAllDrains(); // onVisibility(hidden)
        const d1 = save.data.town.deposits[id];
        if (disk().dep !== d1) return 'not written on hide';
        step(2);
        if (save.data.town.deposits[id] !== d1) return 'drained again without stepping off';
        off(); step(0.1); on(); step(0.4 + padFillTime(cost) + 0.5);
        return save.data.businesses[id] === 2 ? null : 'did not resume after stepping on again';
      });
      run('no tab lock, no drain', 1, 5000, ({ save, lock, cost }) => {
        lock(false);
        on(); step(padFillTime(cost) + 1);
        return save.data.money === 5000 && save.data.town.deposits[id] === 0 ? null : 'drained without the lock';
      });
      run('lock lost mid-drain', 1, 5000, ({ save, lock, cost }) => {
        on(); step(0.4 + padFillTime(cost) * 0.3);
        lock(false); step(0.05);
        const d1 = save.data.town.deposits[id];
        step(1);
        return save.data.town.deposits[id] === d1 ? null : 'kept draining';
      });
      run('rapid on/off', 1, 5000, ({ save }) => {
        for (let i = 0; i < 12; i++) { on(); step(0.2); off(); step(0.1); }
        return save.data.money === 5000 ? null : `paid ${5000 - save.data.money}`;
      });
      run('two stages in a row', 1, 9000, ({ emp, cost }) => {
        on(); step(0.4 + padFillTime(cost) + 0.6);
        off(); step(0.2); on(); step(0.4 + padFillTime(emp.nextCost(id)!) + 0.6);
        return emp.stage(id) === 3 ? null : `stage ${emp.stage(id)}`;
      });
      run('locked business never takes money', 1, 99999, ({ emp, save }) => {
        save.data.maxLevelReached = 5;
        const r = emp.deposit('franchise', 5000);
        save.data.maxLevelReached = 100;
        return r.paid === 0 && save.data.money === 99999 ? null : 'locked deposit accepted';
      });
      // mini business pad (smaller trigger rect)
      use('soda');
      run('mini pad: full drain buys once', 0, 5000, ({ emp, save, cost }) => {
        on(); step(0.4 + padFillTime(cost) + 0.8);
        if (emp.stage(id) !== 1 || save.data.money !== 5000 - cost) return `stage ${emp.stage(id)} money ${save.data.money}`;
        step(2);
        return emp.stage(id) === 1 ? null : 'second drain without stepping off';
      });
      run('mini pad: partial + step off', 0, 120, ({ emp, save }) => {
        on(); step(3); off(); step(0.5);
        return save.data.money === 0 && save.data.town.deposits[id] === 120 && emp.stage(id) === 0 ? null : `money ${save.data.money} dep ${save.data.town.deposits[id]}`;
      });
      // a business in a closed zone (Grand Pier opens at L101): the pad shows locked and never drains
      use('waffle');
      run('closed zone pad never drains', 0, 99999, ({ emp, save }) => {
        t.syncState();
        if (pad.state !== 'locked') return `pad state ${pad.state}`;
        on(); step(3);
        return save.data.money === 99999 && emp.stage(id) === 0 ? null : 'closed-zone pad took money';
      });
    } finally {
      this.townMeta = real;
      t.syncState();
      t.debugTeleport(t.map.spawn.x, t.map.spawn.z);
    }
    return { ok: cases.every((c) => c.ok), cases };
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
