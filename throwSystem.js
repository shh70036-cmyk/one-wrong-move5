// =====================================================================
// exam/throwSystem.js — held ball (view model) + pooled thrown balls.
//
// • Thrown balls are a fixed pool of meshes (no allocation per throw).
// • Simulated on the game's fixed 120 Hz step: gravity, swept test
//   against the active target's face, sphere-vs-box bounces on the
//   room's colliders. ~0.2 m per step at max speed, below the ball's
//   diameter, so nothing tunnels.
// • The held ball is parented to the camera and drawn on top (no
//   hands, no body: the game stays strictly first-person-eyes).
// =====================================================================
import * as THREE from "three";
import { EXAM } from "./examConfig.js";
import { ballTexture } from "./examTextures.js";

const B = EXAM.ball;

export class BallSystem {
  constructor(scene, camera) {
    this.geo = new THREE.SphereGeometry(B.radius, 32, 20);
    const map = ballTexture();
    this.mat = new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.08, emissive: 0x3d4dff, emissiveIntensity: 0.08 });
    this.heldMat = this.mat.clone();
    this.heldMat.depthTest = false; // never clips into walls
    this.disposables = [this.geo, map, this.mat, this.heldMat];

    this.balls = [];
    for (let i = 0; i < EXAM.pool; i++) {
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.visible = false;
      mesh.castShadow = true;
      scene.add(mesh);
      this.balls.push({ mesh, p: new THREE.Vector3(), v: new THREE.Vector3(), prev: new THREE.Vector3(), life: 0, alive: false, resolved: true, meta: null, bounceCd: 0 });
    }

    this.camera = camera;
    this.held = new THREE.Mesh(this.geo, this.heldMat);
    this.held.renderOrder = 999;
    this.held.visible = false;
    this.held.frustumCulled = false;
    camera.add(this.held);
    this.held.scale.setScalar(0.7);
    this.heldRest = new THREE.Vector3(0.3, -0.25, -0.72);
    this.heldLift = 0;      // 0 = below the view (reloading) → 1 = in hand
    this._sway = new THREE.Vector2();
    this._lastYaw = null;
    this._lastPitch = 0;
    this._t = 0;

    this._q = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._n = new THREE.Vector3();
  }

  // ------------------------------------------------------------------
  // held ball
  // ------------------------------------------------------------------
  setHeld(on, instant = false) {
    this.held.visible = on;
    if (on && !instant) this.heldLift = 0;
    if (on && instant) this.heldLift = 1;
  }

  /** Where a throw starts (just in front of the eyes, slightly right). */
  launchPoint(out) {
    return this.held.getWorldPosition(out);
  }

  /** Render rate: reload rise, idle breathing, look sway, charge pull-back. */
  animateHeld(dt, player, charge) {
    if (!this.held.visible) {
      this._lastYaw = null;
      return;
    }
    this._t += dt;
    this.heldLift = Math.min(1, this.heldLift + dt * 4.5);
    const lift = 1 - (1 - this.heldLift) ** 3;
    if (this._lastYaw !== null && dt > 0) {
      const dyaw = player.yaw - this._lastYaw, dp = player.pitch - this._lastPitch;
      this._sway.x += (Math.max(-0.06, Math.min(0.06, dyaw * 0.6)) - this._sway.x) * Math.min(1, dt * 10);
      this._sway.y += (Math.max(-0.05, Math.min(0.05, -dp * 0.6)) - this._sway.y) * Math.min(1, dt * 10);
    }
    this._lastYaw = player.yaw;
    this._lastPitch = player.pitch;
    const breathe = Math.sin(this._t * 1.7) * 0.006;
    const c = charge ?? 0;
    const r = this.heldRest;
    this.held.position.set(
      r.x + this._sway.x - c * 0.05,
      r.y + breathe - (1 - lift) * 0.35 - c * 0.06 + this._sway.y,
      r.z + c * 0.16,
    );
    this.held.rotation.set(this._t * 0.4, this._t * 0.25 + c * 3, 0);
  }

  // ------------------------------------------------------------------
  // thrown balls
  // ------------------------------------------------------------------
  /** Throw toward the crosshair. Returns the ball record. */
  throw(camera, forward, power, meta) {
    // a new throw is only allowed once the previous one is resolved, so the
    // oldest live ball (if the pool is ever full) is always safe to recycle
    const b = this.balls.find((x) => !x.alive) || this.balls.reduce((a, x) => (x.life < a.life ? x : a));
    const start = this.launchPoint(b.p);
    // aim from the hand to a point far along the view ray, so the ball goes
    // where the crosshair points (minus gravity drop — that's the skill)
    const aim = this._q.copy(camera.position).addScaledVector(forward, 30);
    const dir = this._d.copy(aim).sub(start).normalize();
    const speed = B.minSpeed + (B.maxSpeed - B.minSpeed) * power;
    b.v.copy(dir).multiplyScalar(speed);
    b.prev.copy(b.p);
    b.life = B.life;
    b.alive = true;
    b.resolved = false;
    b.meta = meta;
    b.bounceCd = 0;
    b.mesh.position.copy(b.p);
    b.mesh.visible = true;
    b.mesh.scale.setScalar(1);
    return b;
  }

  /**
   * Fixed-step simulation.
   * hitTest(p0, p1) → { target, pts, ring, point } | null  (active target only)
   * cb.resolve(meta, hit|null, point) — first meaningful contact of a throw
   * cb.bounce(point, speed)
   */
  step(dt, colliders, hitTest, cb) {
    for (const b of this.balls) {
      if (!b.alive) continue;
      b.prev.copy(b.p);
      b.v.y -= B.gravity * dt;
      b.p.addScaledVector(b.v, dt);
      b.bounceCd = Math.max(0, b.bounceCd - dt);

      if (!b.resolved) {
        const hit = hitTest(b.prev, b.p);
        if (hit) {
          b.resolved = true;
          // bounce off the face
          const n = hit.target.normal;
          const vn = b.v.dot(n);
          if (vn < 0) b.v.addScaledVector(n, -(1 + B.restitution) * vn).multiplyScalar(0.7);
          b.p.copy(hit.point).addScaledVector(n, B.radius + 0.01);
          cb.resolve(b.meta, hit, b.p);
        }
      }

      // sphere vs boxes
      for (const c of colliders) {
        if (!c.enabled) continue;
        const h = c.half, ce = c.center;
        const qx = Math.max(ce.x - h.x, Math.min(b.p.x, ce.x + h.x));
        const qy = Math.max(ce.y - h.y, Math.min(b.p.y, ce.y + h.y));
        const qz = Math.max(ce.z - h.z, Math.min(b.p.z, ce.z + h.z));
        let dx = b.p.x - qx, dy = b.p.y - qy, dz = b.p.z - qz;
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= B.radius * B.radius) continue;
        const n = this._n;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          n.set(dx / d, dy / d, dz / d);
          b.p.set(qx, qy, qz).addScaledVector(n, B.radius + 0.001);
        } else {
          // centre inside the box (fast ball): push out along the smallest axis
          const pen = [
            [b.p.x - (ce.x - h.x), -1, 0, 0], [ce.x + h.x - b.p.x, 1, 0, 0],
            [b.p.y - (ce.y - h.y), 0, -1, 0], [ce.y + h.y - b.p.y, 0, 1, 0],
            [b.p.z - (ce.z - h.z), 0, 0, -1], [ce.z + h.z - b.p.z, 0, 0, 1],
          ].reduce((a, x) => (x[0] < a[0] ? x : a));
          n.set(pen[1], pen[2], pen[3]);
          b.p.addScaledVector(n, pen[0] + B.radius + 0.001);
        }
        const vn = b.v.dot(n);
        if (vn < 0) {
          b.v.addScaledVector(n, -(1 + B.restitution) * vn);
          // tangential friction
          const vt = b.v.dot(n);
          this._q.copy(b.v).addScaledVector(n, -vt).multiplyScalar(1 - B.friction * 0.25);
          b.v.copy(this._q).addScaledVector(n, vt);
          if (-vn > 1.2 && b.bounceCd <= 0) {
            cb.bounce(b.p, -vn);
            b.bounceCd = 0.08;
          }
        }
        if (!b.resolved) {
          b.resolved = true;
          cb.resolve(b.meta, null, b.p);
        }
      }

      b.life -= dt;
      if (!b.resolved && (b.life <= 0 || b.p.y < EXAM.origin[1] - 50)) {
        b.resolved = true;
        cb.resolve(b.meta, null, b.p);
      }
      if (b.life <= 0) {
        b.alive = false;
        b.mesh.visible = false;
      } else {
        b.mesh.position.copy(b.p);
        // roll / spin with speed; shrink away in the last 0.3 s
        b.mesh.rotation.x += b.v.z * dt * 6;
        b.mesh.rotation.z -= b.v.x * dt * 6;
        b.mesh.scale.setScalar(Math.min(1, b.life / 0.3));
      }
    }
  }

  /** Any thrown ball still waiting for a result? */
  get pending() {
    return this.balls.some((b) => b.alive && !b.resolved);
  }

  clear() {
    for (const b of this.balls) {
      b.alive = false;
      b.resolved = true;
      b.mesh.visible = false;
    }
    this.held.visible = false;
  }
}
