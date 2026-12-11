// =====================================================================
// ONE WRONG MOVE — main.js
// Boot, renderer, post-processing, fixed-timestep game loop and the
// game state machine (title → playing ⇄ paused / dead → complete).
// =====================================================================
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import { PHYSICS, PLAYER, DEATH_MESSAGES, CHECKPOINT_MESSAGES, DEATH_SCREEN_TIME, BRAND } from "./config.js";
import { Save } from "./save.js";
import { Input } from "./input.js";
import { audio } from "./audio.js";
import { Player } from "./player.js";
import { CameraRig } from "./cameraRig.js";
import { preloadAssets, buildMaterials } from "./materials.js";
import { Level } from "./levelLoader.js";
import { GlitchShader } from "./effects.js";
import { UI } from "./ui.js";
import { Debug } from "./debug.js";
import { Particles } from "./particles.js";
import { Motes } from "./motes.js";
import { ExamController } from "./exam/examController.js";
import testRoom from "./levels/testRoom.js";
import level1 from "./levels/level1.js";
import level2 from "./levels/level2.js";
import level3 from "./levels/level3.js";
import level4 from "./levels/level4.js";
import level5 from "./levels/level5.js";
import level6 from "./levels/level6.js";

/** Level registry. */
const LEVELS = { test: testRoom, l1: level1, l2: level2, l3: level3, l4: level4, l5: level5, l6: level6 };
/** Campaign order (the test chamber is a practice stage outside it). */
export const LEVEL_ORDER = ["l1", "l2", "l3", "l4", "l5", "l6"];

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const STEP = 1 / PHYSICS.tickRate;

class Game {
  constructor() {
    this.state = "loading";
    this.level = null;
    this.simTime = 0;      // global deterministic clock driving all traps
    this.runTime = 0;      // level timer
    this.deaths = 0;
    this.cpIndex = -1;
    this.deathTimer = 0;
    this.segTimer = null;  // Level 6 deploy-window countdown
    this.autoLow = false;  // AUTO quality dropped to low
    this.glitch = 0;
    this.acc = 0;
    this.last = 0;
    this._box = new THREE.Box3();
  }

  // ==================================================================
  // boot
  // ==================================================================
  async boot() {
    this.ui = new UI({
      onPlay: (id) => this.startLevel(id || this.defaultLevel()),
      onResume: () => this.resume(),
      onRestartCheckpoint: () => this.restartCheckpoint(),
      onRestartLevel: () => this.restartLevel(),
      onQuit: () => this.quitToTitle(),
      onNext: () => this.nextLevel(),
      onSettingsChange: (s) => this.applySettings(s),
      getMedals: (id) => LEVELS[id]?.medals,
      onTitle: () => {
        if (this.state === "complete") this.quitToTitle();
      },
      onExamReturn: () => this.examReturn(),
      onExamRetake: () => this.examRetake(),
    });

    if (this.isMobile()) {
      this.ui.show("mobile");
      return;
    }

    this.canvas = document.getElementById("game");
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: "high-performance" });
    } catch (e) {
      this.ui.setLoading(0, "WebGL is not available in this browser. Try Chrome, Edge or Firefox with hardware acceleration enabled.");
      return;
    }

    this.ui.setLoading(0.05, "booting renderer…");
    this.setupRenderer();
    this.setupScene();
    this.setupPost();

    this.input = new Input(this.canvas);
    this.player = new Player();
    this.rig = new CameraRig(this.camera);
    this.debug = new Debug(this.scene);
    this.particles = new Particles(this.scene);
    this.motes = new Motes(this.scene);
    this.wireInput();

    this.ui.setLoading(0.15, "fetching brand assets…");
    await preloadAssets((p) => this.ui.setLoading(0.15 + p * 0.45, "fetching brand assets…"));

    this.ui.setLoading(0.65, "forging materials…");
    buildMaterials();
    // secret UC2 exam event (dormant until found). Needs the brand images,
    // fonts and shared materials, so it's created right after them.
    this.exam = new ExamController(this);

    this.ui.setLoading(0.75, "assembling the machine…");
    this.loadLevel("l1");

    this.ui.setLoading(0.9, "compiling shaders…");
    await this.precompile();

    this.applySettings(Save.settings);
    this.ui.setLoading(1, "ready.");
    this.state = "title";
    setTimeout(() => this.ui.show("title"), 250);

    this.last = performance.now();
    this.renderer.setAnimationLoop((t) => this.frame(t));
    window.addEventListener("resize", () => this.onResize());
  }

  isMobile() {
    const ua = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(navigator.userAgent);
    const coarseOnly = window.matchMedia && matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
    return ua || coarseOnly;
  }

  setupRenderer() {
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(window.innerWidth, window.innerHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  setupScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(Save.settings.fov, window.innerWidth / window.innerHeight, 0.05, 600);
    this.scene.add(this.camera); // needed so the camera's audio/children update

    // image-based lighting for believable metal
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // key light (shadows) + hemisphere fill + violet rim
    this.hemi = new THREE.HemisphereLight(0x9a8cff, 0x1a1030, 0.85);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xfff1e8, 2.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 140;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.04;
    this.scene.add(this.key, this.key.target);
    this.rim = new THREE.DirectionalLight(BRAND.secondary, 0.9);
    this.rim.position.set(-30, 20, -80);
    this.scene.add(this.rim);
  }

  setupPost() {
    const w = Math.max(2, window.innerWidth), h = Math.max(2, window.innerHeight);
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // high threshold: only emissive brand accents bloom, lit surfaces stay crisp
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.58, 0.45, 1.05);
    this.composer.addPass(this.bloom);
    this.glitchPass = new ShaderPass(GlitchShader);
    this.composer.addPass(this.glitchPass);
    this.composer.addPass(new OutputPass());
  }

  async precompile() {
    try {
      if (this.renderer.compileAsync) await this.renderer.compileAsync(this.scene, this.camera);
      else this.renderer.compile(this.scene, this.camera);
    } catch {
      /* non-fatal: shaders will compile on first draw */
    }
  }

  onResize() {
    const w = Math.max(2, window.innerWidth), h = Math.max(2, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  applySettings(s) {
    audio.setVolume(s.volume);
    this.applyQuality();
  }

  /**
   * Graphics quality. HIGH: up to 1.5× pixel ratio, 2048 shadows.
   * LOW: 1× pixel ratio, 1024 shadows. AUTO starts high and drops to low
   * if the frame rate stays under ~42 fps during play.
   */
  applyQuality() {
    const q = Save.settings.quality || "auto";
    const low = q === "low" || (q === "auto" && this.autoLow);
    const pr = low ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.01) {
      this.renderer.setPixelRatio(pr);
      this.composer.setPixelRatio(pr);
      this.onResize();
    }
    if (this.exam) this.exam.setLowQuality(low);
    const size = low ? 1024 : 2048;
    if (this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      if (this.key.shadow.map) {
        this.key.shadow.map.dispose();
        this.key.shadow.map = null;
      }
    }
  }

  /** AUTO quality: sample fps during play, step down once if it's struggling. */
  monitorPerformance(dt) {
    if (Save.settings.quality !== "auto" || this.autoLow || this.state !== "playing") {
      this._perf = null;
      return;
    }
    const p = (this._perf ||= { t: 0, frames: 0, warm: 2 });
    if (p.warm > 0) {
      p.warm -= dt; // ignore shader-compile hitches right after starting
      return;
    }
    p.t += dt;
    p.frames++;
    if (p.t >= 3) {
      const fps = p.frames / p.t;
      p.t = 0;
      p.frames = 0;
      if (fps < 42) {
        this.autoLow = true;
        this.applyQuality();
        this.ui.toast(`<span class="ok">⚙ performance mode</span> (${Math.round(fps)} fps → lighter graphics)`, 2.5);
      }
    }
  }

  // ==================================================================
  // input wiring
  // ==================================================================
  wireInput() {
    // first gesture anywhere unlocks audio (autoplay policy)
    const unlock = () => {
      audio.init();
      if (audio.ctx) audio.startAmbience();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);

    this.input.on("lockchange", (locked) => {
      if (locked) {
        if (this.state === "paused") this._doResume();
        else this.input.clearLatched();
      } else if (this.state === "playing" || this.state === "dead") {
        this.pause();
      }
    });
    // Browser refused mouse capture → keep playing in fallback mode
    // (mouse-look by moving over the window) instead of getting stuck paused.
    this.input.on("lockerror", () => {
      if (this.input.locked) return;
      const first = !this.input.fallback;
      this.input.fallback = true;
      if (this.state === "paused") this._doResume();
      if (first && (this.state === "playing" || this.state === "dead")) {
        this.ui.toast(`<span class="ok">ⓘ mouse capture blocked by this browser</span> — move the mouse over the window to look. Best in Chrome / Edge.`, 5);
      }
    });
    this.input.on("keydown", (e) => {
      // without pointer lock the browser doesn't pause us on Esc — do it ourselves
      if (e.code === "Escape" && !this.input.locked && (this.state === "playing" || this.state === "dead")) {
        this.pause();
        return;
      }
      if (e.code === "F1") {
        this.debug.toggle();
        if (!this.debug.enabled) this.ui.setDebug(null);
        return;
      }
      if (this.debug.handleKey(e.code, this)) return;
    });
    // clicking the canvas while paused-without-menu re-captures the mouse
    this.canvas.addEventListener("click", () => {
      if (this.state === "playing" && !this.input.locked) this.input.requestLock();
    });
  }

  // ==================================================================
  // level flow
  // ==================================================================
  /** "Play" continues from the first unfinished campaign stage. */
  defaultLevel() {
    const next = LEVEL_ORDER.find((id) => !Save.progress.levels[id]?.completed);
    return next || LEVEL_ORDER[0];
  }

  loadLevel(id) {
    if (this.level && this.level.def.id === id) return;
    if (this.level) this.level.dispose();
    this.particles.clear();
    const def = LEVELS[id] || LEVELS[LEVEL_ORDER[0]];
    this.level = new Level(def);
    this.scene.add(this.level.group);
    this.exam.attach(this.level); // place (hidden) UC2 door + its colliders in this stage
    this.applyMood(def.mood);
    this.debug.rebuild(this.level);
    this.level.update(this.simTime, 0, null);
  }

  applyMood(m) {
    this.scene.background = new THREE.Color(m.background);
    this.scene.fog = new THREE.Fog(m.background, m.fog[0], m.fog[1]);
    this.hemi.color.set(m.sky);
    this.hemi.groundColor.set(m.ground);
    this.hemi.intensity = m.fill;
    this.key.color.set(m.key);
    this.key.intensity = m.keyIntensity;
    if (this.motes) this.motes.setColor(m.sky);
  }

  async startLevel(id) {
    if (this.state === "loading") return;
    audio.init();
    audio.startAmbience();
    if (!this.level || this.level.def.id !== id) {
      // switching stage: show the loading screen while it builds
      this.state = "loading";
      this.input.exitLock();
      this.ui.show("loading");
      const def = LEVELS[id];
      this.ui.setLoading(0.3, `linking stage_${String(def.stage).padStart(2, "0")}.o …`);
      await nextFrame();
      await nextFrame();
      this.loadLevel(id);
      this.ui.setLoading(0.8, "compiling shaders…");
      await this.precompile();
      this.ui.setLoading(1, "ready.");
    }
    this.resetRun();
    this.ui.setStage(this.level.def);
    this.ui.levelIntro(this.level.def);
    this.ui.show("hud");
    this.state = "playing";
    audio.setPaused(false);
    this.input.requestLock();
  }

  resetRun() {
    this.runTime = 0;
    this.deaths = 0;
    this.cpIndex = -1;
    this.glitch = 0;
    this.ui.hideDeath();
    this.ui.clearToast();
    this.level.resetCheckpoints();
    this.respawn();
    this.exam.newRun(); // roll: does the secret exam door exist in this run?
    this.input.clearLatched();
  }

  respawn() {
    this.exam.forceExit(); // respawning always happens in the stage, never in the exam room
    const def = this.level.def;
    if (this.cpIndex >= 0) {
      const cp = this.level.checkpoints[this.cpIndex];
      this.player.teleport(cp.spawn, cp.yaw);
    } else {
      this.player.teleport(def.spawn.pos, def.spawn.yaw || 0);
    }
    this.player.frozen = false;
    this.player.alive = true;
    this.player.events.length = 0;
    this.player.abilities.slide = !!def.abilities?.slide;
    this.resetSegmentTimer();
    this.level.onRespawn({ player: this.player, time: this.simTime, cpIndex: this.cpIndex });
    this.rig.reset();
    // snap the eyes to the new position right away (even if we're paused)
    this.rig.update(0, this.player, 1, Save.settings);
    this.followShadow(this.player.pos);
    // re-entering a trigger you're standing in shouldn't re-fire
    for (const t of this.level.world.triggers) t.inside = false;
  }

  die(message = null) {
    if (this.state !== "playing") return;
    if (this.debug.god) return;
    this.state = "dead";
    this.deathTimer = DEATH_SCREEN_TIME;
    this.deaths++;
    this.player.frozen = true;
    this.player.alive = false;
    this.glitch = 1;
    this.rig.addTrauma(0.7);
    audio.death();
    // stylised "corrupted pixels" burst in front of the eyes (no gore — it's a glitch)
    const f = this.rig.forward, c = this.camera.position;
    const at = { x: c.x + f.x * 1.4, y: c.y + f.y * 1.4 - 0.1, z: c.z + f.z * 1.4 };
    this.particles.burst(at, { count: 40, color: BRAND.accent, intensity: 4, speed: 4, gravity: 0, life: 0.55, jitter: 0.6 });
    this.particles.burst(at, { count: 25, color: BRAND.primary, intensity: 5, speed: 3, gravity: 0, life: 0.55, jitter: 0.6 });
    const msg = message || DEATH_MESSAGES[Math.floor(Math.random() * DEATH_MESSAGES.length)];
    this.ui.showDeath(msg);
  }

  pause() {
    if (this.state !== "playing" && this.state !== "dead") return;
    if (this.exam?.inside) this.exam.cancelCharge();
    this.prevState = this.state;
    this.state = "paused";
    this.input.enabled = false;
    // right after a stage starts this is really a "click to take control" prompt
    const fresh = this.runTime < 0.5 && this.deaths === 0;
    this.ui.setPauseText(fresh ? "Ready." : "Paused", fresh ? "// click Resume to capture the mouse" : "// process suspended (SIGSTOP)");
    this.ui.show("pause");
    audio.setPaused(true);
  }

  resume() {
    if (this.state !== "paused") return;
    if (this.input.locked) this._doResume();
    else if (this.input.fallback) {
      // capture already known to be blocked: resume right away, still try to lock
      this._doResume();
      this.input.requestLock();
    } else this.input.requestLock(); // lockchange → _doResume (or lockerror → fallback → _doResume)
  }

  _doResume() {
    this.state = this.prevState === "dead" ? "dead" : "playing";
    this.ui.show("hud");
    audio.setPaused(false);
    this.input.clearLatched();
    this.last = performance.now();
    this.acc = 0;
  }

  restartCheckpoint() {
    this.ui.hideDeath();
    this.respawn();
    this.prevState = "playing";
    audio.respawn();
    this.resume();
  }

  restartLevel() {
    const wasComplete = this.state === "complete";
    this.resetRun();
    this.ui.levelIntro(this.level.def);
    if (wasComplete) {
      this.ui.show("hud");
      this.state = "playing";
      audio.setPaused(false);
      this.input.requestLock();
    } else {
      this.prevState = "playing";
      this.resume();
    }
  }

  completeLevel() {
    this.state = "complete";
    this.input.enabled = false;
    this.input.exitLock();
    audio.commit();
    this.level.stopSounds();
    const def = this.level.def;
    const { isBest, medal } = Save.recordLevel(def.id, this.runTime, this.deaths, def.medals);
    const idx = LEVEL_ORDER.indexOf(def.id);
    if (idx >= 0) {
      Save.progress.unlocked = Math.max(Save.progress.unlocked || 1, idx + 2);
      Save.saveProgress();
    }
    // final stage → shipped to production
    if (idx === LEVEL_ORDER.length - 1) {
      this.ui.toast(`<span class="ok">✓ deployed</span> (exit code 0)`, 1.5);
      setTimeout(() => this.showWin(), 1400);
      return;
    }
    this.ui.showComplete({
      name: def.name,
      time: this.runTime,
      deaths: this.deaths,
      best: Save.progress.levels[def.id].bestTime,
      isBest,
      medal,
      medals: def.medals,
      hasNext: idx >= 0 && idx < LEVEL_ORDER.length - 1,
    });
  }

  /** Final win screen with campaign totals. */
  showWin() {
    if (this.state !== "complete") return;
    let total = 0, deaths = 0;
    const medals = [];
    for (const id of LEVEL_ORDER) {
      const r = Save.progress.levels[id];
      if (!r) continue;
      total += r.lastTime ?? r.bestTime ?? 0;
      deaths += r.lastDeaths ?? r.deaths ?? 0;
      medals.push({ name: LEVELS[id].name, medal: r.medal });
    }
    this.ui.showWin({ total, deaths, medals, finalTime: this.runTime, finalDeaths: this.deaths });
  }

  /** Level 6: each segment must be deployed within its time window. */
  resetSegmentTimer() {
    const st = this.level.def.segmentTime;
    this.segTimer = st ? st[Math.min(st.length - 1, this.cpIndex + 1)] : null;
  }

  nextLevel() {
    const idx = LEVEL_ORDER.indexOf(this.level.def.id);
    if (idx >= 0 && idx < LEVEL_ORDER.length - 1) this.startLevel(LEVEL_ORDER[idx + 1]);
  }

  quitToTitle() {
    this.exam.onQuit();
    this.state = "title";
    this.level.stopSounds();
    this.input.enabled = false;
    this.input.exitLock();
    this.ui.hideDeath();
    this.ui.clearToast();
    this.ui.show("title");
    audio.setPaused(false);
    this.glitch = 0;
  }

  // ==================================================================
  // UC2 exam results
  // ==================================================================
  showExamResults(data) {
    if (this.state !== "playing") return;
    this.state = "exam-results";
    this.input.enabled = false;
    this.input.exitLock();
    this.exam.ui.renderResults(data);
    this.ui.show("exam");
  }

  examReturn() {
    if (this.state !== "exam-results") return;
    this.exam.ui.clearTimers();
    this.state = "playing";
    this.prevState = "playing";
    this.ui.show("hud");
    this.input.clearLatched();
    this.exam.leave();
    this.input.requestLock();
  }

  examRetake() {
    if (this.state !== "exam-results") return;
    this.exam.ui.clearTimers();
    this.exam.retake();
    this.state = "playing";
    this.prevState = "playing";
    this.ui.show("hud");
    this.input.clearLatched();
    this.last = performance.now();
    this.acc = 0;
    this.input.requestLock();
  }

  debugTeleport(n) {
    if (!this.level || (this.state !== "playing" && this.state !== "dead")) return;
    if (n === 0) this.cpIndex = -1;
    else if (n - 1 < this.level.checkpoints.length) {
      this.cpIndex = n - 1;
      this.level.checkpoints[n - 1].activate();
    } else return;
    this.ui.hideDeath();
    this.state = "playing";
    this.respawn();
  }

  // ==================================================================
  // simulation (fixed timestep)
  // ==================================================================
  tick(dt) {
    // UC2: the stage is frozen while you're in the exam room (and during the fade)
    if (this.exam.transitioning) return;
    if (this.exam.inside) return this.tickExam(dt);

    this.simTime += dt;
    const ctx = this._ctx || (this._ctx = { player: this.player, audio, rig: this.rig, particles: this.particles, cpIndex: -1 });
    ctx.cpIndex = this.cpIndex;
    this.level.update(this.simTime, dt, ctx);
    this.exam.updateOutside(dt, ctx);

    if (this.state === "dead") {
      this.player.tick(dt, this.input, this.level.world);
      this.runTime += dt;
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.respawn();
        this.state = "playing";
        this.ui.hideDeath();
        audio.respawn();
        // re-materialise: blue data rising around you
        const p = this.player.pos;
        this.particles.burst({ x: p.x, y: p.y + 0.1, z: p.z }, { count: 36, color: BRAND.primary, intensity: 5, speed: 2.5, gravity: -3, life: 0.8, spread: 0.6, dir: [0, 1, 0], jitter: 1.2 });
        this.glitch = 0.3;
      }
      return;
    }

    this.runTime += dt;
    // deploy window (Level 6): run out of time → rolled back to the checkpoint
    if (this.segTimer != null) {
      this.segTimer -= dt;
      if (this.segTimer <= 0) return this.die("Deploy timed out. Rolling back.");
    }
    if (this.input.consume("restart")) {
      this.respawn();
      audio.respawn();
      this.glitch = Math.max(this.glitch, 0.35);
    }

    this.player.tick(dt, this.input, this.level.world);
    this.playerFx();

    // fell into the abyss
    if (this.player.pos.y < this.level.world.killY) return this.die();
    // vertical levels: falling too far is fatal too
    const fd = this.level.def.fallDeath;
    if (fd && this.player.apexY - this.player.pos.y > fd) return this.die("StackOverflowError: fell too far.");

    // lethal hitboxes
    for (const k of this.level.world.killers) {
      if (k.enabled !== false && k.hitsCapsule(this.player.capsule)) return this.die();
    }

    // triggers (checkpoints / goal)
    const p = this.player.pos, r = PLAYER.radius;
    this._box.min.set(p.x - r, p.y, p.z - r);
    this._box.max.set(p.x + r, p.y + this.player.height, p.z + r);
    for (const t of this.level.world.triggers) {
      const inside = t.box.intersectsBox(this._box);
      if (inside && !t.inside) t.onEnter();
      t.inside = inside;
    }
    for (const ev of this.level.events) {
      if (ev.type === "checkpoint" && ev.cp.index > this.cpIndex) {
        this.cpIndex = ev.cp.index;
        this.resetSegmentTimer();
        ev.cp.activate();
        audio.checkpoint();
        const pp = ev.cp.pillarPos;
        this.particles.burst({ x: pp.x, y: pp.y + 3.4, z: pp.z }, { count: 40, color: 0x4a5cff, intensity: 5, speed: 5, gravity: 4, life: 0.9 });
        const msg = CHECKPOINT_MESSAGES[this.cpIndex % CHECKPOINT_MESSAGES.length];
        this.ui.toast(`<span class="ok">✓ checkpoint saved</span> (${msg})`);
      } else if (ev.type === "goal") {
        this.level.events.length = 0;
        return this.completeLevel();
      }
    }
    this.level.events.length = 0;
    // walked into the open UC2 doorway (set by the entrance trigger above)
    if (this.exam.pendingEnter) this.exam.enter();
  }

  /** Player events → sound + camera juice (shared by the stage and the exam room). */
  playerFx() {
    for (const ev of this.player.events) {

      if (ev.type === "jump") audio.jump();
      else if (ev.type === "slide") audio.slide();
      else if (ev.type === "land") {
        if (ev.value > 3) audio.land(ev.value / 12);
        this.rig.onLand(ev.value);
        if (ev.value > 9) {
          // heavy landing: dust ring at your feet
          const p = this.player.pos;
          this.particles.burst({ x: p.x, y: p.y + 0.05, z: p.z }, { count: 16, color: 0x9aa0c0, intensity: 0.9, speed: 3, gravity: 3, life: 0.5, spread: 0.9, dir: [0, 0.3, 0], jitter: 0.5 });
        }
      }
    }
    this.player.events.length = 0;

    // slide sparks: metal boots on metal floor
    if (this.player.slideTimer > 0 && this.player.onGround && Math.random() < 0.6) {
      const p = this.player.pos, v = this.player.vel, hs = this.player.horizontalSpeed || 1;
      this.particles.burst(
        { x: p.x - (v.x / hs) * 0.2 + (Math.random() - 0.5) * 0.4, y: p.y + 0.04, z: p.z - (v.z / hs) * 0.2 + (Math.random() - 0.5) * 0.4 },
        { count: 1, color: 0xffc8ff, intensity: 5, speed: 4, spread: 0.4, dir: [-v.x / hs * 0.5, 0.8, -v.z / hs * 0.5], life: 0.3, gravity: 18 },
      );
    }


  }

  /** Fixed step while inside the UC2 exam room: the stage itself stays frozen. */
  tickExam(dt) {
    if (this.input.consume("restart")) {
      this.exam.resetPlayer();
      audio.respawn();
    }
    this.player.tick(dt, this.input, this.exam.room.world);
    this.playerFx();
    if (this.player.pos.y < this.exam.room.world.killY) this.exam.resetPlayer();
    this.exam.tick(dt, this.input);
  }

  // ==================================================================
  // frame
  // ==================================================================
  frame(now) {
    let dt = (now - this.last) / 1000;
    this.last = now;
    // hidden / zero-sized window: skip drawing (avoids incomplete-framebuffer warnings)
    if (window.innerWidth < 2 || window.innerHeight < 2) return;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);

    const s = Save.settings;
    const active = this.state === "playing" || this.state === "dead";
    this.input.enabled = this.state === "playing" && (this.input.locked || this.input.fallback);

    if (active) {
      // mouse look at render rate for zero-latency aim
      const m = this.input.takeMouse();
      if (this.state === "playing") this.player.look(m.x, m.y, s.sensitivity, s.invertY);

      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < PHYSICS.maxStepsPerFrame) {
        this.tick(STEP);
        this.acc -= STEP;
        steps++;
        if (this.state !== "playing" && this.state !== "dead") break;
      }
      if (steps >= PHYSICS.maxStepsPerFrame) this.acc = 0;

      const alpha = Math.min(1, this.acc / STEP);
      const footstep = this.rig.update(dt, this.player, alpha, s);
      if (footstep && this.state === "playing") audio.footstep(this.player.sprinting ? 1.1 : 0.8);
      audio.setListener(this.camera.position, this.rig.forward);
      this.ui.updateHud(this.runTime, this.deaths);
      const flood = this.exam.inside ? null : this.level.flood;
      this.ui.setFlood(flood ? flood.gap(this.player) : null);
      this.ui.setDeployTimer(this.exam.inside ? null : this.segTimer);
      this.followShadow(this.player.pos);
    } else if (this.state === "title") {
      // slow fly-through behind the menu; traps keep running (silently)
      this.simTime += dt;
      this.level.update(this.simTime, dt, null);
      this.titleCamera(this.simTime);
    } else {
      this.input.takeMouse();
    }

    if (this.exam.inside) {
      // the stage is hidden: only animate the exam room
      if (this.state !== "paused") this.exam.animate(dt);
    } else {
      if (this.level) this.level.animate(this.simTime, dt);
      if (this.state === "playing" || this.state === "dead" || this.state === "paused") this.exam.animateOutside(dt);
    }
    if (this.state !== "paused") {
      this.particles.update(dt);
      this.motes.update(dt, this.camera.position);
      this.exam.ui.update(dt);
    }
    audio.update(dt);
    this.ui.update(dt);

    // glitch post-fx
    if (this.state === "dead") this.glitch = Math.max(this.glitch - dt * 0.6, 0.55);
    else this.glitch = Math.max(0, this.glitch - dt * 2.5);
    this.glitchPass.uniforms.amount.value = this.glitch;
    this.glitchPass.uniforms.time.value = now / 1000;

    this.monitorPerformance(dt);
    const dbg = this.debug.update(dt, this);
    if (dbg) this.ui.setDebug(dbg);

    this.composer.render(dt);
  }

  titleCamera(t) {
    // per-level slow fly-through (levels can override with `titleCam`)
    const tc = this.level.def.titleCam || { center: [0, 9, -34], radius: [26, 40], look: [4, 3, 14] };
    const a = t * 0.045;
    const [ox, oy, oz] = tc.center;
    const cx = ox + Math.sin(a) * tc.radius[0];
    const cz = oz + Math.cos(a * 0.8) * tc.radius[1];
    const cy = oy + Math.sin(t * 0.11) * Math.min(3, tc.radius[0] * 0.3);
    this.camera.position.set(cx, cy, cz);
    this.camera.rotation.set(0, 0, 0);
    this.camera.lookAt(ox + Math.sin(a + 0.6) * tc.look[0], tc.look[1], oz - 4 + Math.cos(a * 0.8 + 0.9) * tc.look[2]);
    if (Math.abs(this.camera.fov - 70) > 0.01) {
      this.camera.fov = 70;
      this.camera.updateProjectionMatrix();
    }
    this.followShadow(new THREE.Vector3(0, 0, cz - 10));
  }

  followShadow(focus) {
    this.key.position.set(focus.x + 16, focus.y + 34, focus.z + 12);
    this.key.target.position.set(focus.x, focus.y, focus.z);
  }
}

// ---------------------------------------------------------------------
const game = new Game();
window.__game = game; // handy for debugging in the console
game.boot().catch((err) => {
  console.error(err);
  const el = document.getElementById("load-text");
  if (el) el.textContent = "Boot failed: " + (err && err.message ? err.message : err);
});
