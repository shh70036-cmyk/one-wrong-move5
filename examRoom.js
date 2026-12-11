// =====================================================================
// exam/examRoom.js — the UC2 exam hall (geometry, lights, colliders).
//
// Built lazily the first time the player discovers the door (behind the
// fade-to-black), then kept for the session and re-used.
// Static architecture is MERGED per material (a handful of draw calls
// for walls, floors, desks, LED strips…). Only things that move or
// change (targets, dispenser balls, screens) are separate meshes.
//
// Room space: player spawns at (0,0,0) facing -Z. Exit door behind
// (z = +2). Throwing zone z ∈ [2, -9.4], glass exam line at z = -9.4,
// target hall beyond, big results screen on the back wall (z = -31).
// =====================================================================
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { World, Collider } from "../physics.js";
import { M, logoTexture, signTexture, wallPanelMaterial, neonFloorMaterial } from "../materials.js";
import { BRAND } from "../config.js";
import { EXAM, SUBJECTS } from "./examConfig.js";
import { ExamTarget } from "./examTargets.js";
import { ledSignTexture, drawExamScreen } from "./examTextures.js";

export const ROOM = {
  x0: -9, x1: 9, zFront: 2, zBack: -31, height: 7, line: -9.4,
  spawn: [0, 0, -1.3],
  dispenser: [2.3, -8.3],   // x, z
  exit: [0, 1.0],           // x, z (in front of the exit door)
  aimFrom: [0, -8.6],       // targets turn their face toward this spot
};

/** Collects transformed geometry per material, then merges each bucket into one mesh. */
class Batcher {
  constructor() {
    this.buckets = new Map();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3(1, 1, 1);
    this._p = new THREE.Vector3();
  }

  add(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (g.groups.length) g.clearGroups();
    this._q.setFromEuler(this._e.set(rx, ry, rz));
    g.applyMatrix4(this._m.compose(this._p.set(x, y, z), this._q, this._s));
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
    geo.dispose();
  }

  build(parent, { castShadow = false } = {}) {
    const meshes = [];
    for (const [mat, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = castShadow;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

export class ExamRoom {
  constructor(scene) {
    this.origin = new THREE.Vector3().fromArray(EXAM.origin);
    this.group = new THREE.Group();
    this.group.name = "uc2-room";
    this.group.position.copy(this.origin);
    this.group.visible = false;
    scene.add(this.group);
    this.world = new World();
    this.world.killY = this.origin.y - 20;
    this.ballColliders = []; // colliders balls bounce on (player-only walls excluded)
    this.disposables = [];
    this._t = 0;
    this.build();
  }

  // ------------------------------------------------------------------
  build() {
    const o = this.origin;
    const { x0, x1, zFront, zBack, height: H, line } = ROOM;
    const W = x1 - x0, L = zFront - zBack;

    // ---------- materials ----------
    const own = (m) => {
      m.userData.shared = true;
      this.disposables.push(m);
      return m;
    };
    const ledBlue = own(new THREE.MeshStandardMaterial({ color: 0x4a5cff, emissive: 0x3d4dff, emissiveIntensity: 1.8, roughness: 0.4 }));
    const ledViolet = own(new THREE.MeshStandardMaterial({ color: BRAND.secondary, emissive: BRAND.secondary, emissiveIntensity: 1.5, roughness: 0.4 }));
    const ledMagenta = own(new THREE.MeshStandardMaterial({ color: BRAND.accent, emissive: BRAND.accent, emissiveIntensity: 1.1, roughness: 0.4 }));
    const ceilLed = own(new THREE.MeshStandardMaterial({ color: 0x9aa2d8, emissive: 0xb8c0ff, emissiveIntensity: 0.42 }));
    const deskMat = own(new THREE.MeshStandardMaterial({ color: 0x1b1c29, metalness: 0.55, roughness: 0.42 }));
    const bezelMat = own(new THREE.MeshStandardMaterial({ color: 0x0e0e16, metalness: 0.6, roughness: 0.35 }));
    const floorA = own(neonFloorMaterial(W, zFront - line, 0x3d4dff).clone());
    floorA.emissiveIntensity = 0.75;
    floorA.roughness = 0.42; // softer reflections: no hard glare streaks
    const floorB = own(neonFloorMaterial(W, line - zBack, 0x5a2bd6).clone());
    floorB.emissiveIntensity = 0.45;
    floorB.roughness = 0.45;
    floorB.color = new THREE.Color(0x9a96b8);
    const sideWall = wallPanelMaterial(L, H, 0x6a74ff);
    const endWall = wallPanelMaterial(W, H, 0x6a74ff);
    this.glassMat = own(new THREE.MeshStandardMaterial({
      color: 0x9aa4ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide,
    }));

    const B = new Batcher();
    const solid = (cx, cy, cz, hx, hy, hz, { ball = true, player = true } = {}) => {
      const c = new Collider({ shape: "box", center: [o.x + cx, o.y + cy, o.z + cz], half: [hx, hy, hz], surface: "metal" });
      if (player) this.world.addCollider(c);
      if (ball) this.ballColliders.push(c);
      return c;
    };

    // ---------- shell ----------
    B.add(new THREE.BoxGeometry(W, 0.2, zFront - line), floorA, 0, -0.1, (zFront + line) / 2);
    B.add(new THREE.BoxGeometry(W, 0.2, line - zBack), floorB, 0, -0.1, (line + zBack) / 2);
    solid(0, -0.5, (zFront + zBack) / 2, W / 2 + 1, 0.5, L / 2 + 1);
    B.add(new THREE.PlaneGeometry(W, L), M.platformSide, 0, H, (zFront + zBack) / 2, Math.PI / 2);
    solid(0, H + 0.5, (zFront + zBack) / 2, W / 2 + 1, 0.5, L / 2 + 1);
    // walls (inner faces) + thick colliders
    B.add(new THREE.PlaneGeometry(L, H), sideWall, x0, H / 2, (zFront + zBack) / 2, 0, Math.PI / 2);
    B.add(new THREE.PlaneGeometry(L, H), sideWall, x1, H / 2, (zFront + zBack) / 2, 0, -Math.PI / 2);
    B.add(new THREE.PlaneGeometry(W, H), endWall, 0, H / 2, zBack, 0, 0);
    B.add(new THREE.PlaneGeometry(W, H), endWall, 0, H / 2, zFront, 0, Math.PI);
    solid(x0 - 0.5, H / 2, (zFront + zBack) / 2, 0.5, H / 2 + 1, L / 2 + 1);
    solid(x1 + 0.5, H / 2, (zFront + zBack) / 2, 0.5, H / 2 + 1, L / 2 + 1);
    solid(0, H / 2, zBack - 0.5, W / 2 + 1, H / 2 + 1, 0.5);
    solid(0, H / 2, zFront + 0.5, W / 2 + 1, H / 2 + 1, 0.5);

    // ---------- light architecture ----------
    // floor + ceiling lines along the side walls
    for (const x of [x0 + 0.04, x1 - 0.04]) {
      B.add(new THREE.BoxGeometry(0.06, 0.06, L), ledBlue, x, 0.05, (zFront + zBack) / 2);
      B.add(new THREE.BoxGeometry(0.06, 0.06, L), ledViolet, x, H - 0.2, (zFront + zBack) / 2);
    }
    B.add(new THREE.BoxGeometry(W, 0.06, 0.06), ledViolet, 0, H - 0.2, zBack + 0.04);
    B.add(new THREE.BoxGeometry(W, 0.06, 0.06), ledBlue, 0, 0.05, zBack + 0.04);
    // pilasters with vertical LED blades in the target hall (blue → violet rhythm)
    // (kept clear of the logo banners centred at z = -19.5)
    [-11.6, -15.0, -24.0, -27.6].forEach((z, i) => {
      for (const s of [-1, 1]) {
        const x = s > 0 ? x1 - 0.18 : x0 + 0.18;
        B.add(new RoundedBoxGeometry(0.36, H, 0.6, 2, 0.04), M.metalDark, x, H / 2, z);
        B.add(new THREE.BoxGeometry(0.04, H - 1.2, 0.08), i % 2 ? ledViolet : ledBlue, x - s * 0.19, H / 2, z);
      }
    });
    // ceiling light bars (soft, not neon-y) + one cross bar per zone
    // recessed in a dark channel so they read as fixtures, not neon tubes
    for (const x of [-5, 5]) {
      B.add(new THREE.BoxGeometry(0.5, 0.08, L - 4), M.metalDark, x, H - 0.04, (zFront + zBack) / 2);
      B.add(new THREE.BoxGeometry(0.16, 0.04, L - 4.4), ceilLed, x, H - 0.09, (zFront + zBack) / 2);
    }
    // subtle magenta accents: a thin baseline under the big screen + target-hall door posts
    B.add(new THREE.BoxGeometry(8.6, 0.04, 0.04), ledMagenta, 0, 3.28, zBack + 0.12);

    // ---------- exam line: glowing floor strip + glass balustrade ----------
    B.add(new THREE.BoxGeometry(W - 0.4, 0.02, 0.14), ledBlue, 0, 0.012, line + 0.2);
    for (let x = x0 + 0.6; x <= x1 - 0.5; x += 2.95) {
      B.add(new THREE.BoxGeometry(0.07, 1.1, 0.07), M.metalMid, x, 0.55, line);
    }
    B.add(new THREE.BoxGeometry(W - 0.6, 0.05, 0.08), ledBlue, 0, 1.12, line);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.6, 1.05), this.glassMat);
    glass.position.set(0, 0.56, line);
    glass.renderOrder = 2;
    this.group.add(glass);
    solid(0, 0.55, line, W / 2, 0.55, 0.05, { player: false });                   // balls bounce off the glass
    solid(0, H / 2, line - 0.05, W / 2, H / 2, 0.15, { ball: false });            // player can't cross the line

    // ---------- exam desks with monitors (environmental storytelling) ----------
    const codeLines = [
      ["// exam.c — no phones.", "int grade = 0;", "while (!passed) study();"],
      ["// sys2: fork() carefully", "pid_t p = fork();", "// zombie = -2 pts"],
      ["// analyse.tex", "lim x→∞ f(x) = ?", "// show your work"],
      ["// algo.py", "def sort(a):", "  return quick(a)"],
      ["// poo.java", "class Student {", "  void pass() {}"],
      ["// gl.uml", "[Exam]--<>[Module]", "// deadline: now"],
    ];
    this.screenMats = codeLines.map((lines) => {
      const { texture } = signTexture(lines, { width: 768 });
      const m = own(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
      m.color.setScalar(0.75);
      return m;
    });
    let di = 0;
    for (const s of [-1, 1]) {
      for (const z of [-1.6, -4.4, -7.2]) {
        const x = s * 7.75;
        B.add(new THREE.BoxGeometry(0.95, 0.05, 1.7), deskMat, x, 0.76, z);
        B.add(new THREE.BoxGeometry(0.9, 0.74, 0.05), deskMat, x, 0.37, z - 0.8);
        B.add(new THREE.BoxGeometry(0.9, 0.74, 0.05), deskMat, x, 0.37, z + 0.8);
        B.add(new THREE.BoxGeometry(0.04, 0.03, 1.6), ledBlue, x - s * 0.47, 0.76, z);
        // monitor facing the aisle
        B.add(new THREE.BoxGeometry(0.06, 0.52, 0.86), bezelMat, x + s * 0.18, 1.12, z);
        B.add(new THREE.BoxGeometry(0.04, 0.3, 0.06), bezelMat, x + s * 0.2, 0.9, z);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.44), this.screenMats[di++ % this.screenMats.length]);
        scr.position.set(x + s * 0.145, 1.12, z);
        scr.rotation.y = -s * Math.PI / 2;
        scr.matrixAutoUpdate = false;
        scr.updateMatrix();
        this.group.add(scr);
        solid(x, 0.55, z, 0.5, 0.55, 0.88);
      }
    }

    // ---------- exit door (front wall) ----------
    B.add(new THREE.BoxGeometry(2.3, 3.0, 0.12), bezelMat, 0, 1.5, zFront - 0.06);
    for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(0.06, 3.0, 0.06), ledBlue, s * 1.18, 1.5, zFront - 0.1);
    B.add(new THREE.BoxGeometry(2.42, 0.06, 0.06), ledBlue, 0, 3.03, zFront - 0.1);
    B.add(new THREE.BoxGeometry(0.03, 2.6, 0.13), ledViolet, 0, 1.4, zFront - 0.07);
    const exitSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.6 * (384 / 2048)),
      own(new THREE.MeshBasicMaterial({ map: ledSignTexture("EXIT · BACK TO THE COURSE", { icon: false }), toneMapped: false })),
    );
    exitSign.material.color.setScalar(1.1);
    exitSign.position.set(0, 3.55, zFront - 0.05);
    exitSign.rotation.y = Math.PI;
    this.group.add(exitSign);

    // ---------- branding + rules ----------
    const logoMat = own(new THREE.MeshStandardMaterial({ map: logoTexture("dark"), emissive: 0xffffff, roughness: 0.6 }));
    logoMat.emissiveMap = logoMat.map;
    logoMat.emissiveIntensity = 0.55;
    for (const s of [-1, 1]) {
      const bw = 6.4, bh = bw * (640 / 2048);
      B.add(new RoundedBoxGeometry(bw + 0.4, bh + 0.4, 0.2, 2, 0.06), M.metalDark, s * (x1 - 0.12), 4.7, -19.5, 0, -s * Math.PI / 2);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), logoMat);
      banner.position.set(s * (x1 - 0.235), 4.7, -19.5);
      banner.rotation.y = -s * Math.PI / 2;
      this.group.add(banner);
    }
    const rules = signTexture(
      [
        "// 6 modules · 4 throws each · /20",
        "rings  5 · 4 · 3 · 2   miss = 0",
        "PASS   grade > 10",
        "SEMESTER  all six > 10",
        "",
        "E          take_ball()",
        "hold LMB   charge()",
        "release    throw()",
      ],
      { width: 1024, title: "uc2_exam_rules.md" },
    );
    const rulesMat = own(new THREE.MeshBasicMaterial({ map: rules.texture, toneMapped: false }));
    rulesMat.color.setScalar(0.9);
    const rw = 2.9;
    const rulesMesh = new THREE.Mesh(new THREE.PlaneGeometry(rw, rw / rules.aspect), rulesMat);
    rulesMesh.position.set(x0 + 0.03, 2.75, -3.0);
    rulesMesh.rotation.y = Math.PI / 2;
    this.group.add(rulesMesh);

    // ---------- the big screen ----------
    this.screenCanvas = document.createElement("canvas");
    this.screenCanvas.width = 1024;
    this.screenCanvas.height = 420;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.anisotropy = 8;
    const screenMat = own(new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false }));
    screenMat.color.setScalar(0.95);
    B.add(new RoundedBoxGeometry(8.5, 3.7, 0.24, 2, 0.06), M.metalDark, 0, 5.1, zBack + 0.12);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(8.1, 8.1 * (420 / 1024)), screenMat);
    screen.position.set(0, 5.1, zBack + 0.25);
    this.group.add(screen);

    // ---------- ball dispenser ----------
    const [dx, dz] = ROOM.dispenser;
    B.add(new THREE.CylinderGeometry(0.34, 0.46, 0.95, 28), M.metalDark, dx, 0.475, dz);
    B.add(new THREE.TorusGeometry(0.36, 0.025, 6, 40), ledBlue, dx, 0.95, dz, Math.PI / 2);
    B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 24), M.metalMid, dx, 1.93, dz);
    B.add(new THREE.TorusGeometry(0.205, 0.018, 6, 32), ledViolet, dx, 1.9, dz, Math.PI / 2);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.95, 24, 1, true), this.glassMat);
    tube.position.set(dx, 1.43, dz);
    tube.renderOrder = 2;
    this.group.add(tube);
    solid(dx, 0.97, dz, 0.42, 0.97, 0.42);
    this.dispenserPos = new THREE.Vector3(o.x + dx, o.y + 1.2, o.z + dz);

    // ---------- floor rails that show each moving target's path ----------
    for (const s of SUBJECTS) {
      if (!s.motion || s.motion.type === "bob") continue;
      const len = s.motion.amp * 2 + 0.9;
      B.add(new THREE.BoxGeometry(len, 0.03, 0.18), bezelMat, s.pos[0], 0.015, s.pos[2]);
      B.add(new THREE.BoxGeometry(len, 0.035, 0.035), ledViolet, s.pos[0], 0.03, s.pos[2] + 0.1);
    }

    this.staticMeshes = B.build(this.group);

    // ---------- lights (fixed count: no shader recompiles while inside) ----------
    this.lightA = new THREE.PointLight(0xbfc6ff, 12, 16, 2);
    this.lightA.position.set(0, 5.6, -3.5);
    this.lightB = new THREE.PointLight(0x8a72ff, 22, 24, 2);
    this.lightB.position.set(0, 5.3, -21);
    this.group.add(this.lightA, this.lightB);

    // ---------- targets ----------
    this.targets = SUBJECTS.map((s, i) => {
      const t = new ExamTarget(s, i, o, ROOM.aimFrom);
      this.group.add(t.group);
      return t;
    });
  }

  /** Dispenser ball meshes are owned by the controller (it knows the counts). */
  get spawnWorld() {
    return new THREE.Vector3(this.origin.x + ROOM.spawn[0], this.origin.y + ROOM.spawn[1], this.origin.z + ROOM.spawn[2]);
  }

  toWorld(x, y, z, out = new THREE.Vector3()) {
    return out.set(this.origin.x + x, this.origin.y + y, this.origin.z + z);
  }

  updateScreen(state) {
    drawExamScreen(this.screenCanvas, state);
    this.screenTex.needsUpdate = true;
  }

  update(dt) {
    for (const t of this.targets) t.update(dt);
  }

  animate(dt) {
    this._t += dt;
    for (const t of this.targets) t.animate(dt, this._t);
  }

  setLowQuality(low) {
    for (const t of this.targets) t.setShadows(!low);
  }
}
