import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { home, sections, safe } from './render.js';

/* ---------- contenu modifiable (data/portfolio.json) ---------- */
const BASE = JSON.parse(document.getElementById('donnees').textContent);
let C = BASE.contenu;
const src = p => BASE.images[p] || safe(p);
const pics = { photo: new Image(), tasse: new Image() }, redraw = [];
async function loadPics() { await Promise.all(Object.keys(pics).map(async k => { const u = src(C[k]); if (pics[k].getAttribute('src') === u) return; const i = new Image(); i.src = u; try { await i.decode(); pics[k] = i; } catch (e) { /* on garde l'image précédente */ } })); }


let seed = 7;
const R = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
const pick = a => a[Math.floor(R(a.length))];
const N = 18, W = 0.6, H = 2.05, D = 1.1, AX = 1.2, U = 0.04445, END = -13.6;
const NET = 5, SRV = 9;
const rz = i => -(i + 0.5) * W;

const canvas = document.getElementById('scene');
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
let renderer;
try { renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { document.body.classList.add('no3d'); }

function tex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  if (!o.data) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  if (o.rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...o.rep); }
  return t;
}

// Texture liée au contenu : redessinée quand l'admin publie une modification.
function live(w, h, draw) { const t = tex(w, h, draw); redraw.push(() => { const g = t.image.getContext('2d'); g.save(); g.clearRect(0, 0, w, h); draw(g, w, h); g.restore(); t.needsUpdate = true; }); return t; }
const fit = (c, t, x, y, max) => { const m = /(\d+)px/.exec(c.font), w = c.measureText(t).width; if (w > max) c.font = c.font.replace(m[0], Math.floor(m[1] * max / w) + 'px'); c.fillText(t, x, y); };

/* ---------- façades d'équipements, 1 unité = 483 x 44,45 mm ---------- */
const PX = 1.6, FW = Math.round(483 * PX), UH = 44.45 * PX;
function ears(g, y, h) {
  g.fillStyle = '#25282b'; g.fillRect(0, y, 24, h); g.fillRect(FW - 24, y, 24, h);
  g.fillStyle = '#8d9296';
  for (const x of [10, FW - 10]) for (const k of [0.22, 0.78]) { g.beginPath(); g.arc(x, y + h * k, 4, 0, 7); g.fill(); }
}
function plate(g, y, h, a, b) {
  const l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, a); l.addColorStop(0.12, b); l.addColorStop(1, a);
  g.fillStyle = l; g.fillRect(0, y, FW, h);
  g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(0, y + 1, FW, 1.5);
  g.fillStyle = '#020202'; g.fillRect(0, y + h - 3, FW, 3);
}
function holes(g, x, y, w, h, s = 6) {
  g.fillStyle = '#050606';
  for (let j = 0, yy = y + s / 2; yy < y + h; yy += s * 0.87, j++) for (let xx = x + (j % 2 ? s : s / 2); xx < x + w; xx += s) { g.beginPath(); g.arc(xx, yy, s * 0.36, 0, 7); g.fill(); }
}
function led(g, e, x, y, c, s = 2.6) { for (const k of [g, e]) { k.fillStyle = c; k.beginPath(); k.arc(x, y, s, 0, 7); k.fill(); } }
function label(g, x, y, t) { g.fillStyle = '#e9e7df'; g.fillRect(x, y, t.length * 7 + 8, 14); g.fillStyle = '#17191b'; g.font = '600 11px Barlow,Arial'; g.fillText(t, x + 4, y + 11); }
const GR = '#4dff88', BL = '#58b4ff', AM = '#ffb02e';
function bay(g, e, x, y, w, h, vert) {
  g.fillStyle = '#0b0c0d'; g.fillRect(x, y, w, h);
  const l = g.createLinearGradient(x, y, x, y + h); l.addColorStop(0, '#4b5054'); l.addColorStop(1, '#2b2e31');
  g.fillStyle = l; g.fillRect(x + 2, y + 2, w - 4, h - 4);
  if (vert) { holes(g, x + 4, y + h * 0.3, w - 8, h * 0.6, 5); g.fillStyle = '#7b2d2a'; g.fillRect(x + 4, y + 5, w - 8, 5); }
  else { holes(g, x + 8, y + 5, w * 0.62, h - 10, 6); g.fillStyle = '#16181a'; g.fillRect(x + w * 0.74, y + 4, w * 0.2, h - 8); }
  if (R() < 0.93) led(g, e, x + w - 6, y + h - 7, R() < 0.03 ? AM : GR, 2);
}
const gear = {
  srv1(g, e, y) { plate(g, y, UH, '#2a2d30', '#3a3e42'); for (let i = 0; i < 8; i++) bay(g, e, 34 + i * 70, y + 12, 66, UH - 24); holes(g, 606, y + 12, 90, UH - 26); led(g, e, 712, y + 22, BL, 3.4); led(g, e, 712, y + 44, GR); ears(g, y, UH); },
  srv2(g, e, y) { const h = UH * 2; plate(g, y, h, '#26292c', '#35393d'); for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) bay(g, e, 32 + i * 171, y + 10 + r * 41, 167, 38); led(g, e, 732, y + 24, BL, 3.6); led(g, e, 732, y + 46, GR); ears(g, y, h); },
  sff2(g, e, y) { const h = UH * 2; plate(g, y, h, '#2c2f32', '#3c4044'); for (let i = 0; i < 24; i++) bay(g, e, 32 + i * 28.6, y + 12, 27, h - 26, 1); led(g, e, 734, y + 30, BL, 3.6); ears(g, y, h); },
  sw(g, e, y, name) { plate(g, y, UH, '#39434a', '#4d5a62'); for (let b = 0; b < 4; b++) for (let i = 0; i < 6; i++) for (let r = 0; r < 2; r++) { const x = 96 + b * 132 + i * 20, yy = y + 14 + r * 23; g.fillStyle = '#b9bdbf'; g.fillRect(x, yy, 17, 18); g.fillStyle = '#070808'; g.fillRect(x + 2, yy + 3, 13, 13); if (R() < 0.75) led(g, e, x + 4 + r * 9, y + 9, R() < 0.86 ? GR : AM, 1.8); } for (let i = 0; i < 4; i++) { g.fillStyle = '#a9aeb1'; g.fillRect(636 + i * 25, y + 22, 22, 24); g.fillStyle = '#060707'; g.fillRect(638 + i * 25, y + 25, 18, 18); led(g, e, 646 + i * 25, y + 16, GR, 1.8); } led(g, e, 46, y + 20, GR, 3); label(g, 32, y + 42, name || 'SW-' + Math.floor(R(10, 60))); ears(g, y, UH); },
  patch(g, e, y) { plate(g, y, UH, '#191b1d', '#26292b'); for (let i = 0; i < 24; i++) { const x = 34 + i * 29.2; g.fillStyle = '#d8d8d2'; g.fillRect(x + 2, y + 8, 22, 10); g.fillStyle = '#0a0b0b'; g.fillRect(x + 3, y + 24, 20, 26); g.fillStyle = '#4e4b3c'; g.fillRect(x + 7, y + 27, 12, 5); } ears(g, y, UH); },
  fw(g, e, y) { plate(g, y, UH, '#c9cccd', '#e6e8e8'); for (let i = 0; i < 10; i++) for (let r = 0; r < 2; r++) { g.fillStyle = '#15181a'; g.fillRect(250 + i * 24, y + 12 + r * 25, 20, 20); led(g, e, 254 + i * 24, y + 9, GR, 1.6); } g.fillStyle = '#a3262a'; g.fillRect(30, y + 8, 12, UH - 18); label(g, 54, y + 26, 'FW-01 ACTIF'); for (let i = 0; i < 6; i++) { g.fillStyle = '#1c1f21'; g.fillRect(520 + i * 34, y + 22, 28, 22); } led(g, e, 200, y + 34, GR, 3); ears(g, y, UH); },
  blank(g, e, y) { plate(g, y, UH, '#141517', '#1e2022'); ears(g, y, UH); },
  vent(g, e, y) { plate(g, y, UH, '#1a1c1e', '#25282a'); holes(g, 34, y + 8, FW - 68, UH - 18, 8); ears(g, y, UH); },
  nas(g, e, y) { const h = UH * 4; plate(g, y, h, '#24272a', '#313539'); for (let r = 0; r < 6; r++) for (let i = 0; i < 4; i++) bay(g, e, 32 + i * 171, y + 12 + r * 43, 167, 40); led(g, e, 732, y + 30, BL, 3.6); ears(g, y, h); },
};
const size = { srv2: 2, sff2: 2, nas: 4 };
const KF = '"Fira Code",Consolas,monospace';
function kali(c, w, h, fs, lines) {
  c.fillStyle = '#1b1d26'; c.fillRect(0, 0, w, h); c.fillStyle = '#2b2e3b'; c.fillRect(0, 0, w, fs * 1.7); c.fillStyle = '#c5cad8'; c.textAlign = 'center'; c.font = `${fs * 0.75}px ${KF}`; c.fillText('constant@kali: ~', w / 2, fs * 1.12); c.textAlign = 'left';
  let y = fs * 3.1; const run = p => { let x = fs, q = fs; c.font = `700 ${fs}px ${KF}`; const tw = c.measureText(p.map(i => i[0]).join('')).width; if (tw > w - fs * 1.6) q = Math.floor(fs * (w - fs * 1.6) / tw); for (const [t, k, b] of p) { c.font = `${b ? 700 : 400} ${q}px ${KF}`; c.fillStyle = k; c.fillText(t, x, y); x += c.measureText(t).width; } y += fs * 1.42; };
  for (const l of lines) if (l[0] === '$') { run([['┌──(', '#5fd7a7'], ['constant㉿kali', '#6aa8ff', 1], [')-[', '#5fd7a7'], ['~', '#fff', 1], [']', '#5fd7a7']]); run([['└─', '#5fd7a7'], ['$ ', '#6aa8ff', 1], [l.slice(2), '#55d3e6']]); } else run(Array.isArray(l) ? l : [[l, '#eceef4']]);
}
function face(list) {
  const h = Math.round(42 * UH), c = document.createElement('canvas'), d = document.createElement('canvas');
  c.width = d.width = FW; c.height = d.height = h;
  const g = c.getContext('2d'), e = d.getContext('2d');
  g.fillStyle = '#050505'; g.fillRect(0, 0, FW, h); e.fillStyle = '#000'; e.fillRect(0, 0, FW, h);
  let u = 0, i = 0;
  while (u < 42) { let k = list[i++ % list.length]; if (u + (size[k] || 1) > 42) k = 'blank'; gear[k](g, e, u * UH); u += size[k] || 1; }
  const mk = (x, s) => { const t = new T.CanvasTexture(x); if (s) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
  return new T.MeshStandardMaterial({ map: mk(c, 1), emissiveMap: mk(d, 1), emissive: 0xffffff, emissiveIntensity: 1.5, color: new T.Color(2.3, 2.3, 2.3), bumpMap: mk(c), bumpScale: 1.2, roughness: 0.5, metalness: 0.15 });
}
function unit(k, name) {
  const h = Math.round(UH * (size[k] || 1)), c = document.createElement('canvas'), d = document.createElement('canvas');
  c.width = d.width = FW; c.height = d.height = h;
  const g = c.getContext('2d'), e = d.getContext('2d'); e.fillStyle = '#000'; e.fillRect(0, 0, FW, h);
  gear[k](g, e, 0, name);
  const a = new T.CanvasTexture(c), b = new T.CanvasTexture(d), q = new T.CanvasTexture(c);
  a.colorSpace = b.colorSpace = T.SRGBColorSpace; a.anisotropy = b.anisotropy = 8;
  return new T.MeshStandardMaterial({ map: a, emissiveMap: b, emissive: 0xffffff, emissiveIntensity: 1.5, color: new T.Color(1.7, 1.7, 1.7), bumpMap: q, bumpScale: 1.2, roughness: 0.45, metalness: 0.15 });
}

/* ---------- scène ---------- */
function build() {
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  RectAreaLightUniformsLib.init();
  const scene = new T.Scene(); scene.background = new T.Color(0x9aa3a8);
  const room = new T.Group(); scene.add(room);
  const M = (color, roughness = 0.5, metalness = 0, o = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const add = (geo, mat, x = 0, y = 0, z = 0, p = room, sh = true) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = sh; p.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, p, sh) => add(new T.BoxGeometry(w, h, d), mat, x, y, z, p, sh);
  const black = M(0x34383b, 0.45, 0.3), steel = M(0xa9aeb1, 0.32, 0.9), dark = M(0x0c0d0e, 0.7, 0.2), white = M(0xd9dcdc, 0.7);
  const CZ = (END + 3) / 2, LEN = 3 - END;

  /* sol technique : dalles 60 x 60, certaines perforées */
  const tile = perf => (g, w) => {
    g.fillStyle = '#b9bdbe'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9000; i++) { const v = R(140, 225) | 0; g.fillStyle = `rgba(${v},${v},${v + 3},.35)`; g.fillRect(R(w), R(w), R(1, 3), R(1, 3)); }
    if (perf) { g.fillStyle = '#15181a'; for (let y = 36; y < w - 24; y += 17) for (let x = 36; x < w - 24; x += 17) { g.beginPath(); g.arc(x, y, 5.2, 0, 7); g.fill(); } }
    g.strokeStyle = '#4d5254'; g.lineWidth = 5; g.strokeRect(0, 0, w, w); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, w - 10);
  };
  const ft = tex(512, 512, tile(0), { rep: [12, LEN / W] });
  const floorMat = M(0xffffff, 0.3, 0.05, { map: ft, transparent: true });
  floorMat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fr=pow(1.-saturate(dot(normalize(vViewPosition),normal)),3.);diffuseColor.a=mix(.95,.62,fr);\n#include <opaque_fragment>'); };
  const floor = new T.Mesh(new T.PlaneGeometry(12 * W, LEN), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, CZ); floor.receiveShadow = true; scene.add(floor);
  const pm = M(0xffffff, 0.36, 0.1, { map: tex(512, 512, tile(1)) });
  for (let i = 0; i < 9; i++) { const m = add(new T.PlaneGeometry(W, W), pm, i % 2 ? 0.3 : -0.3, 0.002, rz(i * 2 + 1), scene, false); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; }

  /* ombres de contact au pied des baies */
  const ao = tex(64, 8, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, 'rgba(0,0,0,.75)'); l.addColorStop(0.35, 'rgba(0,0,0,.25)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); });
  for (const s of [-1, 1]) { const m = new T.Mesh(new T.PlaneGeometry(0.5, N * W), new T.MeshBasicMaterial({ map: ao, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; if (s > 0) m.rotation.z = Math.PI; m.position.set(s * (AX - 0.25), 0.004, -N * W / 2); scene.add(m); }

  /* murs, plafond */
  const wall = M(0xc9cdcd, 0.85);
  const cl = tex(256, 256, (g, w) => { g.fillStyle = '#d5d7d6'; g.fillRect(0, 0, w, w); for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(90,95,95,${R(0.28)})`; g.fillRect(R(w), R(w), 2, 2); } g.strokeStyle = '#f5f6f5'; g.lineWidth = 12; g.strokeRect(0, 0, w, w); g.strokeStyle = '#8e9494'; g.lineWidth = 2; g.strokeRect(7, 7, w - 14, w - 14); }, { rep: [12, LEN / W] });
  const c = add(new T.PlaneGeometry(12 * W, LEN), M(0xffffff, 0.95, 0, { map: cl }), 0, 3.1, CZ, room, false); c.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) { const m = add(new T.PlaneGeometry(LEN, 3.1), wall, s * 3.6, 1.55, CZ, room, false); m.rotation.y = -s * Math.PI / 2; }
  add(new T.PlaneGeometry(7.2, 3.1), wall, 0, 1.55, END, room, false);
  const back = add(new T.PlaneGeometry(7.2, 3.1), wall, 0, 1.55, 3, room, false); back.rotation.y = Math.PI;
  box(7.2, 0.1, 0.02, dark, 0, 0.05, END + 0.01);

  /* luminaires LED */
  const lit = new T.MeshBasicMaterial({ color: new T.Color(5, 5.2, 5.4) });
  for (let z = 1.8; z > END + 0.6; z -= 1.8) { box(0.24, 0.05, 1.3, white, 0, 3.08, z, room, false); box(0.19, 0.01, 1.24, lit, 0, 3.05, z, room, false); }
  for (const z of [-1.2, -5.4, -9.6]) { const l = new T.RectAreaLight(0xf3f8ff, 7.5, 0.5, 4); l.position.set(0, 3.02, z); l.lookAt(0, 0, z); scene.add(l); }
  const key = new T.DirectionalLight(0xffffff, 0.9); key.position.set(0.5, 8, -3); key.target.position.set(0, 0, -6); scene.add(key, key.target);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 9, bottom: -9, near: 5.1, far: 10 }); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;

  /* baies */
  const faces = [face(['patch', 'sw', 'blank', 'srv1', 'srv1', 'srv2', 'srv1', 'vent', 'sff2', 'srv2', 'srv1', 'srv1', 'nas']), face(['blank', 'srv2', 'srv2', 'srv2', 'vent', 'sff2', 'sff2', 'srv1', 'blank', 'srv2', 'srv1']), face(['sw', 'blank', 'nas', 'nas', 'srv1', 'vent', 'srv1', 'srv1', 'sff2', 'blank']), face(['patch', 'sw', 'patch', 'sw', 'vent', 'blank', 'srv1', 'srv1', 'srv1', 'blank', 'srv2'])];
  const mesh = tex(64, 64, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#000'; for (const [x, y] of [[16, 16], [48, 48], [48, 16], [16, 48]]) { g.beginPath(); g.arc(x, y, 13.5, 0, 7); g.fill(); } }, { data: 1, rep: [42, 158] });
  const doorMat = M(0x3a3e42, 0.42, 0.35, { alphaMap: mesh, transparent: true, side: T.DoubleSide });
  const doorGeo = new T.PlaneGeometry(0.5, 1.9);
  const parts = { top: [], door: [], frameV: [], frameH: [], handle: [], foot: [], side: [], lab: [] };
  const mat4 = (x, y, z, ry = 0) => new T.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  const tags = new Map();
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    const z = rz(i), open = (s < 0 && i === NET) || (s > 0 && i === SRV), ry = -s * Math.PI / 2, fx = s * AX;
    parts.top.push(mat4(s * (AX + D / 2), H - 0.02, z)); parts.foot.push(mat4(s * (AX + D / 2), 0.05, z));
    for (const k of [-1, 1]) parts.side.push(mat4(s * (AX + D / 2), H / 2, z + k * (W / 2 - 0.006)));
    const f = new T.Mesh(new T.PlaneGeometry(0.483, 42 * U), open ? dark : faces[(i * 3 + (s > 0 ? 2 : 0) + (i >> 2)) % 4]); f.position.set(fx + s * (open ? 0.5 : 0.09), 0.1 + 21 * U, z); f.rotation.y = ry; room.add(f);
    for (const k of [-1, 1]) { const m = box(0.09, 1.9, 0.05, black, fx + s * 0.05, 1.04, z + k * 0.268); m.castShadow = false; }
    if (!open) {
      parts.door.push(mat4(fx + s * 0.004, 1.04, z, ry));
      for (const k of [-1, 1]) { parts.frameV.push(mat4(fx, 1.04, z + k * 0.272)); parts.frameH.push(mat4(fx, 1.04 + k * 0.945, z)); }
      parts.handle.push(mat4(fx - s * 0.018, 1.06, z + s * 0.262));
    } else {
      const d = new T.Group(); d.position.set(fx, 0, z + 0.295); d.rotation.y = s * -0.06; room.add(d);
      const p = add(doorGeo, doorMat, -s * 0.29, 1.04, 0, d); p.castShadow = false;
      for (const k of [-1, 1]) { box(0.05, 1.94, 0.03, black, -s * (0.29 + k * 0.27), 1.04, 0, d); box(0.54, 0.05, 0.03, black, -s * 0.29, 1.04 + k * 0.945, 0, d); }
    }
    const name = (s < 0 ? 'A' : 'B') + String(i + 1).padStart(2, '0');
    const t = tex(256, 72, (g, w, h) => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#16181a'; g.font = '700 54px Barlow,Arial'; g.textAlign = 'center'; g.fillText(name, w / 2, 55); });
    const l = add(new T.PlaneGeometry(0.13, 0.036), M(0xffffff, 0.6, 0, { map: t }), fx - s * 0.018, H - 0.037, z, room, false); l.rotation.y = ry; tags.set(name, l);
  }
  const inst = (geo, mat, list, sh = true) => { const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = sh; m.receiveShadow = true; m.computeBoundingSphere(); room.add(m); return m; };
  inst(new T.BoxGeometry(D, 0.04, W - 0.004), black, parts.top); inst(new T.BoxGeometry(D, 0.1, W - 0.004), black, parts.foot); inst(new T.BoxGeometry(D, H - 0.06, 0.01), black, parts.side);
  inst(doorGeo, doorMat, parts.door, false); inst(new T.BoxGeometry(0.03, 1.94, 0.05), black, parts.frameV); inst(new T.BoxGeometry(0.03, 0.05, 0.59), black, parts.frameH);
  inst(new RoundedBoxGeometry(0.022, 0.2, 0.026, 3, 0.008), steel, parts.handle);

  /* câbles */
  const tube = (pts, r, mat, p = room, seg = 24) => { const m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(q => new T.Vector3(...q))), seg, r, 7), mat); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
  const cab = { b: M(0x1d5fa8, 0.5), g: M(0x8d9294, 0.55), y: M(0xe2b21b, 0.5), r: M(0xb3262b, 0.5), k: M(0x17191a, 0.6), w: M(0xd9dad6, 0.55) };

  /* baie réseau ouverte A06 */
  {
    const g = new T.Group(); g.position.set(-AX, 0, rz(NET)); g.rotation.y = Math.PI / 2; room.add(g);
    const list = [['patch'], ['sw', 'SW-CORE-01'], ['patch'], ['sw', 'SW-CORE-02'], ['fw'], ['blank'], ['patch'], ['sw', 'SW-ACC-01'], ['patch'], ['sw', 'SW-ACC-02'], ['vent'], ['srv1'], ['srv1'], ['srv2'], ['blank'], ['sff2'], ['srv2'], ['srv1'], ['vent'], ['nas'], ['nas'], ['blank'], ['srv2'], ['srv2'], ['srv1'], ['srv1'], ['blank'], ['blank'], ['blank']];
    let u = 0; const ys = [], cache = {};
    for (const [k, n] of list) { const h = size[k] || 1; if (u + h > 42) break; const y = 0.1 + (42 - u - h / 2) * U; ys.push(y); const front = n ? unit(k, n) : (cache[k] ||= unit(k)); add(new T.BoxGeometry(0.483, h * U - 0.0015, 0.42), [black, black, black, black, front, black], 0, y, -0.28, g); u += h; }
    const px = i => -0.2415 + (34 + i * 29.2 + 13) / PX / 1000, sx = i => -0.2415 + (96 + Math.floor(i / 6) * 132 + (i % 6) * 20 + 8) / PX / 1000;
    for (const [p, s, set] of [[0, 1, 'bbbg'], [2, 3, 'bgbb'], [6, 7, 'gggb'], [8, 9, 'yggb']]) for (let i = 0; i < 24; i++) {
      if (R() < 0.12) continue;
      const a = px(i), b = sx(i), y1 = ys[p] - 0.004, y2 = ys[s] + (i % 2 ? 0.004 : -0.011), out = R(0.035, 0.075), m = cab[R() < 0.05 ? 'r' : pick([...set])];
      for (const [x, y] of [[a, y1], [b, y2]]) box(0.0105, 0.009, 0.022, m, x, y, -0.062, g);
      tube([[a, y1, -0.055], [a, y1 - 0.002, -0.03], [a + (b - a) * 0.3 + R(-0.01, 0.01), y1 - 0.012 - R(0.02), -0.04 + out], [b, y2 + 0.003, -0.032], [b, y2, -0.055]], 0.0028, m, g, 18);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) tube([[s * (0.256 + R(0.02)), 1.95, -0.1 + R(-0.03, 0.03)], [s * (0.262 + R(0.012)), 1.5, -0.06 + R(0.03)], [s * (0.26 + R(0.014)), 1, -0.06 + R(0.03)], [s * (0.26 + R(0.014)), 0.3 + R(0.4), -0.1]], 0.0034, pick([cab.b, cab.g, cab.k, cab.b]), g, 20);
  }
  /* baie serveurs ouverte B10, un serveur sorti sur ses rails */
  {
    const g = new T.Group(); g.position.set(AX, 0, rz(SRV)); g.rotation.y = -Math.PI / 2; room.add(g);
    const kinds = ['patch', 'sw', 'blank', 'srv2', 'srv2', 'sff2', 'srv1', 'srv1', 'srv2', 'sff2', 'vent', 'nas', 'nas', 'srv1', 'srv1', 'srv2', 'srv2', 'blank', 'nas', 'srv1', 'srv1', 'blank', 'blank'], cache = {};
    let u = 0, n = 0;
    for (const k of kinds) {
      const h = size[k] || 1; if (u + h > 42) break; const y = 0.1 + (42 - u - h / 2) * U, out = n === 8 ? 0.4 : 0;
      add(new T.BoxGeometry(out ? 0.44 : 0.483, h * U - 0.0015, 0.7), [black, black, M(0x9da2a5, 0.35, 0.85), black, (cache[k] ||= unit(k)), black], 0, y, -0.42 + out, g);
      if (out) for (const s of [-1, 1]) box(0.01, 0.04, 0.55, steel, s * 0.228, y, 0.05, g);
      if (!out && k.startsWith('s') && k !== 'sw') for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.012, h * U * 0.7, 0.024, 2, 0.004), black, s * 0.232, y, -0.058, g);
      u += h; n++;
    }
  }

  /* chemins de câbles + goulotte fibre jaune */
  const yel = M(0xe8b90f, 0.42), wires = [];
  const wire = tex(64, 64, g => { g.clearRect(0, 0, 64, 64); g.fillStyle = '#c3c8ca'; g.fillRect(0, 0, 64, 7); g.fillRect(0, 0, 7, 64); }, { rep: [6, 110] });
  for (const s of [-1, 1]) {
    const x = s * 1.72, wm = M(0xffffff, 0.35, 0.8, { map: wire, transparent: true, side: T.DoubleSide, alphaTest: 0.25 });
    const b = add(new T.PlaneGeometry(0.5, N * W + 0.6), wm, x, 2.38, -N * W / 2); b.rotation.x = -Math.PI / 2;
    const side = wm.clone(); side.map = wire.clone(); side.map.repeat.set(110, 1);
    for (const k of [-1, 1]) { const m = add(new T.PlaneGeometry(N * W + 0.6, 0.09), side, x + k * 0.25, 2.425, -N * W / 2, room, false); m.rotation.y = Math.PI / 2; }
    for (let i = 0; i < 26; i++) { const ox = -0.21 + (i % 13) * 0.034, oy = 2.395 + (i > 12 ? 0.016 : 0), p = []; for (let z = 0.2; z > -N * W - 0.2; z -= 0.9) p.push([x + ox + R(-0.014, 0.014), oy + R(0.008), z]); tube(p, 0.009, pick([cab.b, cab.b, cab.g, cab.k, cab.w]), room, 60); }
    for (let z = -0.3; z > -N * W; z -= 1.8) for (const k of [-1, 1]) { const r = add(new T.CylinderGeometry(0.005, 0.005, 0.74, 6), steel, x + k * 0.26, 2.73, z); r.castShadow = false; }
    const yx = s * 1.34;
    box(0.13, 0.008, N * W + 0.4, yel, yx, 2.56, -N * W / 2); for (const k of [-1, 1]) box(0.007, 0.1, N * W + 0.4, yel, yx + k * 0.065, 2.61, -N * W / 2);
    for (let i = 1; i < N; i += 3) { const z = rz(i); box(0.1, 0.2, 0.1, yel, yx, 2.46, z); tube([[yx, 2.37, z], [yx + s * 0.02, 2.2, z], [yx + s * 0.06, H - 0.01, z]], 0.018, yel, room, 10); }
    for (let i = 0; i < N; i += 2) for (let j = 0; j < 5; j++) { const z = rz(i) + R(-0.06, 0.06); tube([[x + R(-0.1, 0.1), 2.4, z], [x + s * R(0.05), 2.3, z + R(-0.02, 0.02)], [x + R(-0.05, 0.05), H - 0.02, rz(i) + R(-0.05, 0.05)]], 0.008, pick([cab.b, cab.g, cab.k]), room, 10); }
  }

  /* chariot de maintenance et portable */
  const screens = {};
  {
    const g = new T.Group(); g.position.set(0.62, 0, -1.75); g.rotation.y = -0.28; room.add(g);
    const gm = M(0x5d6468, 0.45, 0.5);
    for (const y of [0.22, 0.62, 0.98]) add(new RoundedBoxGeometry(0.62, 0.03, 0.44, 3, 0.012), gm, 0, y, 0, g);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { add(new T.CylinderGeometry(0.013, 0.013, 0.9, 12), steel, a * 0.28, 0.54, b * 0.19, g); const w = add(new T.CylinderGeometry(0.05, 0.05, 0.028, 20), dark, a * 0.28, 0.05, b * 0.19, g); w.rotation.z = Math.PI / 2; }
    const alu = M(0xb4b8ba, 0.3, 0.9);
    add(new RoundedBoxGeometry(0.345, 0.014, 0.235, 3, 0.006), alu, -0.06, 1.004, 0.04, g);
    const kt = tex(512, 300, (c, w, h) => { c.fillStyle = '#a9adaf'; c.fillRect(0, 0, w, h); c.fillStyle = '#17191b'; for (let r = 0; r < 5; r++) for (let i = 0; i < 14; i++) c.fillRect(24 + i * 33.5, 16 + r * 33, 29, 28); c.fillStyle = '#9a9ea0'; c.fillRect(160, 196, 192, 92); });
    const kb = add(new T.PlaneGeometry(0.33, 0.2), M(0xffffff, 0.5, 0.3, { map: kt }), -0.06, 1.0118, 0.045, g, false); kb.rotation.x = -Math.PI / 2;
    const lid = new T.Group(); lid.position.set(-0.06, 1.011, -0.077); lid.rotation.x = -0.28; g.add(lid);
    add(new RoundedBoxGeometry(0.345, 0.228, 0.008, 3, 0.004), alu, 0, 0.114, -0.004, lid);
    screens.term = live(1024, 660, (c, w, h) => {
      const f = C.formations[0];
      kali(c, w, h, 33, ['$ whoami', C.nom, '$ cat formation.txt', ...(f ? [f.titre, [f.lieu, f.periode].filter(Boolean).join(', ')] : []), '$ ls competences/', C.motsCles, '$ ']);
      c.textAlign = 'right'; c.fillStyle = '#ffffff'; c.font = '700 150px Barlow,Arial'; fit(c, C.ecole, 984, 190, 400); c.font = '500 50px Barlow,Arial'; c.fillStyle = '#c9d0d3'; fit(c, C.campus, 984, 248, 400);
    });
    add(new T.PlaneGeometry(0.325, 0.2095), new T.MeshBasicMaterial({ map: screens.term }), 0, 0.116, 0.0006, lid, false);
    { /* badge d'accès avec la photo */
      const b = new T.Group(); b.position.set(-0.262, 1.0, 0.13); b.rotation.set(-0.6, 0.2, 0, 'YXZ'); g.add(b);
      const t = live(540, 860, (c, w, h) => { const im = pics.photo, [first, ...rest] = C.nom.split(' '); c.fillStyle = '#f6f7f6'; c.fillRect(0, 0, w, h); c.fillStyle = '#f0bd14'; c.fillRect(0, 0, w, 96); c.fillStyle = '#16191b'; c.textAlign = 'center'; c.font = '700 46px Barlow,Arial'; c.fillText('ACCÈS SALLE', w / 2, 64); if (im.naturalWidth) c.drawImage(im, 95, 126, 350, 424); c.font = '700 58px Barlow,Arial'; fit(c, first, w / 2, 626, 480); c.font = '700 58px Barlow,Arial'; fit(c, rest.join(' '), w / 2, 688, 480); c.font = '500 36px Barlow,Arial'; c.fillStyle = '#4b5458'; fit(c, C.badge, w / 2, 752, 480); c.font = '500 36px Barlow,Arial'; fit(c, `${C.ecole} ${C.campus}`, w / 2, 800, 480); });
      add(new RoundedBoxGeometry(0.098, 0.154, 0.004, 3, 0.002), M(0x77797a, 0.8), 0, 0.077, 0, b); add(new T.PlaneGeometry(0.094, 0.1497), M(0x8a8a8a, 0.85, 0, { map: t }), 0, 0.077, 0.0024, b, false);
      const st = box(0.05, 0.006, 0.1, dark, -0.262, 0.998, 0.085, g); st.rotation.y = 0.12;
      tube([[0, 0.15, 0], [-0.015, 0.16, -0.03], [-0.03, 0.1, -0.1], [0.01, 0.05, -0.15], [0.02, 0.12, -0.08], [0, 0.15, 0]], 0.0022, cab.b, b, 40);
    }
    add(new RoundedBoxGeometry(0.2, 0.07, 0.13, 3, 0.01), M(0xb3262b, 0.45), 0.12, 0.67, 0, g); add(new T.TorusGeometry(0.045, 0.007, 8, 24, Math.PI), dark, 0.12, 0.705, 0, g);
    for (let i = 0; i < 4; i++) { const t = add(new T.TorusGeometry(0.075, 0.011, 8, 32), [cab.b, cab.b, cab.g, cab.y][i], -0.15, 0.645 + i * 0.016, 0, g); t.rotation.x = Math.PI / 2; }
    const mug = add(new T.CylinderGeometry(0.036, 0.033, 0.085, 24), M(0xb9bab6, 0.35), 0.22, 1.037, -0.08, g); const an = add(new T.TorusGeometry(0.024, 0.005, 8, 20), M(0xf0f0ec, 0.25), 0.037, 0, 0, mug); an.castShadow = false;
    mug.scale.setScalar(1.2); mug.position.y = 1.046;
    { const hh = 0.05, arc = hh * 1.246 / 0.035, t = live(1024, Math.round(1024 / 1.246), (c, w, h) => { const im = pics.tasse; c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); if (im.naturalWidth) { const k = Math.min(w / im.naturalWidth, h / im.naturalHeight), a = im.naturalWidth * k, b = im.naturalHeight * k; c.drawImage(im, (w - a) / 2, (h - b) / 2, a, b); } });
      const l = add(new T.CylinderGeometry(0.0359, 0.0341, hh, 40, 1, true, -0.23 - arc / 2, arc), M(0xb9bab6, 0.35, 0, { map: t }), 0, 0, 0, mug, false); l.receiveShadow = true; }
    tube([[-0.23, 1.0, 0.02], [-0.33, 0.99, 0.05], [-0.36, 0.6, 0.1], [-0.4, 0.1, 0.05], [-0.7, 0.008, -0.3], [-1.3, 0.008, -0.8]], 0.003, cab.b, g, 50);
  }

  /* fond de salle : écran de suivi, porte vitrée, climatisation, extincteur */
  {
    const z = END + 0.03;
    box(1.5, 0.87, 0.05, dark, -0.82, 1.72, z + 0.03);
    screens.wall = live(1600, 900, (c, w, h) => {
      const year = x => Number((x.periode.match(/\d{4}/g) || ['0']).pop()), E = [...C.experiences].sort((a, b) => year(a) - year(b)).slice(-4).map(x => [year(x) ? String(year(x)) : '    ', x.titre, x.lieu]);
      kali(c, w, h, 52, ['$ cat experiences.log', ...E.flatMap(([y, a, b]) => [[[y + '  ', '#5fd7a7', 1], [a, '#f2cc60', 1]], [['      ' + b, '#eceef4']]])]);
    });
    add(new T.PlaneGeometry(1.45, 0.816), new T.MeshBasicMaterial({ map: screens.wall, color: 0xd8d8d8 }), -0.82, 1.72, z + 0.057, room, false);
    const al = M(0x8d9396, 0.35, 0.85), dx = 0.85;
    for (const k of [-1, 1]) box(0.07, 2.2, 0.09, al, dx + k * 0.53, 1.1, z + 0.03); box(1.13, 0.07, 0.09, al, dx, 2.2, z + 0.03);
    const cor = tex(512, 1024, (c, w, h) => { const l = c.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#e7ecec'); l.addColorStop(0.6, '#c3cbcc'); l.addColorStop(0.62, '#8b9496'); l.addColorStop(1, '#a6aeb0'); c.fillStyle = l; c.fillRect(0, 0, w, h); c.fillStyle = '#b1babc'; c.beginPath(); c.moveTo(0, 0); c.lineTo(170, 250); c.lineTo(170, 660); c.lineTo(0, 1024); c.fill(); c.fillStyle = '#d4dada'; c.beginPath(); c.moveTo(w, 0); c.lineTo(350, 250); c.lineTo(350, 660); c.lineTo(w, 1024); c.fill(); c.fillStyle = '#5d686c'; c.fillRect(215, 370, 90, 290); c.fillStyle = '#fff'; c.fillRect(230, 60, 60, 20); c.fillRect(240, 150, 42, 14); });
    add(new T.PlaneGeometry(0.99, 2.14), new T.MeshBasicMaterial({ map: cor, color: 0xcfd6d8 }), dx, 1.08, z + 0.012, room, false);
    add(new T.PlaneGeometry(0.99, 2.14), new T.MeshPhysicalMaterial({ color: 0xbfd0d2, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16 }), dx, 1.08, z + 0.04, room, false);
    for (const y of [0.98, 1.12]) box(0.99, 0.012, 0.004, white, dx, y, z + 0.044, room, false);
    const hd = add(new T.CylinderGeometry(0.014, 0.014, 0.5, 14), steel, dx - 0.4, 1.08, z + 0.1);
    add(new RoundedBoxGeometry(0.09, 0.15, 0.03, 3, 0.01), dark, dx - 0.68, 1.2, z + 0.02);
    box(0.05, 0.008, 0.002, new T.MeshBasicMaterial({ color: new T.Color(0.3, 3, 0.9) }), dx - 0.68, 1.245, z + 0.037, room, false);
    const ex = new T.MeshBasicMaterial({ map: tex(512, 220, (c, w, h) => { c.fillStyle = '#0c7a43'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '700 120px Barlow,Arial'; c.textAlign = 'center'; c.fillText('SORTIE', w / 2, 152); }) });
    box(0.42, 0.2, 0.05, white, dx, 2.48, z + 0.03); add(new T.PlaneGeometry(0.39, 0.168), ex, dx, 2.48, z + 0.057, room, false);
    const red = M(0xb01c20, 0.28, 0.1), fx = 1.98; add(new T.CylinderGeometry(0.075, 0.075, 0.42, 28), red, fx, 0.5, z + 0.12); add(new T.SphereGeometry(0.075, 24, 12, 0, 7, 0, 1.57), red, fx, 0.71, z + 0.12); box(0.04, 0.08, 0.04, dark, fx, 0.82, z + 0.12);
    const ac = M(0xc5c9c9, 0.5, 0.2);
    for (const s of [-1, 1]) { add(new RoundedBoxGeometry(0.85, 1.95, 1.4, 3, 0.02), ac, s * 3.1, 0.98, -12.1); }
  }
  for (const s of [-1, 1]) { const m = box(D, H, 0.012, black, s * (AX + D / 2), H / 2, 0.006); m.material = M(0x3a3f43, 0.42, 0.25); }

  /* LED qui clignotent */
  const LN = 520, dot = new T.CircleGeometry(0.0024, 8), leds = new T.InstancedMesh(dot, new T.MeshBasicMaterial(), LN), cols = [new T.Color(0.05, 1.3, 0.3), new T.Color(0.05, 1.3, 0.3), new T.Color(0.08, 0.5, 1.6), new T.Color(1.5, 0.6, 0.02)], off = new T.Color(0.02, 0.03, 0.02), kind = [];
  for (let i = 0; i < LN; i++) { const s = R() < 0.5 ? -1 : 1; let k = Math.floor(R(N)); if ((s < 0 && k === NET) || (s > 0 && k === SRV)) k++; leds.setMatrixAt(i, mat4(s * (AX + 0.086), 0.1 + (Math.floor(R(42)) + 0.3) * U, rz(k) + R(-0.21, 0.21), -s * Math.PI / 2)); kind.push(pick(cols)); leds.setColorAt(i, kind[i]); }
  leds.computeBoundingSphere(); room.add(leds);

  /* reflet : la salle retournée sous un sol légèrement translucide */
  const mir = room.clone(true); mir.scale.y = -1; mir.position.y = -0.004; mir.traverse(o => { o.castShadow = o.receiveShadow = false; }); scene.add(mir);

  /* lumière indirecte relevée dans la salle elle-même */
  renderer.shadowMap.needsUpdate = true;
  const hemi = new T.HemisphereLight(0xf2f6f8, 0x9a9c9a, 1.5); scene.add(hemi);
  const pg = new T.PMREMGenerator(renderer), tm = renderer.toneMapping; renderer.toneMapping = T.NoToneMapping;
  const env = pg.fromScene(scene, 0.015, 0.05, 40, { position: new T.Vector3(0, 1.5, -4.5) }); renderer.toneMapping = tm;
  scene.environment = env.texture; scene.environmentIntensity = 0.95; hemi.intensity = 0.28;
  const lamp = new T.PointLight(0xf4f8ff, 1.1, 5, 1.6); scene.add(lamp);
  return { scene, leds, kind, off, lamp };
}

/* ---------- visite ---------- */
const ST = {
  accueil: [[0, 1.58, 1.5], [0.05, 1.32, -7]],
  'a-propos': [[0.42, 1.42, -1.0], [0.56, 1.08, -1.8]],
  competences: [[-0.1, 1.68, rz(NET) - 0.28], [-1.2, 1.52, rz(NET)]],
  projets: [[-0.2, 1.72, rz(SRV) - 0.62], [1.15, 1.3, rz(SRV)]],
  experiences: [[-0.5, 1.62, -11.35], [-0.82, 1.68, END]],
  contact: [[0.5, 1.55, -10.9], [0.85, 1.35, END]],
};
Object.setPrototypeOf(ST, null);
const order = Object.keys(ST), panel = document.getElementById('panel');
let cur = 'accueil', G, cam, comp, gtao, bloom;
const P = new T.Vector3(...ST.accueil[0]), Q = new T.Vector3(...ST.accueil[1]);
let mv = null, yaw = 0, pit = 0, ty = 0, tp = 0, walk = 0, ox = 0, oy = 0, dirty = 3;

function show(id, push = true) {
  if (!ST[id]) id = 'accueil'; cur = id;
  for (const s of document.querySelectorAll('#panel section')) s.hidden = s.dataset.id !== id;
  for (const a of document.querySelectorAll('nav a')) a.getAttribute('href') === '#' + id ? (a.setAttribute('aria-current', 'page'), a.parentNode.scrollTo({ left: a.offsetLeft - 60 })) : a.removeAttribute('aria-current');
  document.body.dataset.view = id; document.getElementById('out').scrollTop = 0; document.getElementById('msg').textContent = ''; document.getElementById('ttl').textContent = 'constant@kali: ~/' + id;
  if (push && location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  if (!G) return;
  ty = tp = 0; walk = 0;
  const p1 = new T.Vector3(...ST[id][0]), q1 = new T.Vector3(...ST[id][1]), d = P.distanceTo(p1);
  if (still) { P.copy(p1); Q.copy(q1); yaw = pit = 0; mv = null; dirty = 3; return; }
  const mid = P.clone().lerp(p1, 0.5); mid.x = -0.1;
  mv = { t: 0, d: Math.min(3.4, 1.1 + d * 0.22), c: d > 2.5 ? new T.QuadraticBezierCurve3(P.clone(), mid, p1) : new T.LineCurve3(P.clone(), p1), q0: Q.clone(), q1 };
}
function layout() {
  const w = canvas.clientWidth, h = canvas.clientHeight, home = cur === 'accueil', wide = w > 820;
  return [home ? 0 : wide ? Math.min(560, w * 0.44) / 2 : 0, wide ? 0 : h * (home ? 0.2 : 0.26)];
}
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight; cam.aspect = w / h; cam.fov = w / h < 0.8 ? 72 : 56;
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); comp.setPixelRatio(pr); comp.setSize(w, h); dirty = 3;
}
let pr = Math.min(devicePixelRatio || 1, 1.75);
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, fwd = new T.Vector3();
function step(dt) {
  if (mv) { mv.t = Math.min(1, mv.t + dt / mv.d); const k = ease(mv.t); mv.c.getPoint(k, P); Q.lerpVectors(mv.q0, mv.q1, k); if (mv.t >= 1) mv = null; dirty = 2; }
  if (Math.abs(walk) > 0.001) { const dz = walk * Math.min(1, dt * 5); walk -= dz; const z = T.MathUtils.clamp(P.z + dz, -12.4, 2); Q.z += z - P.z; P.z = z; dirty = 2; }
  const k = Math.min(1, dt * 8); if (Math.abs(ty - yaw) + Math.abs(tp - pit) > 0.0004) { yaw += (ty - yaw) * k; pit += (tp - pit) * k; dirty = 2; }
  const [lx, ly] = layout(); if (Math.abs(lx - ox) + Math.abs(ly - oy) > 0.5) { const q = still ? 1 : Math.min(1, dt * 4); ox += (lx - ox) * q; oy += (ly - oy) * q; dirty = 2; }
  cam.position.copy(P); G.lamp.position.set(P.x * 0.4, 2.3, P.z - (cur === 'accueil' ? 1 : 0)); cam.up.set(0, 1, 0); cam.lookAt(Q); cam.rotation.order = 'YXZ'; cam.rotation.setFromQuaternion(cam.quaternion, 'YXZ'); cam.rotation.y += yaw; cam.rotation.x = T.MathUtils.clamp(cam.rotation.x + pit, -1.2, 1.2);
  const w = canvas.clientWidth, h = canvas.clientHeight; cam.setViewOffset(w, h, ox, oy, w, h);
}
let last = 0, blink = 0, slow = 0, fast = 0;
function frame(t) {
  requestAnimationFrame(frame); const raw = (t - last) / 1000, dt = Math.min(0.05, raw); last = t; step(dt);
  if (!still && t - blink > 110) { blink = t; for (let i = 0; i < 40; i++) { const j = Math.floor(Math.random() * G.kind.length); G.leds.setColorAt(j, Math.random() < 0.55 ? G.kind[j] : G.off); } G.leds.instanceColor.needsUpdate = true; dirty = Math.max(dirty, 1); }
  if (dirty > 0) {
    dirty--; comp.render();
    if (mv && raw < 0.5) { raw > 0.034 ? slow++ : fast++; if (slow > 25 && slow > fast) { slow = fast = 0; if (gtao.enabled) gtao.enabled = false; else if (pr > 0.8) { pr = Math.max(0.75, pr * 0.8); resize(); } } }
  }
}

async function start() {
  await Promise.race([Promise.all(['700 50px Barlow', '500 40px Barlow', '30px "Fira Code"', '700 30px "Fira Code"'].map(f => document.fonts.load(f))).catch(() => 0), new Promise(r => setTimeout(r, 2500))]);
  await loadPics(); await new Promise(r => setTimeout(r, 30));
  G = build();
  cam = new T.PerspectiveCamera(56, 1, 0.05, 40);
  comp = new EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
  comp.addPass(new RenderPass(G.scene, cam));
  gtao = new GTAOPass(G.scene, cam, 4, 4); gtao.updateGtaoMaterial({ radius: 0.28, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 12 }); gtao.blendIntensity = 0.85; comp.addPass(gtao);
  bloom = new UnrealBloomPass(new T.Vector2(4, 4), 0.16, 0.5, 1.15); comp.addPass(bloom); comp.addPass(new OutputPass());
  resize(); addEventListener('resize', resize);
  const id = location.hash.slice(1); if (ST[id]) { P.set(...ST[id][0]); Q.set(...ST[id][1]); }
  show(ST[id] ? id : 'accueil', false); mv = null; [ox, oy] = layout();
  let drag = null;
  canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, ty, tp]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!drag) return; ty = drag[2] + (e.clientX - drag[0]) * 0.003; tp = T.MathUtils.clamp(drag[3] + (e.clientY - drag[1]) * 0.0025, -0.7, 0.7); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { drag = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (!mv) walk = T.MathUtils.clamp(walk + e.deltaY * -0.004, -3, 3) * 1; }, { passive: false });
  addEventListener('keydown', e => {
    if (e.target.closest('input,textarea')) return;
    const i = order.indexOf(cur);
    if (e.key === 'ArrowRight') show(order[(i + 1) % order.length]); else if (e.key === 'ArrowLeft') show(order[(i + order.length - 1) % order.length]);
    else if (e.key === 'ArrowUp' && !e.target.closest('#panel')) walk -= 0.8; else if (e.key === 'ArrowDown' && !e.target.closest('#panel')) walk += 0.8; else if (e.key === 'Escape') show('accueil');
  });
  if (window.__test) { window.__shot = id => { show(id, false); P.set(...ST[id][0]); Q.set(...ST[id][1]); mv = null; yaw = pit = 0; [ox, oy] = layout(); step(0.016); comp.render(); }; window.__ready = 1; document.body.classList.add('ok'); return; }
  step(0.016); comp.render(); document.body.classList.add('ok'); requestAnimationFrame(frame);
}
const sites = () => ({ __proto__: null, site: C.site, biosse: C.site, linkedin: C.linkedin, github: C.github, cv: C.cv, lettre: C.lettre });
function siteOf(raw) {
  const t = raw.trim().replace(/^(open|xdg-open|firefox|curl|wget)\s+/i, ''), k = t.toLowerCase();
  const u = safe(sites()[k]); if (u) return u;
  if (!/^(https?:\/\/)?([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(t) || /^[^/]+\.(txt|log|jpg)$/i.test(t)) return null;
  try { return new URL(/^https?:/i.test(t) ? t : 'https://' + t).href; } catch (e) { return null; }
}
function go(url, m) {
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = url.replace(/^https:\/\//, '').replace(/\/$/, '');
  m.replaceChildren('Ouverture de ', a, "\nSi rien ne s'ouvre, clique sur le lien."); a.click();
}
document.getElementById('cli').addEventListener('submit', e => {
  e.preventDefault(); const i = document.getElementById('cmd'), m = document.getElementById('msg'), url = siteOf(i.value), v = i.value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); i.value = ''; if (!v) return; if (url) return go(url, m);
  const [c, ...q] = v.split(/\s+/), arg = (q[0] || '').replace(/^[.~]?\//, '').replace(/\.(txt|log)$/, '').replace(/\/$/, ''), to = { formation: 'a-propos', infos: 'a-propos', recherche: 'accueil', __proto__: null }[arg] || arg;
  if (ST[c]) show(c); else if ((c === 'cat' || c === 'cd') && ST[to]) show(to); else if (c === 'cd' && (!arg || arg === '..' || arg === '~') || c === 'exit') show('accueil');
  else if (c === 'clear') m.textContent = ''; else if (c === 'ls') m.textContent = order.slice(1).join('  '); else if (c === 'whoami') m.textContent = C.nom; else if (c === 'pwd') m.textContent = '/home/constant'; else if (c === 'bio' || c === 'biographie') go(`${location.origin}/biographie`, m); else if (c === 'version') m.textContent = 'portfolio 1.3 (16/12/2026)';
  else if (c === 'help') m.textContent = 'ls             liste des rubriques\ncat projets    ouvre une rubrique\nbiosse.fr      ouvre un site\ngithub, linkedin, cv, lettre\nwhoami, pwd    qui et où\nclear, exit    effacer, fermer';
  else m.textContent = c === 'cat' || c === 'cd' ? `${c}: ${arg || '?'}: fichier introuvable (tape ls)` : `${c}: commande introuvable (tape help)`;
});
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a) { e.preventDefault(); show(a.getAttribute('href').slice(1)); } });
addEventListener('hashchange', () => show(location.hash.slice(1), false));
document.addEventListener('click', async e => { const b = e.target.closest('#copy'); if (!b) return; try { await navigator.clipboard.writeText(C.email); b.textContent = 'Adresse copiée'; } catch (x) { b.textContent = 'Copie impossible'; } setTimeout(() => { b.textContent = "Copier l'adresse"; }, 2000); });

/* ---------- images des projets ---------- */
const zoom = document.getElementById('zoom'), Z = { list: [], i: 0 };
function zshow(i) {
  Z.i = (i + Z.list.length) % Z.list.length; const s = Z.list[Z.i], im = document.getElementById('zimg'), many = Z.list.length > 1;
  im.src = s.dataset.src; im.alt = document.getElementById('ztxt').textContent = s.dataset.t; document.getElementById('zn').textContent = `image ${Z.i + 1}/${Z.list.length}`;
  for (const b of ['zp', 'zs']) document.getElementById(b).hidden = !many;
}
document.addEventListener('click', e => { const s = e.target.closest('.shot'); if (s) { Z.list = [...s.parentNode.children]; zshow(Z.list.indexOf(s)); zoom.showModal(); } else if (e.target === zoom || e.target.id === 'zx') zoom.close(); else if (e.target.id === 'zp') zshow(Z.i - 1); else if (e.target.id === 'zs') zshow(Z.i + 1); });
zoom.addEventListener('keydown', e => { if (e.key.startsWith('Arrow')) { e.preventDefault(); if (Z.list.length > 1) zshow(Z.i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)); } if (e.key !== 'Tab') e.stopPropagation(); });

/* ---------- mise à jour en direct ---------- */
let live1 = false; // vrai si la page est servie par server.py
function paint() {
  const ph = src(C.photo), all = sections(C, ph, live1);
  document.querySelector('#home .out').innerHTML = home(C, ph);
  for (const s of document.querySelectorAll('#panel section')) s.innerHTML = all[s.dataset.id];
  document.title = `${C.nom} - Portfolio, ${C.badge}, ${C.ecole} ${C.campus}`;
}
async function apply(next) {
  C = next; const out = document.getElementById('out'), y = out.scrollTop; paint(); out.scrollTop = y;
  await loadPics(); for (const f of redraw) f(); dirty = 3;
}
const preview = location.search === '?apercu' && window.parent !== window;
async function follow() {
  let seen = JSON.stringify(C), wait = 3000;
  const read = async () => {
    const r = await fetch('data/portfolio.json', { cache: 'no-store' }); if (!r.ok) throw new Error(r.status);
    const n = await r.json(), t = JSON.stringify(n), srv = r.headers.get('X-Portfolio-Live') === '1'; if (t !== seen || srv !== live1) { seen = t; live1 = srv; await apply(n); }
    return srv;
  };
  try { if (!await read()) return; } catch (e) { return; } // hébergement statique : lu une seule fois
  const loop = async () => { if (!document.hidden) try { await read(); wait = 3000; } catch (e) { wait = Math.min(60000, wait * 2); } setTimeout(loop, wait); };
  setTimeout(loop, wait);
}
paint();
if (preview) {
  addEventListener('message', e => { if (e.origin !== location.origin || e.source !== window.parent) return; if (e.data?.contenu) apply(e.data.contenu); if (e.data?.vue) show(e.data.vue); });
  window.parent.postMessage('pret', location.origin);
} else if (location.protocol.startsWith('http')) follow();
show(location.hash.slice(1) || 'accueil', false);
if (renderer) start().catch(e => { console.error(e); document.body.classList.add('no3d'); });
