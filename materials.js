// =====================================================================
// materials.js — brand-driven materials & procedural textures.
//
// Visual language (consistent in every level):
//   SAFE       → light neutral panels with a subtle grid
//   DANGER     → magenta ACCENT glow + accent/dark hazard stripes
//   CHECKPOINT → electric-blue PRIMARY glow + Start Coding Club logo
// =====================================================================
import * as THREE from "three";
import { BRAND } from "./config.js";

const images = {}; // preloaded logo images (or null if they failed)

/** Load an image; resolves to null on failure (the game must never break). */
function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Preload brand images + fonts (called by the loading screen). */
export async function preloadAssets(onProgress) {
  const urls = { logo: BRAND.logo, icon: BRAND.logoIcon, white: BRAND.logoWhite, iconWhite: BRAND.logoIconWhite };
  const keys = Object.keys(urls);
  let done = 0;
  await Promise.all(
    keys.map(async (k) => {
      images[k] = await loadImage(urls[k]);
      onProgress && onProgress(++done / (keys.length + 1));
    }),
  );
  // Fonts are needed before drawing text on canvases.
  if (document.fonts && document.fonts.load) {
    const fontLoads = Promise.all([
      document.fonts.load("800 64px 'Montserrat'"),
      document.fonts.load("700 32px 'JetBrains Mono'"),
      document.fonts.load("400 32px 'JetBrains Mono'"),
    ]).catch(() => {});
    await Promise.race([fontLoads, new Promise((r) => setTimeout(r, 2500))]);
  }
  onProgress && onProgress(1);
  return images;
}

export function getImage(key) {
  return images[key] || null;
}

// ---------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------
function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, { repeat = false, srgb = true, aniso = 16 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

const hex = (n) => "#" + n.toString(16).padStart(6, "0");

/** Diagonal hazard stripes in brand ACCENT + DARK (512px, subtle grain + bevel). */
function hazardCanvas() {
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext("2d");
  g.fillStyle = hex(BRAND.dark);
  g.fillRect(0, 0, S, S);
  // subtle metallic base grain
  for (let y = 0; y < S; y += 2) {
    const v = 12 + ((y * 17) % 10);
    g.fillStyle = `rgba(${v},${v},${v + 12},0.45)`;
    g.fillRect(0, y, S, 1);
  }
  const grad = g.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, hex(BRAND.accent));
  grad.addColorStop(0.5, "#e22be8");
  grad.addColorStop(1, hex(BRAND.accent));
  g.fillStyle = grad;
  for (let i = -S; i < S * 2; i += 128) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 64, 0);
    g.lineTo(i + 64 + S, S);
    g.lineTo(i + S, S);
    g.closePath();
    g.fill();
    // crisp dark pinstripe border on stripe edges
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.lineWidth = 3;
    g.stroke();
  }
  return c;
}

/** Light floor panel with beveled grid, recessed bolts + bump & roughness maps (512px). */
function gridCanvases() {
  const S = 512;
  const base = canvas(S, S), bump = canvas(S, S), rough = canvas(S, S);
  const g = base.getContext("2d"), b = bump.getContext("2d"), r = rough.getContext("2d");

  // base: clean off-white industrial panel with subtle tonal gradient
  const bg = g.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, "#ebecf4");
  bg.addColorStop(1, "#dcdeea");
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  // bump neutral high, roughness moderate-smooth on panel face
  b.fillStyle = "#d8d8d8";
  b.fillRect(0, 0, S, S);
  r.fillStyle = "#989898"; // ~0.60 roughness on clean panel
  r.fillRect(0, 0, S, S);

  // subtle micro-grain (deterministic feel, low contrast)
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    const v = 212 + Math.floor(Math.random() * 28);
    g.fillStyle = `rgba(${v},${v},${v + 10},0.28)`;
    g.fillRect(x, y, 2, 2);
    const rv = 135 + Math.floor(Math.random() * 35);
    r.fillStyle = `rgb(${rv},${rv},${rv})`;
    r.fillRect(x, y, 3, 3);
  }

  // recessed sub-grid (quarter tiles)
  g.strokeStyle = "rgba(42,44,74,0.12)";
  g.lineWidth = 2;
  b.strokeStyle = "#9a9a9a";
  b.lineWidth = 3;
  r.strokeStyle = "#c8c8c8";
  r.lineWidth = 3;
  for (const ctx of [g, b, r]) {
    ctx.beginPath();
    ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S);
    ctx.moveTo(0, S / 2); ctx.lineTo(S, S / 2);
    ctx.stroke();
  }

  // outer panel seam + inner bevel highlight
  g.strokeStyle = "rgba(28,30,54,0.42)";
  g.lineWidth = 8;
  g.strokeRect(4, 4, S - 8, S - 8);
  g.strokeStyle = "rgba(255,255,255,0.55)";
  g.lineWidth = 2;
  g.strokeRect(10, 10, S - 20, S - 20);

  b.strokeStyle = "#282828";
  b.lineWidth = 10;
  b.strokeRect(5, 5, S - 10, S - 10);
  r.strokeStyle = "#e6e6e6"; // matte groove
  r.lineWidth = 10;
  r.strokeRect(5, 5, S - 10, S - 10);

  // recessed corner bolts
  [[28, 28], [S - 28, 28], [28, S - 28], [S - 28, S - 28]].forEach(([x, y]) => {
    g.fillStyle = "rgba(45,48,80,0.48)";
    g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.beginPath(); g.arc(x - 1.5, y - 1.5, 3, 0, Math.PI * 2); g.fill();
    b.fillStyle = "#404040";
    b.beginPath(); b.arc(x, y, 9, 0, Math.PI * 2); b.fill();
    b.fillStyle = "#b8b8b8";
    b.beginPath(); b.arc(x, y, 5, 0, Math.PI * 2); b.fill();
    r.fillStyle = "#606060"; // metallic bolt head
    r.beginPath(); r.arc(x, y, 7, 0, Math.PI * 2); r.fill();
  });

  return { base, bump, rough };
}

/** Dark brushed industrial metal + bump & roughness maps (512px). */
function metalCanvases() {
  const S = 512;
  const base = canvas(S, S), bump = canvas(S, S), rough = canvas(S, S);
  const g = base.getContext("2d"), b = bump.getContext("2d"), r = rough.getContext("2d");
  g.fillStyle = "#363846";
  g.fillRect(0, 0, S, S);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, S, S);
  r.fillStyle = "#686868";
  r.fillRect(0, 0, S, S);

  // fine horizontal brushed-steel streaks
  for (let y = 0; y < S; y++) {
    const n = Math.random();
    const v = 46 + Math.floor(n * 22);
    g.fillStyle = `rgba(${v},${v},${v + 14},0.55)`;
    g.fillRect(0, y, S, 1);
    const bv = 112 + Math.floor(n * 32);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(0, y, S, 1);
    const rv = 84 + Math.floor((1 - n) * 44);
    r.fillStyle = `rgb(${rv},${rv},${rv})`;
    r.fillRect(0, y, S, 1);
  }
  // subtle panel seam + rivets
  g.strokeStyle = "rgba(12,13,22,0.55)";
  g.lineWidth = 4;
  g.strokeRect(2, 2, S - 4, S - 4);
  g.strokeStyle = "rgba(255,255,255,0.06)";
  g.lineWidth = 2;
  g.strokeRect(6, 6, S - 12, S - 12);
  b.strokeStyle = "#303030";
  b.lineWidth = 5;
  b.strokeRect(2, 2, S - 4, S - 4);
  for (const [x, y] of [[24, 24], [S - 24, 24], [24, S - 24], [S - 24, S - 24]]) {
    g.fillStyle = "rgba(18,20,30,0.65)";
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    b.fillStyle = "#c8c8c8";
    b.beginPath(); b.arc(x, y, 5, 0, Math.PI * 2); b.fill();
  }
  return { base, bump, rough };
}

/** Glowing grid for the abyss floor far below (512px). */
function abyssCanvas() {
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext("2d");
  g.fillStyle = "#000000";
  g.fillRect(0, 0, S, S);
  g.strokeStyle = "rgba(109,10,203,0.35)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(S / 2, 0); g.lineTo(S / 2, S);
  g.moveTo(0, S / 2); g.lineTo(S, S / 2);
  g.stroke();
  g.strokeStyle = hex(BRAND.secondary);
  g.lineWidth = 5;
  g.strokeRect(0, 0, S, S);
  return c;
}

// ---------------------------------------------------------------------
// Logo textures (with styled-text fallback when the PNG is missing)
// ---------------------------------------------------------------------
function fallbackLogoCanvas(dark) {
  const c = canvas(1024, 320);
  const g = c.getContext("2d");
  g.clearRect(0, 0, 1024, 320);
  // play-triangle mark
  const grad = g.createLinearGradient(0, 0, 260, 320);
  grad.addColorStop(0, hex(BRAND.accent));
  grad.addColorStop(1, hex(BRAND.secondary));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(150, 160, 130, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = hex(BRAND.primary);
  g.beginPath();
  g.moveTo(105, 80);
  g.lineTo(230, 160);
  g.lineTo(105, 240);
  g.closePath();
  g.fill();
  g.fillStyle = dark ? "#ffffff" : hex(BRAND.dark);
  g.font = `800 92px ${BRAND.fontHeading}`;
  g.textBaseline = "middle";
  g.fillText("Start Coding Club", 310, 165);
  return c;
}

/**
 * Brand lockup on a canvas.
 * variant: 'light' (colour logo on light panel), 'dark' (white logo on gradient),
 *          'icon' (colour icon only, transparent)
 */
export function logoTexture(variant = "light") {
  if (variant === "icon") {
    const img = images.icon;
    if (img) {
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    }
    const c = canvas(512, 512);
    const g = c.getContext("2d");
    const fb = fallbackLogoCanvas(true);
    g.drawImage(fb, 0, 0, 320, 320, 0, 0, 512, 512);
    return toTexture(c);
  }

  const W = 2048, H = 640;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  if (variant === "dark") {
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, hex(BRAND.accent));
    grad.addColorStop(0.55, hex(BRAND.secondary));
    grad.addColorStop(1, hex(BRAND.primary));
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  } else {
    g.fillStyle = hex(BRAND.light);
    g.fillRect(0, 0, W, H);
  }
  const img = variant === "dark" ? images.white : images.logo;
  if (img) {
    const ratio = img.width / img.height;
    const h = H * 0.72;
    const w = Math.min(W * 0.86, h * ratio);
    const hh = w / ratio;
    g.drawImage(img, (W - w) / 2, (H - hh) / 2, w, hh);
  } else {
    const fb = fallbackLogoCanvas(variant === "dark");
    g.drawImage(fb, (W - 1600) / 2, (H - 500) / 2, 1600, 500);
  }
  return toTexture(c);
}

/**
 * Code-style sign texture. Lines can contain simple markup:
 *   "//" comments are dimmed, words ending in () are tinted primary,
 *   ALLCAPS words are tinted accent.
 */
export function signTexture(lines, { width = 1024, title = null } = {}) {
  const lineH = 64;
  const pad = 48;
  const H = pad * 2 + lines.length * lineH + (title ? 70 : 0);
  const c = canvas(width, H);
  const g = c.getContext("2d");
  g.fillStyle = "rgba(10,10,18,0.92)";
  g.fillRect(0, 0, width, H);
  // brand bar
  const grad = g.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, hex(BRAND.accent));
  grad.addColorStop(0.5, hex(BRAND.secondary));
  grad.addColorStop(1, hex(BRAND.primary));
  g.fillStyle = grad;
  g.fillRect(0, 0, width, 10);
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.lineWidth = 4;
  g.strokeRect(2, 2, width - 4, H - 4);

  let y = pad + 36;
  if (title) {
    g.font = `700 34px ${BRAND.fontMono}`;
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.fillText(title, pad, y);
    y += 70;
  }
  g.font = `500 40px ${BRAND.fontMono}`;
  for (const line of lines) {
    let x = pad;
    if (line.trim().startsWith("//")) {
      g.fillStyle = "#8a8fb5";
      g.fillText(line, x, y);
    } else {
      for (const word of line.split(/(\s+)/)) {
        if (/\(\)/.test(word)) g.fillStyle = "#6b78ff";
        else if (/^[A-Z]{2,}/.test(word)) g.fillStyle = hex(BRAND.accent);
        else g.fillStyle = "#f2f2f7";
        g.fillText(word, x, y);
        x += g.measureText(word).width;
      }
    }
    y += lineH;
  }
  return { texture: toTexture(c), aspect: width / H };
}

/** Big bold label (e.g. "COMMIT", "STAGE 00"). */
export function labelTexture(text, { color = "#ffffff", bg = null, font = BRAND.fontHeading, weight = 800, w = 1024, h = 256 } = {}) {
  const c = canvas(w, h);
  const g = c.getContext("2d");
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  g.fillStyle = color;
  let size = h * 0.62;
  g.font = `${weight} ${size}px ${font}`;
  while (g.measureText(text).width > w * 0.9 && size > 10) {
    size -= 4;
    g.font = `${weight} ${size}px ${font}`;
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h / 2 + size * 0.04);
  return toTexture(c);
}

// ---------------------------------------------------------------------
// Shared material library (created once after preload)
// ---------------------------------------------------------------------
export const M = {};

export function buildMaterials() {
  const grid = gridCanvases();
  const metal = metalCanvases();
  const gridTex = toTexture(grid.base, { repeat: true });
  const gridBump = toTexture(grid.bump, { repeat: true, srgb: false });
  const gridRough = toTexture(grid.rough, { repeat: true, srgb: false });
  const hazardTex = toTexture(hazardCanvas(), { repeat: true });
  const metalTex = toTexture(metal.base, { repeat: true });
  const metalBump = toTexture(metal.bump, { repeat: true, srgb: false });
  const metalRough = toTexture(metal.rough, { repeat: true, srgb: false });
  const abyssTex = toTexture(abyssCanvas(), { repeat: true });
  abyssTex.repeat.set(80, 80);

  M.textures = { grid: gridTex, gridBump, gridRough, hazard: hazardTex, metal: metalTex, metalBump, metalRough };

  M.metalDark = new THREE.MeshStandardMaterial({
    color: 0x2f303e, metalness: 0.84, roughness: 0.44, map: metalTex, bumpMap: metalBump, bumpScale: 0.015, roughnessMap: metalRough,
  });
  M.metalMid = new THREE.MeshStandardMaterial({
    color: 0x62657a, metalness: 0.88, roughness: 0.36, map: metalTex, bumpMap: metalBump, bumpScale: 0.01, roughnessMap: metalRough,
  });
  M.metalBright = new THREE.MeshStandardMaterial({
    color: 0xc2c5d4, metalness: 0.96, roughness: 0.24, bumpMap: metalBump, bumpScale: 0.008, roughnessMap: metalRough,
  });
  M.platformSide = new THREE.MeshStandardMaterial({
    color: 0x454760, metalness: 0.62, roughness: 0.5, map: metalTex, bumpMap: metalBump, bumpScale: 0.012, roughnessMap: metalRough,
  });
  M.violetMetal = new THREE.MeshStandardMaterial({
    color: BRAND.secondary, metalness: 0.72, roughness: 0.38, bumpMap: metalBump, bumpScale: 0.01, emissive: BRAND.secondary, emissiveIntensity: 0.14,
  });

  M.hazard = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: hazardTex, bumpMap: metalBump, bumpScale: 0.008, metalness: 0.42, roughness: 0.42,
    emissive: 0xffffff, emissiveMap: hazardTex, emissiveIntensity: 0.32,
  });
  M.dangerGlow = new THREE.MeshStandardMaterial({ color: BRAND.accent, emissive: BRAND.accent, emissiveIntensity: 2.2, roughness: 0.4 });
  M.primaryGlow = new THREE.MeshStandardMaterial({ color: BRAND.primary, emissive: BRAND.primary, emissiveIntensity: 2.6, roughness: 0.4 });
  M.primaryDim = new THREE.MeshStandardMaterial({ color: 0x1a2380, emissive: BRAND.primary, emissiveIntensity: 0.5, roughness: 0.4 });
  M.violetGlow = new THREE.MeshStandardMaterial({ color: BRAND.secondary, emissive: BRAND.secondary, emissiveIntensity: 1.6 });
  M.whiteGlow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 });
  M.abyss = new THREE.MeshBasicMaterial({ map: abyssTex, color: 0x9a7cff, fog: true });

  // mark all shared so level disposal leaves them alone
  Object.values(M).forEach((m) => m && m.isMaterial && (m.userData.shared = true));
  return M;
}

// ---------------------------------------------------------------------
// Neon chamber textures (dark glossy tiles with glowing grid seams, 512px)
// ---------------------------------------------------------------------
function neonTileCanvases() {
  const S = 512;
  const base = canvas(S, S), glow = canvas(S, S), bump = canvas(S, S), rough = canvas(S, S);
  const b = base.getContext("2d"), e = glow.getContext("2d"), bm = bump.getContext("2d"), rg = rough.getContext("2d");

  const grad = b.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, "#2d2f42");
  grad.addColorStop(0.5, "#232535");
  grad.addColorStop(1, "#1c1d2b");
  b.fillStyle = grad;
  b.fillRect(0, 0, S, S);

  bm.fillStyle = "#d0d0d0";
  bm.fillRect(0, 0, S, S);
  // sleek low-roughness tile interior with subtle tonal variation
  rg.fillStyle = "#484848";
  rg.fillRect(0, 0, S, S);

  // subtle micro-brushed surface variation
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * S, y = Math.random() * S;
    const rv = 62 + Math.floor(Math.random() * 28);
    rg.fillStyle = `rgb(${rv},${rv},${rv})`;
    rg.fillRect(x, y, 4, 2);
  }

  // inner chamfered panel groove
  b.strokeStyle = "rgba(255,255,255,0.07)";
  b.lineWidth = 4;
  b.strokeRect(30, 30, S - 60, S - 60);
  b.strokeStyle = "rgba(8,9,16,0.45)";
  b.lineWidth = 3;
  b.strokeRect(24, 24, S - 48, S - 48);
  bm.strokeStyle = "#6a6a6a";
  bm.lineWidth = 6;
  bm.strokeRect(26, 26, S - 52, S - 52);
  rg.strokeStyle = "#a8a8a8";
  rg.lineWidth = 6;
  rg.strokeRect(26, 26, S - 52, S - 52);

  // glowing seam channels
  b.fillStyle = "#9aa4ff";
  b.fillRect(0, 0, S, 10);
  b.fillRect(0, 0, 10, S);
  bm.fillStyle = "#202020";
  bm.fillRect(0, 0, S, 12);
  bm.fillRect(0, 0, 12, S);
  rg.fillStyle = "#d8d8d8";
  rg.fillRect(0, 0, S, 14);
  rg.fillRect(0, 0, 14, S);

  // emissive: crisp glowing seams + soft falloff halo
  e.fillStyle = "#000";
  e.fillRect(0, 0, S, S);
  e.fillStyle = "#fff";
  e.fillRect(0, 0, S, 8);
  e.fillRect(0, 0, 8, S);
  e.fillStyle = "rgba(255,255,255,0.22)";
  e.fillRect(0, 8, S, 7);
  e.fillRect(8, 0, 7, S);
  return { base, glow, bump, rough };
}

function wallPanelCanvases() {
  const W = 512, H = 1024;
  const base = canvas(W, H), glow = canvas(W, H), bump = canvas(W, H);
  const b = base.getContext("2d"), e = glow.getContext("2d"), bm = bump.getContext("2d");

  b.fillStyle = "#2b2d3c";
  b.fillRect(0, 0, W, H);
  bm.fillStyle = "#b0b0b0";
  bm.fillRect(0, 0, W, H);

  // subtle vertical brushed metal grain
  for (let x = 0; x < W; x += 2) {
    const v = 38 + ((x * 13) % 12);
    b.fillStyle = `rgba(${v},${v + 1},${v + 12},0.3)`;
    b.fillRect(x, 0, 1, H);
  }

  // upper & lower recessed architectural panels
  const rects = [[24, 24, W - 48, H * 0.54], [24, H * 0.62, W - 48, H * 0.34]];
  for (const [rx, ry, rw, rh] of rects) {
    b.fillStyle = "#222331";
    b.fillRect(rx, ry, rw, rh);
    b.strokeStyle = "rgba(255,255,255,0.08)";
    b.lineWidth = 4;
    b.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
    b.strokeStyle = "rgba(6,7,14,0.5)";
    b.lineWidth = 4;
    b.strokeRect(rx - 2, ry - 2, rw + 4, rh + 4);
    bm.fillStyle = "#888888";
    bm.fillRect(rx, ry, rw, rh);
    bm.strokeStyle = "#303030";
    bm.lineWidth = 8;
    bm.strokeRect(rx, ry, rw, rh);
  }

  // vertical panel divider seam
  b.fillStyle = "#0e0f17";
  b.fillRect(0, 0, 8, H);
  bm.fillStyle = "#202020";
  bm.fillRect(0, 0, 10, H);

  // recessed light strip channel
  e.fillStyle = "#000";
  e.fillRect(0, 0, W, H);
  bm.fillStyle = "#303030";
  bm.fillRect(52, H * 0.58 - 4, W - 104, 20);
  e.fillStyle = "#fff";
  e.fillRect(60, H * 0.583, W - 120, 10);
  b.fillStyle = "#d5daff";
  b.fillRect(60, H * 0.583, W - 120, 10);
  return { base, glow, bump };
}

function beltCanvases() {
  const W = 256, H = 512;
  const base = canvas(W, H), bump = canvas(W, H);
  const g = base.getContext("2d"), b = bump.getContext("2d");
  g.fillStyle = "#11121a";
  g.fillRect(0, 0, W, H);
  b.fillStyle = "#484848";
  b.fillRect(0, 0, W, H);
  // ribbed rubber treads
  g.fillStyle = "#1d1e2a";
  b.fillStyle = "#c8c8c8";
  for (let y = 0; y < H; y += 32) {
    g.fillRect(10, y, W - 20, 14);
    b.fillRect(10, y, W - 20, 14);
  }
  // side guide rails
  g.fillStyle = "#27293a";
  g.fillRect(0, 0, 10, H);
  g.fillRect(W - 10, 0, 10, H);
  // chevrons point toward -V (texture scrolls with the belt)
  g.strokeStyle = hex(BRAND.primary);
  g.lineWidth = 22;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (let y = 80; y < H; y += 256) {
    g.beginPath();
    g.moveTo(48, y + 60);
    g.lineTo(128, y - 20);
    g.lineTo(208, y + 60);
    g.stroke();
  }
  return { base, bump };
}

function crackedCanvases() {
  const S = 512;
  const base = canvas(S, S), bump = canvas(S, S);
  const g = base.getContext("2d"), b = bump.getContext("2d");
  const bg = g.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, "#c2b9dc");
  bg.addColorStop(1, "#aba0cb");
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  b.fillStyle = "#d0d0d0";
  b.fillRect(0, 0, S, S);

  g.strokeStyle = hex(BRAND.secondary);
  g.lineWidth = 18;
  g.strokeRect(9, 9, S - 18, S - 18);
  b.strokeStyle = "#505050";
  b.lineWidth = 14;
  b.strokeRect(9, 9, S - 18, S - 18);

  // deterministic crack pattern with recessed bump depth
  const cracks = [
    [256, 256, 60, 40, 120, 20, 40],
    [256, 256, 460, 120, 400, 240, 500],
    [256, 256, 180, 480, 80, 400, 20],
    [256, 256, 480, 460, 360, 340, 500],
  ];
  for (const [x0, y0, x1, y1, x2, y2, x3] of cracks) {
    g.strokeStyle = "rgba(40,10,80,0.82)";
    g.lineWidth = 5;
    b.strokeStyle = "#181818";
    b.lineWidth = 8;
    for (const ctx of [g, b]) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x3, (y1 + y2) / 2);
      ctx.stroke();
    }
  }
  g.font = `700 42px ${BRAND.fontMono}`;
  g.fillStyle = "rgba(54,10,104,0.84)";
  g.fillText("@deprecated", 104, 474);
  return { base, bump };
}

const _neonCache = new Map();
/** Glossy dark tile floor with glowing seams + bump/roughness (1 tile = 2 m). */
export function neonFloorMaterial(w, d, color = 0x4f5cff) {
  const key = `${w}_${d}_${color}`;
  if (_neonCache.has(key)) return _neonCache.get(key);
  if (!M._neon) {
    const { base, glow, bump, rough } = neonTileCanvases();
    M._neon = {
      base: toTexture(base, { repeat: true }),
      glow: toTexture(glow, { repeat: true }),
      bump: toTexture(bump, { repeat: true, srgb: false }),
      rough: toTexture(rough, { repeat: true, srgb: false }),
    };
  }
  const rep = (src) => {
    const t = src.clone();
    t.repeat.set(w / 2, d / 2);
    t.needsUpdate = true;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({
    map: rep(M._neon.base),
    emissiveMap: rep(M._neon.glow),
    bumpMap: rep(M._neon.bump),
    bumpScale: 0.015,
    roughnessMap: rep(M._neon.rough),
    emissive: color,
    emissiveIntensity: 1.5,
    metalness: 0.52,
    roughness: 0.65,
  });
  m.userData.shared = true;
  _neonCache.set(key, m);
  return m;
}

const _wallCache = new Map();
/** Sci-fi wall panels + bump relief (panel = 2 m wide, 4 m tall). */
export function wallPanelMaterial(w, h, color = 0x9aa4ff) {
  const key = `${w}_${h}_${color}`;
  if (_wallCache.has(key)) return _wallCache.get(key);
  if (!M._wall) {
    const { base, glow, bump } = wallPanelCanvases();
    M._wall = {
      base: toTexture(base, { repeat: true }),
      glow: toTexture(glow, { repeat: true }),
      bump: toTexture(bump, { repeat: true, srgb: false }),
    };
  }
  const rep = (src) => {
    const t = src.clone();
    t.repeat.set(w / 2, h / 4);
    t.needsUpdate = true;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({
    map: rep(M._wall.base),
    emissiveMap: rep(M._wall.glow),
    bumpMap: rep(M._wall.bump),
    bumpScale: 0.018,
    emissive: color,
    emissiveIntensity: 1.25,
    metalness: 0.62,
    roughness: 0.42,
  });
  m.userData.shared = true;
  _wallCache.set(key, m);
  return m;
}

/** Conveyor belt material — caller animates map.offset. Not shared. */
export function beltMaterial(w, d) {
  if (!M._belt) {
    const { base, bump } = beltCanvases();
    M._belt = { base: toTexture(base, { repeat: true }), bump: toTexture(bump, { repeat: true, srgb: false }) };
  }
  const map = M._belt.base.clone();
  const bump = M._belt.bump.clone();
  map.repeat.set(Math.max(1, Math.round(w / 2)), d / 2);
  bump.repeat.set(Math.max(1, Math.round(w / 2)), d / 2);
  map.needsUpdate = bump.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    map, bumpMap: bump, bumpScale: 0.02, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.65, metalness: 0.3, roughness: 0.72,
  });
}

/** Collapsing ("deprecated") panel — per instance so it can flash. */
export function crackedMaterial() {
  if (!M._crack) {
    const { base, bump } = crackedCanvases();
    M._crack = { base: toTexture(base), bump: toTexture(bump, { srgb: false }) };
  }
  return new THREE.MeshStandardMaterial({
    map: M._crack.base, bumpMap: M._crack.bump, bumpScale: 0.025, emissive: BRAND.secondary, emissiveIntensity: 0.16, metalness: 0.22, roughness: 0.58,
  });
}

/** Light grid "safe" material with bevel bump & roughness, cached per tile repeat. */
const _safeCache = new Map();
export function safeTopMaterial(rx, rz) {
  const key = `${rx.toFixed(2)}_${rz.toFixed(2)}`;
  if (_safeCache.has(key)) return _safeCache.get(key);
  const rep = (src) => {
    const t = src.clone();
    t.repeat.set(rx, rz);
    t.needsUpdate = true;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({
    color: 0xbec0ce,
    map: rep(M.textures.grid),
    bumpMap: rep(M.textures.gridBump),
    bumpScale: 0.014,
    roughnessMap: rep(M.textures.gridRough),
    metalness: 0.14,
    roughness: 0.85,
  });
  m.userData.shared = true;
  _safeCache.set(key, m);
  return m;
}
