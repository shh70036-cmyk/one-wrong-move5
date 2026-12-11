// =====================================================================
// exam/examController.js — orchestrates the secret UC2 exam event.
//
//   outside ──(walk into the open doorway)──▶ fade ▶ inside the room
//   inside:  warm-up (2 practice throws) → 6 modules × 4 throws → results
//   results: "Return to the course" ▶ fade ▶ back outside the door
//
// While the player is inside, the stage is FROZEN (its clock, the run
// timer, the deploy window, the data flood… nothing advances) and
// hidden (zero draw calls), so leaving puts you back exactly as you were.
// =====================================================================
import * as THREE from "three";
import { EXAM, SUBJECTS, ringScore, isPass } from "./examConfig.js";
import { ExamEntrance } from "./examEntrance.js";
import { ExamRoom, ROOM } from "./examRoom.js";
import { BallSystem } from "./throwSystem.js";
import { ExamUI } from "./examUI.js";
import { audio } from "../audio.js";
import { Save } from "../save.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const HINT = "E interact · hold LMB charge · release throw · R reset position · ESC pause";

export class ExamController {
  constructor(game) {
    this.game = game;
    this.entrance = new ExamEntrance(game.scene);
    this.entrance.onEnter = () => {
      this.pendingEnter = true;
    };
    this.ui = new ExamUI();
    this.room = null;
    this.balls = null;
    this.inside = false;
    this.transitioning = false;
    this.pendingEnter = false;
    this.forceShow = false;
    this.low = false;
    this.session = null;
    this._token = 0;
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._hitTest = (p0, p1) => this.hitTest(p0, p1);
    this._cb = {
      resolve: (meta, hit, point) => this.onResolve(meta, hit, point),
      bounce: (point, speed) => audio.ballBounce(point, speed / 8),
    };
  }

  // ==================================================================
  // outside: placement + discovery
  // ==================================================================
  attach(level) {
    this.entrance.attach(level);
  }

  /** New run: decide whether the secret door exists this time. */
  newRun() {
    const def = this.game.level?.def;
    const show = !!def?.exam && (this.forceShow || Math.random() < EXAM.chance);
    this.entrance.setAvailable(show);
  }

  /** Debug (F1 → U): force the door on/off for testing and demos. */
  debugToggle() {
    this.forceShow = !this.forceShow;
    if (!this.inside) this.entrance.setAvailable(this.forceShow && !!this.game.level?.def.exam);
    return this.forceShow;
  }

  updateOutside(dt, ctx) {
    this.entrance.update(dt, ctx);
  }

  animateOutside(dt) {
    this.entrance.animate(dt);
  }

  onQuit() {
    this.forceExit();
    this.entrance.setAvailable(false);
    this.entrance.stopLoop();
  }

  setLowQuality(low) {
    this.low = low;
    if (this.room) this.room.setLowQuality(low);
  }

  // ==================================================================
  // transitions
  // ==================================================================
  async enter() {
    this.pendingEnter = false;
    if (this.inside || this.transitioning) return;
    const g = this.game;
    const token = ++this._token;
    this.transitioning = true;
    g.player.frozen = true;
    audio.examTransfer();
    this.ui.fade(true);
    await wait(420);
    if (token !== this._token) return;
    if (!this.room) {
      // first discovery this session: build the room behind the black screen
      this.room = new ExamRoom(g.scene);
      this.room.setLowQuality(this.low);
      this.balls = new BallSystem(g.scene, g.camera);
      this._buildDispenserBalls();
    }
    this._swapIn();
    this.startSession();
    await g.precompile();
    await nextFrame();
    if (token !== this._token) return;
    this.ui.fade(false);
    this.transitioning = false;
    g.player.frozen = false;
    g.input.clearLatched();
    g.acc = 0;
  }

  async leave() {
    if (!this.inside || this.transitioning) return;
    const g = this.game;
    const token = ++this._token;
    this.transitioning = true;
    g.player.frozen = true;
    audio.examTransfer();
    this.ui.fade(true);
    await wait(380);
    if (token !== this._token) return;
    this._swapOut();
    await nextFrame();
    if (token !== this._token) return;
    this.ui.fade(false);
    this.transitioning = false;
    g.player.frozen = false;
    g.input.clearLatched();
    g.acc = 0;
  }

  /** Immediate exit with no fade (respawn / restart / quit from the pause menu). */
  forceExit() {
    if (!this.inside && !this.transitioning) return;
    this._token++;
    if (this.inside) this._swapOut();
    this.transitioning = false;
    this.pendingEnter = false;
    this.ui.fade(false);
    this.ui.clearTimers();
    this.game.player.frozen = false;
  }

  _swapIn() {
    const g = this.game, s = g.scene;
    this.saved = {
      bg: s.background, fog: s.fog ? [s.fog.near, s.fog.far] : null,
      hemi: [g.hemi.color.getHex(), g.hemi.groundColor.getHex(), g.hemi.intensity],
      key: [g.key.color.getHex(), g.key.intensity], env: s.environmentIntensity,
    };
    g.level.group.visible = false;
    g.level.stopSounds();
    this.entrance.setVisible(false);
    this.entrance.stopLoop();
    this.room.group.visible = true;
    s.background = this._bg || (this._bg = new THREE.Color(0x05050a));
    if (s.fog) {
      s.fog.near = 90;
      s.fog.far = 240;
    }
    g.hemi.color.set(0x7d86ff);
    g.hemi.groundColor.set(0x0a0a12);
    g.hemi.intensity = 0.42;
    g.key.color.set(0xe4e6ff);
    g.key.intensity = 0.8;
    s.environmentIntensity = 0.45;
    g.particles.clear();
    this.inside = true;
    this.resetPlayer();
    this.ui.show(true);
    this.ui.setHint(HINT);
  }

  _swapOut() {
    const g = this.game, s = g.scene, sv = this.saved;
    s.background = sv.bg;
    if (s.fog && sv.fog) {
      s.fog.near = sv.fog[0];
      s.fog.far = sv.fog[1];
    }
    g.hemi.color.setHex(sv.hemi[0]);
    g.hemi.groundColor.setHex(sv.hemi[1]);
    g.hemi.intensity = sv.hemi[2];
    g.key.color.setHex(sv.key[0]);
    g.key.intensity = sv.key[1];
    s.environmentIntensity = sv.env;
    g.level.group.visible = true;
    this.room.group.visible = false;
    this.balls.clear();
    this.ui.show(false);
    this.ui.setHint(null);
    g.ui.setStage(g.level.def);
    g.particles.clear();
    if (this.session?.phase === "done") this.entrance.setLocked(true);
    this.entrance.setVisible(true);
    const { pos, yaw } = this.entrance.exitSpot();
    g.player.teleport(pos, yaw);
    g.rig.reset();
    g.rig.update(0, g.player, 1, Save.settings);
    g.followShadow(g.player.pos);
    for (const t of g.level.world.triggers) t.inside = false;
    this.inside = false;
  }

  /** Back to the room's start spot (R key, or falling out somehow). */
  resetPlayer() {
    const g = this.game;
    g.player.teleport(this.room.spawnWorld, 0);
    g.rig.reset();
    g.rig.update(0, g.player, 1, Save.settings);
    g.followShadow(g.player.pos);
  }

  // ==================================================================
  // exam session
  // ==================================================================
  startSession() {
    this.session = {
      phase: "warmup",     // warmup → exam ⇄ between → done
      started: false,      // first ball taken?
      subject: -1,
      active: 0,           // index of the upright target
      left: EXAM.warmupThrows,
      total: EXAM.warmupThrows,
      scores: SUBJECTS.map(() => []),
      grades: SUBJECTS.map(() => null),
      holding: false,
      charging: false,
      charge: 0,
      reload: 0,
      timer: 0,
      next: null,
      exitArmed: 0,
      thrown: 0,
    };
    this.balls.clear();
    for (const t of this.room.targets) t.reset();
    this.room.targets[0].setActive(true);
    this._updateDispenser();
    this._refreshHud();
    this.ui.banner("SECRET EVENT FOUND", "UC2 — EXAM CENTER", "take a ball from the dispenser · E", "intro", 3.4);
  }

  _startSubject(i) {
    const s = this.session;
    s.phase = "exam";
    s.subject = i;
    s.left = s.total = EXAM.throwsPerSubject;
    this.room.targets.forEach((t, k) => t.setActive(k === i));
    s.active = i;
    const sub = SUBJECTS[i];
    this.ui.banner(`MODULE ${i + 1} / 6`, sub.id, `${sub.hint} · ${EXAM.throwsPerSubject} throws`, "", 2.2);
    audio.examDoor(this.room.targets[i].faceCenter(), true);
    if (!s.holding) s.reload = 0.6;
    this._updateDispenser();
    this._refreshHud();
  }

  _finishSubject(i) {
    const s = this.session;
    const grade = s.scores[i].reduce((a, b) => a + b, 0);
    s.grades[i] = grade;
    this.room.targets[i].setGrade(grade);
    const pass = isPass(grade);
    this.ui.banner(SUBJECTS[i].id, `${grade}/20 · ${pass ? "PASS" : "FAIL"}`, pass ? "module validated" : `${EXAM.passMark}/20 or below`, pass ? "pass" : "fail", 1.9);
    audio.subjectResult(pass);
    s.phase = "between";
    s.timer = 2.1;
    s.next = i + 1 < SUBJECTS.length ? () => this._startSubject(i + 1) : () => this._finishExam();
    this._refreshHud();
  }

  _finishExam() {
    const s = this.session;
    s.phase = "done";
    for (const t of this.room.targets) t.setActive(false);
    s.timer = 1.2;
    s.next = () => this._showResults();
    this.ui.banner("EXAM SUBMITTED", "Grading…", "the jury is deliberating", "", 1.3);
    this._refreshHud();
  }

  _showResults() {
    const s = this.session;
    const grades = s.grades;
    const total = grades.reduce((a, b) => a + b, 0);
    const passed = grades.filter(isPass).length;
    const validated = passed === SUBJECTS.length;
    const rec = Save.recordExam(grades, validated);
    s.next = null;
    this.game.showExamResults({ grades, total, passed, failed: SUBJECTS.length - passed, validated, best: rec.best, isBest: rec.isBest });
  }

  /** Results screen → "Retake exam": fresh session, back to the start spot. */
  retake() {
    this.startSession();
    this.resetPlayer();
  }

  // ==================================================================
  // per-tick (fixed 120 Hz, only while inside)
  // ==================================================================
  tick(dt, input) {
    const s = this.session;
    if (!s) return;
    const g = this.game;
    this.room.update(dt);
    this.balls.step(dt, this.room.ballColliders, this._hitTest, this._cb);

    const p = g.player.pos, o = this.room.origin;
    const dxD = p.x - (o.x + ROOM.dispenser[0]), dzD = p.z - (o.z + ROOM.dispenser[1]);
    const nearDispenser = dxD * dxD + dzD * dzD < 2.1 * 2.1;
    const dxE = p.x - (o.x + ROOM.exit[0]), dzE = p.z - (o.z + ROOM.exit[1]);
    const nearExit = dxE * dxE + dzE * dzE < 1.6 * 1.6;
    s.exitArmed = Math.max(0, s.exitArmed - dt);
    const canTake = (s.phase === "warmup" || s.phase === "exam") && !s.holding && s.left > 0 && !this.balls.pending;

    // ---- interact (E) ----
    if (input.consume("interact")) {
      if (nearExit) this._requestExit();
      else if (nearDispenser && canTake && !s.started) this._giveBall(true);
    }

    // ---- automatic reload after the first pick-up ----
    if (s.reload > 0) {
      s.reload -= dt;
      if (s.reload <= 0 && s.started && canTake) this._giveBall(false);
    }

    // ---- charge + throw (LMB) ----
    if (s.holding && this.balls.heldLift > 0.85) {
      if (input.consume("fire")) {
        s.charging = true;
        s.charge = 0;
      }
      if (s.charging) {
        if (input.held("fire")) s.charge = Math.min(1, s.charge + dt / EXAM.ball.chargeTime);
        else this._throw();
      }
    } else {
      input.consume("fire");
    }

    // ---- phase timers ----
    if (s.timer > 0) {
      s.timer -= dt;
      if (s.timer <= 0 && s.next) {
        const n = s.next;
        s.next = null;
        n();
      }
    }

    // ---- contextual prompt ----
    let prompt = null;
    if (nearExit) {
      const inProgress = s.started && s.phase !== "done";
      prompt = s.exitArmed > 0
        ? `<kbd>E</kbd> again to leave — <span class="warn">this exam attempt will be abandoned</span>`
        : `<kbd>E</kbd> ${inProgress ? "leave the exam center" : "back to the course"}`;
    } else if (!s.started && nearDispenser) {
      prompt = `<kbd>E</kbd> take a ball`;
    } else if (!s.started) {
      prompt = `find the <b>ball dispenser</b> by the glass line`;
    } else if (s.holding && !s.charging && s.thrown < 2) {
      prompt = `hold <kbd>LMB</kbd> to charge · release to throw`;
    }
    this.ui.prompt(prompt);
  }

  /** Cancel an in-progress charge (e.g. when pausing) so resuming doesn't fire accidentally. */
  cancelCharge() {
    if (this.session) {
      this.session.charging = false;
      this.session.charge = 0;
    }
  }

  _requestExit() {
    const s = this.session;
    if (s.phase === "done") return;
    const inProgress = s.started && s.phase !== "done";
    if (inProgress && s.exitArmed <= 0) {
      s.exitArmed = 3;
      audio.uiHover();
      return;
    }
    this.leave();
  }

  _giveBall(byHand) {
    const s = this.session;
    s.holding = true;
    s.started = true;
    s.reload = 0;
    this.balls.setHeld(true);
    audio.ballPickup();
    if (byHand) this.ui.banner("WARM-UP", "2 practice throws", "not graded · find your range on ALGEBRA", "", 2.4);
    this._updateDispenser();
    this._refreshHud();
  }

  _throw() {
    const s = this.session, g = this.game;
    const power = s.charge;
    this.balls.throw(g.camera, g.rig.forward, power, { phase: s.phase, subject: s.phase === "exam" ? s.subject : -1 });
    s.holding = false;
    s.charging = false;
    s.charge = 0;
    s.left--;
    s.thrown++;
    this.balls.setHeld(false);
    audio.ballThrow(power);
    this._updateDispenser();
    this._refreshHud();
  }

  /** Swept test of a ball segment against the upright target's face. */
  hitTest(p0, p1) {
    const s = this.session;
    const t = this.room.targets[s.active];
    if (!t || !t.active || t.raise < 0.9) return null;
    const c = t.faceCenter(), n = t.normal, br = EXAM.ball.radius;
    const d0 = this._v.copy(p0).sub(c).dot(n);
    const d1 = this._w.copy(p1).sub(c).dot(n);
    if (!(d0 > br && d1 <= br)) return null;
    const k = (d0 - br) / (d0 - d1);
    const q = this._v.copy(p1).sub(p0).multiplyScalar(k).add(p0); // ball centre at contact
    const rel = this._w.copy(q).sub(c);
    rel.addScaledVector(n, -rel.dot(n));
    const r = rel.length();
    const ring = ringScore(Math.max(0, r - br * 0.6)); // touching a line counts (like darts)
    if (!ring) return null;
    return { target: t, pts: ring.pts, ring, point: q.addScaledVector(n, -br).clone() };
  }

  onResolve(meta, hit, point) {
    const s = this.session;
    if (!s) return;
    const g = this.game;
    const pts = hit ? hit.pts : 0;
    const sub = SUBJECTS[meta.subject >= 0 ? meta.subject : 0];
    // feedback
    if (hit) {
      hit.target.hit(pts);
      audio.targetHit(point, pts);
      audio.scoreTicks(pts);
      g.particles.burst(point, { count: 10 + pts * 6, color: sub.color, intensity: 4 + pts, speed: 2.5 + pts * 0.8, gravity: 5, life: 0.7, spread: 0.8, dir: [hit.target.normal.x, 0.4, hit.target.normal.z] });
      if (pts >= 5) g.rig.addTrauma(0.12);
    } else {
      audio.examMiss();
    }
    const scr = this._project(point);
    const warm = meta.phase === "warmup";
    if (scr) {
      this.ui.pop(
        scr.x, scr.y,
        hit ? `+${pts}` : "MISS",
        warm ? "warm-up · not graded" : hit ? hit.ring.label : "0 pts",
        `${hit ? (pts >= 5 ? "bull" : "hit") : "miss"}${warm ? " warm" : ""}`,
      );
    }

    if (warm) {
      if (s.left <= 0) {
        s.phase = "between";
        s.timer = 1.5;
        s.next = () => this._startSubject(0);
        this.ui.banner("WARM-UP OVER", "The exam begins", "every throw counts from now on", "", 1.4);
      } else s.reload = EXAM.reloadDelay;
    } else if (meta.subject >= 0) {
      s.scores[meta.subject].push(pts);
      if (s.left <= 0) this._finishSubject(meta.subject);
      else s.reload = EXAM.reloadDelay;
    }
    this._refreshHud();
  }

  _project(p) {
    const v = this._v.copy(p).project(this.game.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  // ==================================================================
  // render rate (only while inside)
  // ==================================================================
  animate(dt) {
    if (!this.room) return;
    this.room.animate(dt);
    const s = this.session;
    this.balls.animateHeld(dt, this.game.player, s?.charging ? s.charge : 0);
    this.ui.charge(s?.charging ? s.charge : null);
    // dispenser balls idle-bob in their tube
    if (this._dispBalls) {
      this._dt = (this._dt || 0) + dt;
      this._dispBalls.forEach((m, i) => (m.rotation.y = this._dt * 0.6 + i));
    }
  }

  // ==================================================================
  // HUD + in-world displays (event driven, never per frame)
  // ==================================================================
  _buildDispenserBalls() {
    const [dx, dz] = ROOM.dispenser;
    this._dispBalls = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(this.balls.geo, this.balls.mat);
      m.position.set(dx, 1.08 + i * 0.225, dz);
      this.room.group.add(m);
      this._dispBalls.push(m);
    }
  }

  _updateDispenser() {
    const s = this.session;
    const inTube = Math.max(0, Math.min(4, s.left - (s.holding ? 1 : 0)));
    this._dispBalls.forEach((m, i) => (m.visible = i < inTube));
  }

  _refreshHud() {
    const s = this.session;
    const ui = this.ui;
    ui.setList(s.grades, s.phase === "exam" || (s.phase === "between" && s.subject >= 0 && s.grades[s.subject] == null) ? s.subject : -1);
    let status = "";
    if (s.phase === "warmup") {
      ui.setNow("WARM-UP", s.started ? "practice on ALGEBRA · not graded" : "take a ball at the dispenser (E)");
      ui.setPips(s.total, s.left);
      ui.setGradeLine(`<span class="dim">grades start after the warm-up</span>`);
      status = s.started ? "WARM-UP · practice throws (not graded)" : "WAITING FOR CANDIDATE…";
    } else if (s.phase === "exam" || (s.phase === "between" && s.subject >= 0)) {
      const i = s.subject, sub = SUBJECTS[i];
      const live = s.scores[i].reduce((a, b) => a + b, 0);
      ui.setNow(`${sub.id}  ·  module ${i + 1}/6`, sub.hint);
      ui.setPips(s.total, s.left);
      const need = EXAM.passMark + 1 - live;
      const maxReach = live + s.left * 5;
      let line, cls = "";
      if (s.grades[i] != null) {
        line = `final <b>${s.grades[i]}/20</b> · ${isPass(s.grades[i]) ? "PASS" : "FAIL"}`;
        cls = isPass(s.grades[i]) ? "ok" : "ko";
      } else if (need <= 0) {
        line = `<b>${live}/20</b> · PASS secured`;
        cls = "ok";
      } else if (maxReach <= EXAM.passMark) {
        line = `<b>${live}/20</b> · can't reach ${EXAM.passMark + 1} anymore`;
        cls = "ko";
      } else line = `<b>${live}/20</b> · need ${need} more to pass`;
      ui.setGradeLine(line, cls);
      status = s.grades[i] != null
        ? `${sub.id}: ${s.grades[i]}/20 — ${isPass(s.grades[i]) ? "PASS" : "FAIL"}`
        : `NOW: ${sub.id} · throw ${s.total - s.left + (s.holding ? 1 : 0)}/${s.total} · ${live} pts`;
    } else if (s.phase === "between") {
      ui.setNow("GET READY", "the exam begins");
      ui.setPips(EXAM.throwsPerSubject, EXAM.throwsPerSubject);
      status = "EXAM STARTING…";
    } else {
      ui.setNow("EXAM SUBMITTED", "grading in progress");
      ui.setPips(EXAM.throwsPerSubject, 0);
      status = "GRADING…";
    }
    const liveGrade = s.subject >= 0 ? s.scores[s.subject].reduce((a, b) => a + b, 0) : 0;
    this.room.updateScreen({
      status,
      statusColor: s.phase === "done" ? "#ff8bff" : "#8f9bff",
      subjects: SUBJECTS,
      grades: s.grades,
      active: s.phase === "exam" ? s.subject : -1,
      liveGrade,
    });
  }
}
