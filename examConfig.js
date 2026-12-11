// =====================================================================
// exam/examConfig.js — tuning + data for the secret "UC2 — EXAM CENTER".
//
// The exam is an optional hidden event: in some runs a sealed doorway
// with an LED sign appears shortly before a stage's exit. Inside, the
// player throws balls at six module targets. Every grade is computed
// from where the balls actually land — nothing here is random except
// whether the door shows up in a given run.
// =====================================================================

export const EXAM = {
  /** Chance that the entrance appears in a run (rolled once per run, not per respawn). */
  chance: 0.4,
  /** World position of the room. Far above every stage, so the two never overlap. */
  origin: [0, 400, 0],

  throwsPerSubject: 4,   // 4 throws × 5 pts max = 20
  warmupThrows: 2,       // practice throws before ALGEBRA (not graded)
  passMark: 10,          // PASS only if grade > 10 (so 11/20 or more)

  /** Scoring rings, as a radius on the target face (metres). */
  targetRadius: 0.95,
  rings: [
    { r: 0.2, pts: 5, label: "BULLSEYE" },
    { r: 0.45, pts: 4, label: "INNER RING" },
    { r: 0.7, pts: 3, label: "MIDDLE RING" },
    { r: 0.95, pts: 2, label: "OUTER RING" },
  ],

  ball: {
    radius: 0.11,
    gravity: 9.8,        // m/s² (lighter than the player's 30: a ball, not a person)
    minSpeed: 12,        // quick tap
    maxSpeed: 24,        // full charge
    chargeTime: 0.8,     // seconds to full power
    restitution: 0.42,
    friction: 0.82,
    life: 2.6,           // seconds a thrown ball stays visible
  },
  reloadDelay: 0.35,     // after a throw is resolved
  pool: 6,               // pooled projectile meshes
};

/**
 * The six modules. pos = target centre in ROOM space (player starts at
 * z = 0 facing -Z, the throwing line is at z = -9.4).
 * motion is deterministic (a pure function of the subject's clock).
 */
export const SUBJECTS = [
  {
    id: "ALGEBRA", glyph: "x² + y²", hint: "static · close",
    color: 0x4a5cff, css: "#5a6bff", pos: [-4.4, 2.0, -16.5], motion: null,
  },
  {
    id: "SYS2", glyph: ">_ kernel", hint: "static · further",
    color: 0x8a3dff, css: "#9b5cff", pos: [4.6, 2.2, -19.5], motion: null,
  },
  {
    id: "ANALYSE", glyph: "∫ f(x) dx", hint: "slides left ↔ right",
    color: 0xd317db, css: "#e04be6", pos: [0, 2.3, -21], motion: { type: "slide", amp: 2.4, period: 4.4 },
  },
  {
    id: "ALGO", glyph: "O(n log n)", hint: "rises ↕ falls",
    color: 0x2f7bff, css: "#4f8fff", pos: [-4.2, 2.6, -24], motion: { type: "bob", amp: 0.8, period: 3.4 },
  },
  {
    id: "POO", glyph: "class {}", hint: "slides · faster",
    color: 0x9b3dff, css: "#ad62ff", pos: [4.2, 2.4, -25.5], motion: { type: "slide", amp: 2.0, period: 3.6 },
  },
  {
    id: "GL", glyph: "UML ◇", hint: "figure-eight · furthest",
    color: 0xff4fd8, css: "#ff6be0", pos: [0, 3.0, -28], motion: { type: "eight", amp: 2.3, ampY: 0.55, period: 5.6 },
  },
];

/** Points for a hit at radial distance r from the target centre (0 = miss). */
export function ringScore(r) {
  for (const ring of EXAM.rings) if (r <= ring.r) return ring;
  return null;
}

export const isPass = (grade) => grade > EXAM.passMark;
