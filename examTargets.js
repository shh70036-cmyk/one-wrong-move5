// =====================================================================
// exam/examTargets.js — one physical target per university module.
//
// Anatomy: floor foot → pole → hinge → disc (scoring rings) + LED ring,
// with a placard (module name, glyph, grade) on the pole. Only the
// ACTIVE module stands upright; the others are folded back and dimmed,
// so there's never doubt about what you're aiming at.
// Motion is a pure function of the subject's own clock (deterministic).
// =====================================================================
import * as THREE from "three";
import { M } from "../materials.js";
import { EXAM } from "./examConfig.js";
import { targetFaceTexture, placardCanvas, drawPlacard } from "./examTextures.js";

const R = EXAM.targetRadius;
let shared = null;

function sharedParts() {
  if (shared) return shared;
  const disc = new THREE.CylinderGeometry(R, R, 0.12, 56, 1);
  disc.rotateX(Math.PI / 2); // cap faces +Z (toward the player)
  const ring = new THREE.TorusGeometry(R + 0.05, 0.035, 8, 72);
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 1, 12);
  pole.translate(0, 0.5, 0); // base at y = 0, scale.y = height
  const foot = new THREE.CylinderGeometry(0.38, 0.48, 0.12, 24);
  foot.translate(0, 0.06, 0);
  const placard = new THREE.PlaneGeometry(1.7, 0.425);
  const backing = new THREE.BoxGeometry(1.78, 0.48, 0.05);
  const hingeBox = new THREE.BoxGeometry(0.5, 0.12, 0.16);
  shared = { disc, ring, pole, foot, placard, backing, hingeBox };
  return shared;
}

export class ExamTarget {
  /**
   * @param subject  entry of SUBJECTS
   * @param index    0..5
   * @param origin   world position of the room (Vector3)
   * @param aimFrom  [x, z] room-space spot the face turns toward
   */
  constructor(subject, index, origin, aimFrom) {
    const P = sharedParts();
    this.subject = subject;
    this.index = index;
    this.base = new THREE.Vector3(subject.pos[0], 0, subject.pos[2]);
    this.height = subject.pos[1];
    this.yaw = Math.atan2(aimFrom[0] - this.base.x, aimFrom[1] - this.base.z);
    this.normal = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.origin = origin;

    this.group = new THREE.Group();        // stays at the base spot
    this.mover = new THREE.Group();        // follows the motion path
    this.group.add(this.mover);
    this.group.position.copy(this.base);

    // materials: own face + LED so each target can flash independently
    this.faceMat = new THREE.MeshStandardMaterial({
      map: targetFaceTexture(subject), emissiveMap: null, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.55, metalness: 0.15,
    });
    this.faceMat.emissiveMap = this.faceMat.map;
    this.ledMat = new THREE.MeshStandardMaterial({ color: subject.color, emissive: subject.color, emissiveIntensity: 0.4, roughness: 0.4 });
    this.placardCanvas = placardCanvas();
    this.placardTex = new THREE.CanvasTexture(this.placardCanvas);
    this.placardTex.colorSpace = THREE.SRGBColorSpace;
    this.placardTex.anisotropy = 8;
    this.placardMat = new THREE.MeshBasicMaterial({ map: this.placardTex, toneMapped: false });
    this.placardMat.color.setScalar(0.92);
    this.mats = [this.faceMat, this.ledMat, this.placardMat];

    const foot = new THREE.Mesh(P.foot, M.metalDark);
    foot.receiveShadow = true;
    this.mover.add(foot);
    this.pole = new THREE.Mesh(P.pole, M.metalMid);
    this.pole.castShadow = true;
    this.mover.add(this.pole);

    // hinge at the bottom edge of the disc; the head folds back around it
    this.hinge = new THREE.Group();
    this.hinge.rotation.y = this.yaw;
    this.mover.add(this.hinge);
    const hb = new THREE.Mesh(P.hingeBox, M.metalDark);
    this.hinge.add(hb);
    this.head = new THREE.Group();
    this.hinge.add(this.head);
    const disc = new THREE.Mesh(P.disc, [M.metalMid, this.faceMat, M.metalDark]);
    disc.position.y = R;
    disc.castShadow = true;
    this.head.add(disc);
    this.disc = disc;
    const ring = new THREE.Mesh(P.ring, this.ledMat);
    ring.position.set(0, R, 0.065);
    this.head.add(ring);

    // placard fixed on the pole (always readable)
    this.placard = new THREE.Group();
    this.placard.rotation.y = this.yaw;
    this.mover.add(this.placard);
    const back = new THREE.Mesh(P.backing, M.metalDark);
    back.position.z = -0.03;
    this.placard.add(back);
    this.placard.add(new THREE.Mesh(P.placard, this.placardMat));

    this.raise = 0;          // 0 folded → 1 upright (animated)
    this.active = false;
    this.flash = 0;
    this.wobble = 0;
    this.wobbleV = 0;
    this.offset = new THREE.Vector3();
    this.subT = 0;           // subject clock (motion)
    this._c = new THREE.Vector3();
    this.grade = null;
    this.redrawPlacard();
    this._layout();
  }

  redrawPlacard() {
    drawPlacard(this.placardCanvas, this.subject, this.grade, this.grade != null ? this.grade > EXAM.passMark : null, this.active);
    this.placardTex.needsUpdate = true;
  }

  setActive(v) {
    if (this.active === v) return;
    this.active = v;
    if (v) this.subT = 0;
    this.redrawPlacard();
  }

  setGrade(g) {
    this.grade = g;
    this.redrawPlacard();
  }

  reset() {
    this.grade = null;
    this.active = false;
    this.raise = 0;
    this.offset.set(0, 0, 0);
    this.subT = 0;
    this.flash = 0;
    this.wobble = this.wobbleV = 0;
    this.redrawPlacard();
    this._layout();
  }

  /** Physics rate: deterministic motion while active, ease home otherwise. */
  update(dt) {
    const m = this.subject.motion;
    if (this.active && m && this.raise > 0.98) {
      this.subT += dt;
      const w = (Math.PI * 2) / m.period;
      const s = Math.sin(this.subT * w);
      if (m.type === "slide") this.offset.set(m.amp * s, 0, 0);
      else if (m.type === "bob") this.offset.set(0, m.amp * s, 0);
      else if (m.type === "eight") this.offset.set(m.amp * s, m.ampY * Math.sin(this.subT * w * 2), 0);
    } else {
      this.offset.multiplyScalar(Math.max(0, 1 - dt * 4));
    }
  }

  /** Render rate: raise/fold, hit flash, wobble, LED level. */
  animate(dt, t) {
    const want = this.active ? 1 : 0;
    this.raise += (want - this.raise) * Math.min(1, dt * 5);
    // spring wobble after a hit
    this.wobbleV += (-180 * this.wobble - 12 * this.wobbleV) * dt;
    this.wobble += this.wobbleV * dt;
    this.flash = Math.max(0, this.flash - dt * 2.2);
    const idle = this.active ? 0.9 + 0.3 * Math.sin(t * 3 + this.index) : this.grade != null ? 0.5 : 0.12;
    this.ledMat.emissiveIntensity = idle + this.flash * 5;
    this.faceMat.emissiveIntensity = (this.active ? 0.32 : 0.06) + this.flash * 0.9;
    this._layout();
  }

  _layout() {
    const h = this.height - R; // hinge height (bottom of the disc)
    this.mover.position.set(this.offset.x, 0, 0);
    // pole stretches to the hinge (also follows the bob motion)
    const hy = h + this.offset.y;
    this.pole.scale.y = Math.max(0.2, hy);
    this.hinge.position.y = hy;
    // folded = tipped back 72°, face to the ceiling
    this.head.rotation.x = -(1 - this.raise) * 1.25 + this.wobble * 0.25;
    this.placard.position.y = Math.min(1.05, hy - 0.42);
    this.placard.position.x = 0;
    // the placard sits in front of the pole
    this.placard.position.z = 0;
    this.placard.translateZ(0.08);
  }

  /** World centre of the disc face (valid when upright). */
  faceCenter(out = this._c) {
    return out.set(
      this.origin.x + this.base.x + this.offset.x,
      this.origin.y + this.height + this.offset.y,
      this.origin.z + this.base.z,
    ).addScaledVector(this.normal, 0.06);
  }

  hit(pts) {
    this.flash = 0.6 + pts * 0.08;
    this.wobbleV -= 2.5 + pts * 0.5;
  }

  setShadows(on) {
    this.disc.castShadow = on;
    this.pole.castShadow = on;
  }
}
