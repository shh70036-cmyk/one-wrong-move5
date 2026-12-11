// =====================================================================
// exam/examUI.js — HUD, prompts, score pop-ups, fade and the
// SEMESTER RESULTS screen for the UC2 event.
// DOM is only touched when something changes (cached strings), except
// the charge ring, which updates a single CSS variable while charging.
// =====================================================================
import { SUBJECTS, EXAM, isPass } from "./examConfig.js";
import { audio } from "../audio.js";

const $ = (id) => document.getElementById(id);

export class ExamUI {
  constructor() {
    this.hud = $("exam-hud");
    this.nowEl = $("eh-now");
    this.subEl = $("eh-sub");
    this.pipsEl = $("eh-pips");
    this.gradeEl = $("eh-grade");
    this.listEl = $("eh-list");
    this.promptEl = $("exam-prompt");
    this.chargeEl = $("exam-charge");
    this.bannerEl = $("exam-banner");
    this.fadeEl = $("fade");
    this._cache = {};
    this._bannerT = 0;
    this._chargeOn = false;
    this._timers = [];

    // six rows, built once
    this.rows = SUBJECTS.map((s) => {
      const li = document.createElement("li");
      li.innerHTML = `<i style="background:${s.css}"></i><span class="n"></span><span class="g mono">—</span>`;
      li.querySelector(".n").textContent = s.id;
      this.listEl.appendChild(li);
      return li;
    });
    // pooled score pop-ups
    const pops = $("exam-pops");
    this.pops = [];
    for (let i = 0; i < 4; i++) {
      const el = document.createElement("div");
      el.className = "exam-pop";
      el.innerHTML = `<b></b><small class="mono"></small>`;
      pops.appendChild(el);
      this.pops.push(el);
    }
    this._pop = 0;
  }

  _set(key, el, prop, value) {
    if (this._cache[key] === value) return;
    this._cache[key] = value;
    el[prop] = value;
  }

  show(on) {
    this.hud.classList.toggle("show", on);
    if (!on) {
      this.prompt(null);
      this.charge(null);
      this.bannerEl.classList.remove("show");
      this._bannerT = 0;
    }
  }

  setHint(text) {
    $("hud-hint").textContent = text;
  }

  /** Header line + helper line. */
  setNow(title, sub) {
    this._set("now", this.nowEl, "textContent", title);
    this._set("sub", this.subEl, "textContent", sub);
  }

  /** Attempts left as pips (filled = still available). */
  setPips(total, left) {
    const key = `${total}/${left}`;
    if (this._cache.pips === key) return;
    this._cache.pips = key;
    let html = "";
    for (let i = 0; i < total; i++) html += `<span class="${i < left ? "on" : ""}"></span>`;
    this.pipsEl.innerHTML = html + `<em class="mono">${left} throw${left === 1 ? "" : "s"} left</em>`;
  }

  setGradeLine(html, cls = "") {
    if (this._cache.grade === html + cls) return;
    this._cache.grade = html + cls;
    this.gradeEl.innerHTML = html;
    this.gradeEl.className = `eh-grade mono ${cls}`;
  }

  setList(grades, active) {
    const key = grades.join(",") + "|" + active;
    if (this._cache.list === key) return;
    this._cache.list = key;
    this.rows.forEach((li, i) => {
      const g = grades[i];
      li.className = i === active ? "active" : g == null ? "" : isPass(g) ? "pass" : "fail";
      li.querySelector(".g").textContent = g == null ? (i === active ? "live" : "—") : `${g}/20`;
    });
  }

  prompt(text) {
    if (this._cache.prompt === text) return;
    this._cache.prompt = text;
    if (text) this.promptEl.innerHTML = text;
    this.promptEl.classList.toggle("show", !!text);
  }

  /** Charge ring around the crosshair (null hides it). */
  charge(v) {
    if (v == null) {
      if (this._chargeOn) {
        this._chargeOn = false;
        this.chargeEl.classList.remove("show");
      }
      return;
    }
    if (!this._chargeOn) {
      this._chargeOn = true;
      this.chargeEl.classList.add("show");
    }
    this.chargeEl.style.setProperty("--p", v.toFixed(3));
    this.chargeEl.classList.toggle("full", v >= 0.999);
  }

  banner(kicker, title, sub = "", cls = "", seconds = 2.2) {
    this.bannerEl.querySelector(".eb-kicker").textContent = kicker;
    this.bannerEl.querySelector(".eb-title").textContent = title;
    this.bannerEl.querySelector(".eb-sub").textContent = sub;
    this.bannerEl.className = `exam-banner ${cls}`;
    void this.bannerEl.offsetWidth; // restart the CSS animation
    this.bannerEl.classList.add("show");
    this._bannerT = seconds;
  }

  /** Floating score at a screen position. */
  pop(x, y, big, small, cls = "") {
    const el = this.pops[this._pop];
    this._pop = (this._pop + 1) % this.pops.length;
    el.querySelector("b").textContent = big;
    el.querySelector("small").textContent = small;
    el.className = "exam-pop";
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    void el.offsetWidth;
    el.className = `exam-pop show ${cls}`;
  }

  fade(on) {
    this.fadeEl.classList.toggle("on", on);
  }

  update(dt) {
    if (this._bannerT > 0) {
      this._bannerT -= dt;
      if (this._bannerT <= 0) this.bannerEl.classList.remove("show");
    }
  }

  // ------------------------------------------------------------------
  // SEMESTER RESULTS
  // ------------------------------------------------------------------
  renderResults(r) {
    this.clearTimers();
    const table = $("er-table");
    table.innerHTML = "";
    const STEP = 0.42; // seconds between row reveals
    r.grades.forEach((g, i) => {
      const s = SUBJECTS[i];
      const pass = isPass(g);
      const row = document.createElement("div");
      row.className = `er-row ${pass ? "pass" : "fail"}`;
      row.style.setProperty("--d", `${0.35 + i * STEP}s`);
      row.style.setProperty("--w", `${(g / 20) * 100}%`);
      row.style.setProperty("--c", s.css);
      row.innerHTML = `
        <span class="er-mod"><i></i><b></b><small class="mono"></small></span>
        <span class="er-bar"><span></span><em></em></span>
        <span class="er-grade mono"><b>${g}</b>/20</span>
        <span class="er-chip mono">${pass ? "PASS" : "FAIL"}</span>`;
      row.querySelector(".er-mod b").textContent = s.id;
      row.querySelector(".er-mod small").textContent = s.glyph;
      table.appendChild(row);
      this._timers.push(setTimeout(() => {
        audio.uiClick();
        audio.scoreTicks(pass ? 2 : 1);
      }, (0.35 + i * STEP) * 1000 + 150));
    });
    $("er-total").textContent = `${r.total}`;
    $("er-passed").textContent = `${r.passed}`;
    $("er-failed").textContent = `${r.failed}`;
    $("er-avg").textContent = (r.total / 6).toFixed(2);
    const v = $("er-verdict");
    v.textContent = r.validated ? "SEMESTER VALIDATED!" : "SEMESTER NOT VALIDATED";
    v.className = `er-verdict ${r.validated ? "ok" : "ko"}`;
    v.style.setProperty("--d", `${0.35 + 6 * STEP + 0.25}s`);
    const stats = $("er-stats");
    stats.style.setProperty("--d", `${0.35 + 6 * STEP}s`);
    const note = r.validated
      ? `// all six modules above ${EXAM.passMark}/20. diploma.push(you);`
      : `// ${r.failed} module${r.failed === 1 ? "" : "s"} at ${EXAM.passMark}/20 or below → rattrapage (retake) session.`;
    $("er-note").textContent = note + (r.isBest ? "  // new personal best!" : r.best != null ? `  // best: ${r.best}/120` : "");
    $("screen-exam").classList.toggle("validated", r.validated);
    // replay the reveal animations on persistent elements (retakes)
    for (const el of [v, stats]) {
      el.style.animation = "none";
      void el.offsetWidth;
      el.style.animation = "";
    }
    this._timers.push(setTimeout(() => audio.examFinal(r.validated), (0.35 + 6 * STEP + 0.25) * 1000));
  }

  clearTimers() {
    this._timers.forEach(clearTimeout);
    this._timers.length = 0;
  }
}
