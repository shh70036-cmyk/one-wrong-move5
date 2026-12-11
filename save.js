// =====================================================================
// save.js — settings + progress persistence (localStorage, fail-safe).
// If storage is blocked (private mode, file://), the game keeps working
// with in-memory values.
// =====================================================================
import { DEFAULT_SETTINGS } from "./config.js";

const KEY_SETTINGS = "owm.settings.v1";
const KEY_PROGRESS = "owm.progress.v1";
const KEY_EXAM = "owm.exam.v1"; // UC2 secret exam — separate key, never touches stage progress

const MEDAL_RANK = { gold: 3, silver: 2, bronze: 1 };

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable — ignore */
  }
}

/** Medal for a finish time given { gold, silver, bronze } targets (seconds). */
export function medalFor(time, medals) {
  if (!medals || time == null) return null;
  if (time <= medals.gold) return "gold";
  if (time <= medals.silver) return "silver";
  if (time <= medals.bronze) return "bronze";
  return null;
}

export const Save = {
  settings: { ...DEFAULT_SETTINGS, ...readJSON(KEY_SETTINGS, {}) },
  progress: {
    unlocked: 1,     // highest stage number unlocked
    levels: {},      // id -> { completed, bestTime, deaths, medal, lastTime, lastDeaths }
    ...readJSON(KEY_PROGRESS, {}),
  },

  /** UC2 exam records: { attempts, best, validated, lastGrades }. */
  exam: { attempts: 0, best: null, validated: 0, lastGrades: null, ...readJSON(KEY_EXAM, {}) },

  saveSettings() {
    writeJSON(KEY_SETTINGS, this.settings);
  },

  saveProgress() {
    writeJSON(KEY_PROGRESS, this.progress);
  },

  /** Record a finished run. Keeps best time / fewest deaths / best medal. */
  recordLevel(id, time, deaths, medals) {
    const prev = this.progress.levels[id] || {};
    const best = prev.bestTime == null ? time : Math.min(prev.bestTime, time);
    const medal = medalFor(time, medals);
    const bestMedal = (MEDAL_RANK[medal] || 0) > (MEDAL_RANK[prev.medal] || 0) ? medal : prev.medal || null;
    this.progress.levels[id] = {
      completed: true,
      bestTime: best,
      deaths: prev.deaths == null ? deaths : Math.min(prev.deaths, deaths),
      medal: bestMedal,
      lastTime: time,
      lastDeaths: deaths,
    };
    this.saveProgress();
    return { isBest: best === time, medal };
  },

  /** Record a finished exam. Returns { best, isBest }. */
  recordExam(grades, validated) {
    const e = this.exam;
    const total = grades.reduce((a, b) => a + b, 0);
    const prevBest = e.best;
    e.attempts = (e.attempts || 0) + 1;
    e.best = prevBest == null ? total : Math.max(prevBest, total);
    if (validated) e.validated = (e.validated || 0) + 1;
    e.lastGrades = grades.slice();
    writeJSON(KEY_EXAM, e);
    return { best: e.best, isBest: prevBest == null || total > prevBest };
  },

  resetProgress() {
    this.progress = { unlocked: 1, levels: {} };
    this.saveProgress();
    this.exam = { attempts: 0, best: null, validated: 0, lastGrades: null };
    writeJSON(KEY_EXAM, this.exam);
  },
};
