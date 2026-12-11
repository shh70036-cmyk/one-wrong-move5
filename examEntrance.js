// =====================================================================
// exam/examEntrance.js — the hidden "UC2 — EXAM CENTER" doorway.
//
// Built ONCE and re-placed in every stage (each level file has an
// `exam: { pos, yaw, pad }` entry). In most runs it doesn't exist at all
// (hidden, colliders off). When it appears: a dark monolith with an LED
// dot-matrix sign, blue/violet light strips, chevrons on the floor and
// a door that slides open as you approach. Step into the doorway → the
// exam room.
//
// Local frame: the door faces +Z, the floor is y = 0, the body sits
// behind the door plane (z ∈ [-1, 0]). Yaw must be a multiple of 90°.
// =====================================================================
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Collider, Trigger } from "../physics.js";
import { M, neonFloorMaterial } from "../materials.js";
import { BRAND } from "../config.js";
import { ledSignTexture, portalTexture, chevronTexture } from "./examTextures.js";

const W = 4.4;      // monolith width
const HB = 5.0;     // body height
const DW = 2.2;     // door opening width
const DH = 3.1;     // door opening height
const D = 1.0;      // body depth
const RECESS = 0.7; // doorway depth before the back plate

/** Rotate a local box (yaw multiple of 90°) into a world AABB. */
function worldBox(origin, yaw, cx, cy, cz, hx, hy, hz) {
  const s = Math.round(Math.sin(yaw)), c = Math.round(Math.cos(yaw));
  const wx = origin.x + cx * c + cz * s;
  const wz = origin.z - cx * s + cz * c;
  const swap = Math.abs(s) === 1;
  return { center: [wx, origin.y + cy, wz], half: swap ? [hz, hy, hx] : [hx, hy, hz] };
}

export class ExamEntrance {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "uc2-entrance";
    this.group.visible = false;
    scene.add(this.group);
    // The light lives OUTSIDE the toggled group and is only dimmed to 0
    // when hidden: the scene's light count never changes, so showing the
    // door never triggers a shader recompile (no hitch).
    this.light = new THREE.PointLight(0x6a5cff, 0, 10, 2);
    scene.add(this.light);

    this.available = false;
    this.locked = false;     // exam already submitted this run
    this.open = 0;           // door 0 closed → 1 open
    this.def = null;
    this.level = null;
    this.colliders = [];
    this.doorCollider = null;
    this.pad = null;
    this.loop = null;
    this.onEnter = null;     // set by the controller
    this._t = 0;
    this._opening = false;
    this._v = new THREE.Vector3();
    this.build();
  }

  build() {
    const g = this.group;
    // shared materials for the entrance (kept for the whole session)
    const body = new THREE.MeshStandardMaterial({ color: 0x15151f, metalness: 0.8, roughness: 0.34, map: M.textures.metal });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x1a1230, metalness: 0.75, roughness: 0.3, emissive: BRAND.secondary, emissiveIntensity: 0.06 });
    this.blueLed = new THREE.MeshStandardMaterial({ color: 0x4a5cff, emissive: 0x3d4dff, emissiveIntensity: 2.2, roughness: 0.4 });
    this.violetLed = new THREE.MeshStandardMaterial({ color: BRAND.secondary, emissive: BRAND.secondary, emissiveIntensity: 1.8, roughness: 0.4 });
    this.statusMat = new THREE.MeshStandardMaterial({ color: 0x4a5cff, emissive: 0x4a5cff, emissiveIntensity: 3 });
    this.signMat = new THREE.MeshBasicMaterial({ map: ledSignTexture("UC2 — EXAM CENTER"), toneMapped: false });
    this.portalMat = new THREE.MeshBasicMaterial({ map: portalTexture(), toneMapped: false });
    this.chevMat = new THREE.MeshStandardMaterial({ color: 0x0c0c16, emissive: 0x4a5cff, emissiveMap: chevronTexture(), emissiveIntensity: 1.4, roughness: 0.5, metalness: 0.5 });
    this.mats = [body, doorMat, this.blueLed, this.violetLed, this.statusMat, this.signMat, this.portalMat, this.chevMat];

    const add = (geo, mat, x, y, z, cast = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    const pw = (W - DW) / 2;
    // monolith: two pillars + lintel + recess back plate
    add(new RoundedBoxGeometry(pw, HB, D, 2, 0.06), body, -(DW / 2 + pw / 2), HB / 2, -D / 2, true);
    add(new RoundedBoxGeometry(pw, HB, D, 2, 0.06), body, DW / 2 + pw / 2, HB / 2, -D / 2, true);
    add(new THREE.BoxGeometry(DW, HB - DH, D), body, 0, DH + (HB - DH) / 2, -D / 2, true);
    add(new THREE.BoxGeometry(DW, DH, D - RECESS), body, 0, DH / 2, -RECESS - (D - RECESS) / 2);
    // glowing corridor seen through the open door
    const portal = add(new THREE.PlaneGeometry(DW - 0.04, DH - 0.02), this.portalMat, 0, DH / 2, -RECESS + 0.005);
    portal.receiveShadow = false;
    // recess side liners (violet) so the doorway reads as deep
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, DH, RECESS), this.violetLed, s * (DW / 2 - 0.02), DH / 2, -RECESS / 2);

    // LED strips: door frame (blue) + outer edges (violet) + base line
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.06, DH, 0.06), this.blueLed, s * (DW / 2 + 0.03), DH / 2, 0.03);
      add(new THREE.BoxGeometry(0.05, HB - 0.3, 0.05), this.violetLed, s * (W / 2 - 0.06), HB / 2, 0.02);
    }
    add(new THREE.BoxGeometry(DW + 0.12, 0.06, 0.06), this.blueLed, 0, DH + 0.03, 0.03);
    add(new THREE.BoxGeometry(W - 0.1, 0.04, 0.05), this.violetLed, 0, 0.06, 0.02);

    // sliding door halves
    this.doors = [];
    for (const s of [-1, 1]) {
      const door = add(new THREE.BoxGeometry(DW / 2, DH, 0.1), doorMat, s * DW / 4, DH / 2, -0.08, true);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.03, DH * 0.86, 0.11), this.blueLed);
      seam.position.x = -s * (DW / 4 - 0.03);
      door.add(seam);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(DW / 2 - 0.2, 0.03, 0.11), this.violetLed);
      bar.position.y = 0.35;
      door.add(bar);
      this.doors.push({ s, door });
    }
    // status light (blue = open, magenta = sealed)
    add(new THREE.BoxGeometry(0.1, 0.34, 0.06), this.statusMat, DW / 2 + 0.36, 1.45, 0.03);

    // the LED sign on a bracket above
    add(new THREE.BoxGeometry(4.7, 1.0, 0.36), body, 0, HB + 0.62, -0.25, true);
    add(new THREE.PlaneGeometry(4.5, 4.5 * (384 / 2048)), this.signMat, 0, HB + 0.62, -0.065);
    add(new THREE.BoxGeometry(4.7, 0.04, 0.4), this.blueLed, 0, HB + 0.1, -0.25);

    // chevron threshold plate guiding the eye into the doorway
    const chev = add(new THREE.PlaneGeometry(DW, 1.6), this.chevMat, 0, 0.012, 0.85);
    chev.rotation.x = -Math.PI / 2;
  }

  /** Place the entrance in a freshly built level (or hide it if the level has none). */
  attach(level) {
    this.stopLoop();
    this.level = level;
    this.def = level.def.exam || null;
    this.colliders = [];
    this.doorCollider = null;
    if (this.pad) {
      this.pad.geometry.dispose();
      this.pad.userData.edgeGeo?.dispose();
      this.pad.removeFromParent();
      this.pad = null;
    }
    this.available = false;
    this.locked = false;
    this.open = 0;
    this._opening = false;
    if (!this.def) {
      this._apply();
      return;
    }
    const d = this.def;
    const o = (this.origin = new THREE.Vector3().fromArray(d.pos));
    const yaw = (this.yaw = d.yaw || 0);
    this.group.position.copy(o);
    this.group.rotation.set(0, yaw, 0);
    this.facing = new THREE.Vector3(Math.round(Math.sin(yaw)), 0, Math.round(Math.cos(yaw)));
    this.light.position.copy(o).addScaledVector(this.facing, 1.6).y += 2.6;

    const add = (cx, cy, cz, hx, hy, hz) => {
      const b = worldBox(o, yaw, cx, cy, cz, hx, hy, hz);
      const c = level.world.addCollider(new Collider({ shape: "box", center: b.center, half: b.half, surface: "metal" }));
      c.enabled = false;
      this.colliders.push(c);
      return c;
    };
    const pw = (W - DW) / 2;
    add(-(DW / 2 + pw / 2), HB / 2, -D / 2, pw / 2, HB / 2, D / 2);
    add(DW / 2 + pw / 2, HB / 2, -D / 2, pw / 2, HB / 2, D / 2);
    add(0, DH + (HB - DH) / 2, -D / 2, DW / 2, (HB - DH) / 2, D / 2);
    add(0, DH / 2, -RECESS - (D - RECESS) / 2, DW / 2, DH / 2, (D - RECESS) / 2);
    this.doorCollider = add(0, DH / 2, -0.08, DW / 2, DH / 2, 0.08);

    // optional annex floor (for stages where the door sits off the path)
    if (d.pad) {
      const [pw2, pd, ox, oz] = d.pad; // width (local x), depth (local z), local offset of its centre
      const geo = new RoundedBoxGeometry(pw2, 1, pd, 2, 0.08);
      const top = neonFloorMaterial(pw2, pd, 0x5a4dff); // UVs are in the pad's local axes
      const mats = [M.platformSide, M.platformSide, top, M.platformSide, M.platformSide, M.platformSide];
      this.pad = new THREE.Mesh(geo, mats);
      this.pad.receiveShadow = true;
      this.pad.castShadow = true;
      this.pad.position.set(ox, -0.5, oz);
      this.group.add(this.pad);
      add(ox, -0.5, oz, pw2 / 2, 0.5, pd / 2);
      // magenta = "you can fall here" (the game's danger language) on the open sides
      const edgeGeo = new THREE.BoxGeometry(0.08, 0.06, pd * 0.98);
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(edgeGeo, M.dangerGlow);
        e.position.set(s * (pw2 / 2 - 0.02), -0.02, 0);
        this.pad.add(e);
      }
      this.pad.userData.edgeGeo = edgeGeo;
    }

    const tb = worldBox(o, yaw, 0, 1.0, -0.42, DW / 2 - 0.15, 1.0, 0.2);
    this.trigger = level.world.addTrigger(new Trigger(tb.center, tb.half, () => {
      if (this.available && !this.locked && this.open > 0.6 && this.onEnter) this.onEnter();
    }));
    this._apply();
  }

  /** Show / hide for this run. */
  setAvailable(v) {
    this.available = !!(v && this.def);
    this.locked = false;
    this.open = 0;
    this._opening = false;
    this._apply();
  }

  setLocked(v) {
    this.locked = v;
    if (v) {
      this._opening = false;
      this.open = 0;
    }
    this._apply();
  }

  _apply() {
    const on = this.available;
    this.group.visible = on;
    this.light.intensity = on ? 9 : 0;
    for (const c of this.colliders) c.enabled = on;
    if (this.doorCollider) this.doorCollider.enabled = on && this.locked;
    this.statusMat.color.set(this.locked ? BRAND.accent : 0x4a5cff);
    this.statusMat.emissive.set(this.locked ? BRAND.accent : 0x4a5cff);
    if (!on) this.stopLoop();
    this._place();
  }

  /** Hide while the player is inside the room (the level is hidden too). */
  setVisible(v) {
    this.group.visible = v && this.available;
    this.light.intensity = this.group.visible ? 9 : 0;
  }

  _place() {
    for (const { s, door } of this.doors) door.position.x = s * (DW / 4 + this.open * (DW / 2 - 0.06));
  }

  /** Physics-rate: open on approach + positional hum so it can be found by ear. */
  update(dt, ctx) {
    if (!this.available || !ctx) return;
    const p = ctx.player.pos;
    const front = this._v.copy(this.origin).addScaledVector(this.facing, 0.6);
    const dist = front.distanceTo(p);
    const want = !this.locked && dist < 5.5 ? 1 : 0;
    if (want && !this._opening) {
      this._opening = true;
      ctx.audio.examDoor(front, true);
    } else if (!want && this._opening && (this.locked || (this.open > 0.95 && dist > 7))) {
      this._opening = false;
      ctx.audio.examDoor(front, false);
    }
    const target = this._opening ? 1 : 0;
    this.open += Math.sign(target - this.open) * Math.min(Math.abs(target - this.open), dt / 0.9);
    this._place();

    if (dist < 24 && !this.loop && !this.locked) this.loop = ctx.audio.loop("exam", front);
    else if ((dist > 28 || this.locked) && this.loop) this.stopLoop();
  }

  /** Render-rate: gentle LED breathing + a brief flicker when the door moves. */
  animate(dt) {
    if (!this.group.visible) return;
    this._t += dt;
    const breathe = 0.85 + 0.15 * Math.sin(this._t * 2.1);
    const flick = this.open > 0.05 && this.open < 0.95 ? 0.75 + 0.25 * Math.sin(this._t * 60) : 1;
    this.signMat.color.setScalar(1.7 * breathe * flick);
    this.blueLed.emissiveIntensity = 1.6 + 0.9 * this.open;
    this.portalMat.color.setScalar(0.35 + 0.95 * this.open);
    this.chevMat.emissiveIntensity = 0.6 + 0.8 * (0.5 + 0.5 * Math.sin(this._t * 3 - 1));
    this.light.intensity = (5 + 9 * this.open) * breathe;
  }

  /** Player position + yaw just outside the door, facing away from it. */
  exitSpot() {
    const p = this.origin.clone().addScaledVector(this.facing, 1.7);
    return { pos: p, yaw: this.yaw + Math.PI };
  }

  stopLoop() {
    if (this.loop) {
      this.loop.stop();
      this.loop = null;
    }
  }
}
