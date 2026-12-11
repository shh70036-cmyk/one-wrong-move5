// =====================================================================
// exam/examTextures.js — procedural canvas textures for the UC2 event.
// Everything is drawn once (or redrawn only when its content changes),
// never per frame. Colours come from the Start Coding Club palette.
// =====================================================================
import * as THREE from "three";
import { BRAND } from "../config.js";
import { getImage } from "../materials.js";
import { EXAM } from "./examConfig.js";

const hex = (n) => "#" + n.toString(16).padStart(6, "0");

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, { srgb = true, repeat = false, aniso = 16 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/** Brand gradient across a width (magenta → violet → blue, like the logo). */
function brandGradient(g, x0, x1, reverse = false) {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  const stops = [hex(BRAND.accent), hex(BRAND.secondary), "#3a4bff"];
  if (reverse) stops.reverse();
  gr.addColorStop(0, stops[0]);
  gr.addColorStop(0.5, stops[1]);
  gr.addColorStop(1, stops[2]);
  return gr;
}

// ---------------------------------------------------------------------
// LED dot-matrix sign ("UC2 — EXAM CENTER")
// ---------------------------------------------------------------------
export function ledSignTexture(text, { w = 2048, h = 384, icon = true } = {}) {
  // 1) rasterise the text into a mask
  const mask = canvas(w, h);
  const mg = mask.getContext("2d");
  mg.fillStyle = "#fff";
  mg.textBaseline = "middle";
  let size = h * 0.56;
  mg.font = `800 ${size}px 'Montserrat', 'Segoe UI', sans-serif`;
  const iconW = icon ? h * 0.78 : 0;
  while (mg.measureText(text).width > w * 0.86 - iconW && size > 20) {
    size -= 6;
    mg.font = `800 ${size}px 'Montserrat', 'Segoe UI', sans-serif`;
  }
  const tw = mg.measureText(text).width;
  const x0 = (w - tw - iconW) / 2 + iconW;
  mg.fillText(text, x0, h / 2 + size * 0.05);
  const data = mg.getImageData(0, 0, w, h).data;

  // 2) dot grid: lit dots follow the brand gradient, unlit dots stay faint
  const c = canvas(w, h);
  const g = c.getContext("2d");
  g.fillStyle = "#06060c";
  g.fillRect(0, 0, w, h);
  const step = 10, rad = 3.9;
  // bright tints of the brand colours (LEDs read lighter than print colours)
  const grad = g.createLinearGradient(x0 - iconW, 0, x0 + tw, 0);
  grad.addColorStop(0, "#9fb0ff");
  grad.addColorStop(0.55, "#c49bff");
  grad.addColorStop(1, "#ff8cf0");
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const a = data[((y | 0) * w + (x | 0)) * 4 + 3];
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      if (a > 90) {
        g.fillStyle = grad;
        g.fill();
      } else {
        g.fillStyle = "rgba(90,96,170,0.10)";
        g.fill();
      }
    }
  }
  // soft lit core on top of each lit dot (reads as a real LED)
  g.globalCompositeOperation = "lighter";
  g.fillStyle = "rgba(255,255,255,0.35)";
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      if (data[((y | 0) * w + (x | 0)) * 4 + 3] > 90) g.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  g.globalCompositeOperation = "source-over";
  // brand icon at the left
  const img = icon ? getImage("iconWhite") || getImage("icon") : null;
  if (img) {
    const ih = h * 0.62;
    const iw = ih * (img.width / img.height);
    g.globalAlpha = 0.95;
    g.drawImage(img, x0 - iconW + (iconW - iw) / 2 - h * 0.08, (h - ih) / 2, iw, ih);
    g.globalAlpha = 1;
  }
  // thin frame
  g.strokeStyle = "rgba(255,255,255,0.10)";
  g.lineWidth = 6;
  g.strokeRect(3, 3, w - 6, h - 6);
  return tex(c);
}

// ---------------------------------------------------------------------
// Doorway interior: a glowing corridor seen through the open door
// ---------------------------------------------------------------------
export function portalTexture() {
  const W = 256, H = 384;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  const bg = g.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, H * 0.7);
  bg.addColorStop(0, "#c9ccff");
  bg.addColorStop(0.18, "#5b4dff");
  bg.addColorStop(0.55, "#2a0f5e");
  bg.addColorStop(1, "#05040b");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // perspective corridor lines converging on the vanishing point
  g.strokeStyle = "rgba(180,170,255,0.35)";
  g.lineWidth = 2;
  const vx = W / 2, vy = H * 0.55;
  for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [0, H * 0.5], [W, H * 0.5]]) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(vx, vy);
    g.stroke();
  }
  // receding frames
  for (let i = 1; i < 6; i++) {
    const k = 1 - i / 6.5;
    g.strokeStyle = `rgba(150,140,255,${0.12 + 0.08 * (6 - i) / 6})`;
    g.strokeRect(vx - (W / 2) * k, vy - vy * k, W * k, (H - vy) * k + vy * k);
  }
  return tex(c);
}

/** Floor plate with chevrons pointing at the door (guides the eye). */
export function chevronTexture() {
  const c = canvas(256, 128);
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = "#fff";
  g.lineWidth = 10;
  g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const y = 96 - i * 34;
    g.globalAlpha = 0.35 + i * 0.3;
    g.beginPath();
    g.moveTo(88, y + 14);
    g.lineTo(128, y - 8);
    g.lineTo(168, y + 14);
    g.stroke();
  }
  g.globalAlpha = 1;
  return tex(c, { srgb: false });
}

// ---------------------------------------------------------------------
// Target face: concentric scoring rings drawn to match EXAM.rings exactly
// ---------------------------------------------------------------------
export function targetFaceTexture(subject) {
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext("2d");
  const R = S / 2;
  const scale = R / EXAM.targetRadius;
  const col = subject.css;
  g.fillStyle = "#0b0b14";
  g.fillRect(0, 0, S, S);
  const rings = [...EXAM.rings].reverse(); // outer → inner
  rings.forEach((ring, i) => {
    g.beginPath();
    g.arc(R, R, ring.r * scale - 2, 0, Math.PI * 2);
    if (ring.pts === 5) {
      const rg = g.createRadialGradient(R, R, 0, R, R, ring.r * scale);
      rg.addColorStop(0, "#ffffff");
      rg.addColorStop(0.55, "#f2f2f7");
      rg.addColorStop(1, col);
      g.fillStyle = rg;
    } else {
      g.fillStyle = i % 2 === 0 ? "#141522" : "#1e1f30";
    }
    g.fill();
    // ring line in the subject colour
    g.lineWidth = ring.pts === 2 ? 10 : 6;
    g.strokeStyle = col;
    g.stroke();
  });
  // radial tick marks (precision feel)
  g.strokeStyle = "rgba(242,242,247,0.18)";
  g.lineWidth = 2;
  for (let a = 0; a < 24; a++) {
    const ang = (a / 24) * Math.PI * 2;
    const r0 = EXAM.rings[2].r * scale + 8, r1 = EXAM.rings[3].r * scale - 14;
    g.beginPath();
    g.moveTo(R + Math.cos(ang) * r0, R + Math.sin(ang) * r0);
    g.lineTo(R + Math.cos(ang) * r1, R + Math.sin(ang) * r1);
    g.stroke();
  }
  // ring values
  g.font = `700 26px 'JetBrains Mono', monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const mids = [[2, (EXAM.rings[2].r + EXAM.rings[3].r) / 2], [3, (EXAM.rings[1].r + EXAM.rings[2].r) / 2], [4, (EXAM.rings[0].r + EXAM.rings[1].r) / 2]];
  for (const [pts, r] of mids) {
    g.fillStyle = "rgba(242,242,247,0.55)";
    g.fillText(String(pts), R, R - r * scale);
  }
  g.fillStyle = "#0a0a12";
  g.font = `800 30px 'Montserrat', sans-serif`;
  g.fillText("5", R, R + 1);
  return tex(c);
}

/** Placard under a target: module name + glyph (+ grade once graded). */
export function placardCanvas() {
  return canvas(1024, 256);
}

export function drawPlacard(c, subject, grade = null, pass = null, active = false) {
  const g = c.getContext("2d");
  const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "rgba(10,10,18,0.94)";
  g.fillRect(0, 0, W, H);
  g.fillStyle = subject.css;
  g.fillRect(0, 0, 14, H);
  if (active) {
    g.fillStyle = brandGradient(g, 0, W);
    g.fillRect(0, H - 10, W, 10);
  }
  g.textBaseline = "middle";
  g.fillStyle = "#f2f2f7";
  g.font = `900 112px 'Montserrat', sans-serif`;
  g.fillText(subject.id, 52, H * 0.42);
  g.font = `500 40px 'JetBrains Mono', monospace`;
  g.fillStyle = "rgba(185,178,255,0.85)";
  g.fillText(subject.glyph, 56, H * 0.8);
  g.textAlign = "right";
  if (grade != null) {
    g.font = `800 92px 'JetBrains Mono', monospace`;
    g.fillStyle = pass ? "#8f9bff" : "#ff6bff";
    g.fillText(`${grade}/20`, W - 40, H * 0.42);
    g.font = `700 38px 'JetBrains Mono', monospace`;
    g.fillText(pass ? "PASS" : "FAIL", W - 40, H * 0.8);
  } else {
    g.font = `700 40px 'JetBrains Mono', monospace`;
    g.fillStyle = active ? "#ffffff" : "rgba(242,242,247,0.35)";
    g.fillText(active ? "● LIVE" : "standby", W - 40, H * 0.5);
  }
  g.textAlign = "left";
}

// ---------------------------------------------------------------------
// The big screen on the back wall (redrawn on exam events only)
// ---------------------------------------------------------------------
export function drawExamScreen(c, s) {
  const g = c.getContext("2d");
  const W = c.width, H = c.height;
  g.fillStyle = "#07070d";
  g.fillRect(0, 0, W, H);
  // faint scanline grid
  g.fillStyle = "rgba(90,100,255,0.05)";
  for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
  g.fillStyle = brandGradient(g, 0, W);
  g.fillRect(0, 0, W, 12);

  g.textBaseline = "middle";
  g.fillStyle = "#f2f2f7";
  g.font = `900 64px 'Montserrat', sans-serif`;
  g.fillText("UC2 — EXAM CENTER", 48, 74);
  g.font = `500 30px 'JetBrains Mono', monospace`;
  g.fillStyle = "rgba(185,178,255,0.8)";
  g.textAlign = "right";
  g.fillText("SEMESTER 01 · SESSION LIVE", W - 48, 76);
  g.textAlign = "left";

  // status line
  g.font = `700 40px 'JetBrains Mono', monospace`;
  g.fillStyle = s.statusColor || "#8f9bff";
  g.fillText(s.status || "", 48, 150);

  // six module cells
  const cw = (W - 96 - 5 * 16) / 6;
  s.subjects.forEach((sub, i) => {
    const x = 48 + i * (cw + 16), y = 196, h = H - y - 36;
    const active = i === s.active;
    g.fillStyle = active ? "rgba(90,100,255,0.22)" : "rgba(255,255,255,0.04)";
    g.fillRect(x, y, cw, h);
    g.fillStyle = sub.css;
    g.fillRect(x, y, cw, 6);
    if (active) {
      g.strokeStyle = "#ffffff";
      g.lineWidth = 3;
      g.strokeRect(x + 1.5, y + 1.5, cw - 3, h - 3);
    }
    g.fillStyle = "#f2f2f7";
    g.font = `800 28px 'Montserrat', sans-serif`;
    g.fillText(sub.id, x + 14, y + 48);
    const gr = s.grades[i];
    g.font = `800 58px 'JetBrains Mono', monospace`;
    if (gr == null) {
      g.fillStyle = active ? "#ffffff" : "rgba(242,242,247,0.25)";
      g.fillText(active ? `${s.liveGrade ?? 0}` : "—", x + 18, y + 120);
    } else {
      g.fillStyle = gr > EXAM.passMark ? "#8f9bff" : "#ff6bff";
      g.fillText(`${gr}`, x + 18, y + 120);
      g.font = `700 26px 'JetBrains Mono', monospace`;
      g.fillText(gr > EXAM.passMark ? "PASS" : "FAIL", x + 18, y + 170);
    }
    g.font = `500 24px 'JetBrains Mono', monospace`;
    g.fillStyle = "rgba(242,242,247,0.45)";
    g.fillText("/20", x + cw - 70, y + 126);
  });
}

/** Ball skin: off-white micro-grip shell with a seam in the brand gradient (512×256). */
export function ballTexture() {
  const W = 512, H = 256;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = "#e8e9f4";
  g.fillRect(0, 0, W, H);
  // subtle micro-grip dimple pattern
  g.fillStyle = "rgba(30,32,58,0.06)";
  for (let y = 6; y < H; y += 12) {
    for (let x = (y % 24 ? 6 : 0); x < W; x += 12) {
      g.beginPath();
      g.arc(x, y, 2.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  const traceSeam = () => {
    g.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const y = H / 2 + Math.sin((x / W) * Math.PI * 4) * H * 0.26;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  };
  g.lineWidth = 30;
  g.strokeStyle = "rgba(10,10,18,0.35)";
  traceSeam();
  g.stroke();
  g.lineWidth = 22;
  g.strokeStyle = brandGradient(g, 0, W);
  traceSeam();
  g.stroke();
  return tex(c);
}
