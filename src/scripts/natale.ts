// Natale a Piedelpoggio: parte col pulsante "Accendi il Natale".
// Luci 3D appese che dondolano quando ci passi vicino, cappellini sulle scritte, l'albero e i regali
// (saltano se li tocchi, ruotano scorrendo), palline appese nelle sezioni scure, neve che cade e si posa
// sulle lettere, sui bottoni, sulle foto e sugli oggetti ritagliati.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { gsap } from "gsap";

export type Natale = { spegni: () => Promise<void> };

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ modelli (fatti in Blender, compressi)
type Modelli = { hat: THREE.Group; gift: THREE.Group; tree: THREE.Group };
let modelli: Promise<Modelli> | null = null;
function carica(): Promise<Modelli> {
  if (!modelli) {
    const L = new GLTFLoader();
    L.setMeshoptDecoder(MeshoptDecoder);
    const ld = (f: string) => L.loadAsync(`/home/3d/${f}.glb`).then((g) => g.scene as THREE.Group);
    modelli = Promise.all([ld("cappello"), ld("regalo"), ld("albero")]).then(([hat, gift, tree]) => {
      hat.traverse((o: any) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.name === "velluto") Object.assign(m, { roughness: 0.75, sheen: 0.35 }), m.color.setHex(0xa3121c), m.sheenColor.setHex(0xff8a8a);
        if (m.name === "pelo") m.sheen = 0.3;
      });
      tree.traverse((o: any) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.name === "abete") (m.vertexColors = true), (m.roughness = 0.85);
        if (m.name === "oro") m.color.setHex(0xffc24a), m.emissive.setHex(0xffa630), (m.emissiveIntensity = 1.3), (m.metalness = 0.6), (m.roughness = 0.25);
      });
      return { hat, gift, tree };
    });
    modelli.catch(() => (modelli = null));
  }
  return modelli;
}
// si può scaricare in anticipo, appena la pagina è pronta
export const precarica = () => carica().catch(() => {});

// ------------------------------------------------------------------ piccole texture disegnate qui
function tex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  draw(cv.getContext("2d")!, size);
  return cv;
}
const alone = (c: CanvasRenderingContext2D, s: number) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,255,255,.55)");
  g.addColorStop(0.45, "rgba(255,255,255,.16)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
};
const fiocco = (c: CanvasRenderingContext2D, s: number) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,.85)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
};
const scintilla = (c: CanvasRenderingContext2D, s: number) => {
  const h = s / 2;
  const g = c.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, "rgba(255,236,180,1)");
  g.addColorStop(0.3, "rgba(255,196,90,.5)");
  g.addColorStop(1, "rgba(255,170,60,0)");
  c.fillStyle = g;
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 ? h * 0.22 : h;
    c.lineTo(h + Math.cos(a) * r, h + Math.sin(a) * r);
  }
  c.fill();
};
// carte da regalo nei colori del paese
const carte: [string, string, (c: CanvasRenderingContext2D, s: number) => void][] = [
  ["#efe3cc", "#c8902e", (c, s) => { c.fillStyle = "#efe3cc"; c.fillRect(0, 0, s, s); c.strokeStyle = "#d4a24a"; c.lineWidth = s / 18; for (let i = -s; i < 2 * s; i += s / 6) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + s, s); c.stroke(); } }],
  ["#1f5a3c", "#f3e7cf", (c, s) => { c.fillStyle = "#1f5a3c"; c.fillRect(0, 0, s, s); c.fillStyle = "#f3e7cf"; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.beginPath(); c.arc((x + (y % 2) * 0.5) * (s / 8), (y + 0.5) * (s / 8), s / 48, 0, 7); c.fill(); } }],
  ["#1d3350", "#e2b552", (c, s) => { c.fillStyle = "#1d3350"; c.fillRect(0, 0, s, s); c.fillStyle = "#e2b552"; for (let i = 0; i < 26; i++) { const x = ((i * 97) % 100) / 100 * s, y = ((i * 61) % 100) / 100 * s, r = s / 40; c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5; const rr = k % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.fill(); } }],
  ["#8f1d2b", "#e8c66a", (c, s) => { c.fillStyle = "#8f1d2b"; c.fillRect(0, 0, s, s); c.fillStyle = "rgba(255,255,255,.06)"; for (let i = 0; i < s; i += s / 10) c.fillRect(i, 0, s / 20, s); }],
  ["#f5efe4", "#1f5a3c", (c, s) => { c.fillStyle = "#f5efe4"; c.fillRect(0, 0, s, s); c.fillStyle = "rgba(176,101,29,.35)"; for (let i = 0; i < s; i += s / 4) { c.fillRect(i, 0, s / 8, s); c.fillRect(0, i, s, s / 8); } }],
];

// ------------------------------------------------------------------ profilo delle lettere: dove si posa la neve
const gcv = document.createElement("canvas");
const gctx = gcv.getContext("2d", { willReadFrequently: true })!;
const gcache = new Map<string, { adv: number; cols: Float32Array; W: number; S: number }>();
function allarga(s: string) {
  const v = parseFloat(s);
  if (isNaN(v)) return s || "normal";
  if (v <= 56) return "ultra-condensed";
  if (v <= 68.75) return "extra-condensed";
  if (v <= 81.25) return "condensed";
  if (v <= 93.75) return "semi-condensed";
  if (v <= 106.25) return "normal";
  return "semi-expanded";
}
function glifo(ch: string, cs: CSSStyleDeclaration) {
  const key = ch + "|" + cs.fontFamily + "|" + cs.fontWeight + "|" + cs.fontStretch;
  const hit = gcache.get(key);
  if (hit) return hit;
  const S = 120;
  const set = () => {
    gctx.font = `${cs.fontWeight} ${S}px ${cs.fontFamily}`;
    (gctx as any).fontStretch = allarga(cs.fontStretch);
    gctx.textBaseline = "alphabetic";
  };
  set();
  const m = gctx.measureText(ch);
  const asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
  const W = Math.ceil(m.width) + 8, H = Math.ceil(asc + desc) + 8;
  gcv.width = W;
  gcv.height = H;
  set();
  gctx.fillStyle = "#000";
  gctx.fillText(ch, 4, 4 + asc);
  const d = gctx.getImageData(0, 0, W, H).data;
  const cols = new Float32Array(W).fill(NaN);
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++)
      if (d[(y * W + x) * 4 + 3] > 110) {
        cols[x] = y - 4;
        break;
      }
  const g = { adv: m.width, cols, W, S };
  gcache.set(key, g);
  return g;
}

type Car = { node: Text; i: number; ch: string; r: DOMRect; el: HTMLElement; cs: CSSStyleDeclaration; fs: number };
function caratteri(root: Element): Car[] {
  const out: Car[] = [];
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const rg = document.createRange();
  let n: Node | null;
  while ((n = tw.nextNode())) {
    const t = n as Text;
    const el = t.parentElement!;
    if (!el || el.closest("svg")) continue;
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    const s = t.data;
    for (let i = 0; i < s.length; i++) {
      if (/\s/.test(s[i])) continue;
      rg.setStart(t, i);
      rg.setEnd(t, i + 1);
      const r = rg.getClientRects()[0];
      if (!r || r.width < 1) continue;
      const ch = cs.textTransform === "uppercase" ? s[i].toUpperCase() : s[i];
      out.push({ node: t, i, ch, r, el, cs, fs });
    }
  }
  return out;
}
// la cima del glifo a ogni colonna, misurata dal bordo alto del carattere
function cime(c: Car, step: number) {
  const g = glifo(c.ch, c.cs);
  const k = c.fs / g.S;
  const n = Math.max(2, Math.floor(c.r.width / step));
  const tops = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * (c.r.width / n);
    const cx = Math.round(4 + (x / c.r.width) * g.adv);
    let v = g.cols[clamp(cx, 0, g.W - 1)];
    // le colonne vicine aiutano sui bordi sottili
    if (isNaN(v)) v = Math.min(g.cols[clamp(cx - 1, 0, g.W - 1)] || NaN, g.cols[clamp(cx + 1, 0, g.W - 1)] || NaN);
    tops[i] = isNaN(v) ? NaN : v * k;
  }
  return { tops, dx: c.r.width / n };
}
// il punto più alto nella parte centrale della lettera: lì si appoggiano cappelli, albero e regali
function appoggio(c: Car) {
  const { tops, dx } = cime(c, 2);
  let best = Infinity;
  const a = Math.floor(tops.length * 0.25), b = Math.ceil(tops.length * 0.75);
  for (let i = a; i < b; i++) if (!isNaN(tops[i]) && tops[i] < best) best = tops[i];
  if (!isFinite(best)) best = c.fs * 0.2;
  return { x: c.r.left + c.r.width / 2, y: c.r.top + best, w: c.r.width, dx };
}

// ------------------------------------------------------------------ ancore: elementi della pagina a cui gli oggetti restano attaccati
type Ancora = { el: Element; r: DOMRect; f: number; mask: Ancora | null };
const maschera = (a: Ancora, f: number) => {
  // le righe dei titoli entrano da sotto una maschera: finché sono nascoste, niente neve né oggetti
  if (!a.mask) return true;
  const m = rett(a.mask, f);
  const r = rett(a, f);
  return r.top > m.top - 2 - r.height * 0.3 && r.top < m.bottom - r.height * 0.6;
};
let frameNo = 0;
function rett(a: Ancora, f = frameNo) {
  if (a.f !== f) {
    a.r = a.el.getBoundingClientRect();
    a.f = f;
  }
  return a.r;
}

// ==================================================================================================
export async function accendi(opt: { reduce: boolean }): Promise<Natale> {
  const reduce = opt.reduce;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const M = await carica();
  await document.fonts?.ready;

  const larg = () => document.documentElement.clientWidth || innerWidth;
  let vw = larg(), vh = innerHeight;
  let mob = vw <= 760;
  const ancore = new Map<Element, Ancora>();
  const ancora = (el: Element): Ancora => {
    let a = ancore.get(el);
    if (!a) {
      const mk = el.closest(".ln-mask");
      a = { el, r: el.getBoundingClientRect(), f: -1, mask: mk && mk !== el ? ancora(mk) : null };
      ancore.set(el, a);
    }
    return a;
  };

  // -------------------------------------------------------------- tela 3D
  const cv3 = document.createElement("canvas");
  cv3.className = "xm-3d";
  cv3.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({ canvas: cv3, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mob ? 1.6 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight(0xffe3c0, 2.1);
  key.position.set(-0.45, 1, 0.75);
  scene.add(key, new THREE.HemisphereLight(0xc6d6ff, 0x3a2418, 0.55));
  // prospettiva stretta: gli oggetti in alto o in basso non si vedono da sotto
  const FOV = 14;
  const cam = new THREE.PerspectiveCamera(FOV, vw / vh, 1, 40000);
  const dimensiona = () => {
    cam.aspect = vw / vh;
    const d = vh / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    cam.position.set(0, 0, d);
    cam.near = d * 0.5;
    cam.far = d * 2;
    cam.updateProjectionMatrix();
    renderer.setSize(vw, vh, true);
  };
  dimensiona();
  // da coordinate dello schermo (px) al mondo 3D: sul piano z=0 un'unità vale un pixel
  const mondo = (x: number, y: number, v: THREE.Vector3) => v.set(x - vw / 2, vh / 2 - y, 0);

  // -------------------------------------------------------------- tela della neve
  const cvn = document.createElement("canvas");
  cvn.className = "xm-neve";
  cvn.setAttribute("aria-hidden", "true");
  const ctx = cvn.getContext("2d")!;
  const sdpr = Math.min(devicePixelRatio, 2);
  const dimNeve = () => {
    cvn.width = Math.round(vw * sdpr);
    cvn.height = Math.round(vh * sdpr);
    cvn.style.width = vw + "px";
    cvn.style.height = vh + "px";
  };
  dimNeve();
  document.body.append(cv3, cvn);
  // la neve sulla scritta grande sta dietro la chiesa: una tela dentro l'apertura, tra la scritta e la chiesa
  const heroEl = $("#hero");
  const cvh = document.createElement("canvas");
  cvh.className = "xm-neve-hero";
  cvh.setAttribute("aria-hidden", "true");
  const hctx = cvh.getContext("2d")!;
  const dimHero = () => {
    if (!heroEl) return;
    cvh.width = Math.round(heroEl.clientWidth * sdpr);
    cvh.height = Math.round(heroEl.clientHeight * sdpr);
  };
  dimHero();
  heroEl?.appendChild(cvh);

  const sprAlone = new THREE.CanvasTexture(tex(128, alone));
  sprAlone.colorSpace = THREE.SRGBColorSpace;
  const sprFiocco = tex(32, fiocco);
  const sprScint = tex(32, scintilla);

  // -------------------------------------------------------------- puntatore e scorrimento
  const P = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, on: false, dist: 0 };
  const muovi = (x: number, y: number) => {
    const t = performance.now();
    if (P.on && t > P.t) {
      const dt = Math.max(8, t - P.t) / 1000;
      P.vx = P.vx * 0.4 + ((x - P.x) / dt) * 0.6;
      P.vy = P.vy * 0.4 + ((y - P.y) / dt) * 0.6;
      P.dist += Math.hypot(x - P.x, y - P.y);
    }
    P.x = x;
    P.y = y;
    P.t = t;
    P.on = true;
  };
  const onPM = (e: PointerEvent) => muovi(e.clientX, e.clientY);
  const onTM = (e: TouchEvent) => e.touches[0] && muovi(e.touches[0].clientX, e.touches[0].clientY);
  const onOut = (e: PointerEvent) => !e.relatedTarget && (P.on = false);
  addEventListener("pointermove", onPM, { passive: true });
  addEventListener("touchmove", onTM, { passive: true });
  addEventListener("touchstart", onTM, { passive: true });
  document.addEventListener("pointerout", onOut);
  let lastY = scrollY, sV = 0, sA = 0;

  // -------------------------------------------------------------- luci appese
  const lampGeo = new THREE.LatheGeometry(
    [[0, -6], [3.1, -6.4], [4.7, -9], [5.5, -12.6], [5.2, -16.2], [4.2, -19.6], [2.6, -22.6], [0.9, -24.3], [0, -24.6]].map(([x, y]) => new THREE.Vector2(x, y)),
    14
  );
  const portaGeo = new THREE.CylinderGeometry(3.2, 2.9, 6.6, 10).translate(0, -3.3, 0);
  const filoGeo = new THREE.CylinderGeometry(1.15, 1.15, 1, 5);
  const aloneGeo = new THREE.PlaneGeometry(1, 1);
  const tinte = [0xffb347, 0xff4a3d, 0x37d47a, 0x4aa8ff, 0xffe3a0, 0xffb347, 0xff4a3d, 0xffe3a0];

  type Fila = {
    a: Ancora; chiodi: [number, number][]; n: number; x: Float32Array; y: Float32Array; z: Float32Array;
    ox: Float32Array; oy: Float32Array; oz: Float32Array; pin: Uint8Array; rest: Float32Array;
    lamp: number[]; th: Float32Array; tw: Float32Array; ps: Float32Array; pw: Float32Array; avx: Float32Array; avy: Float32Array;
    col: THREE.Color[]; fase: Float32Array; acc: Float32Array; w0: number; l0: number; vis: boolean;
  };
  const file: Fila[] = [];
  const PASSO = 13;
  function fila(el: Element | null, chiodi: [number, number][], slack: number) {
    if (!el) return;
    const a = ancora(el);
    const r = rett(a, -2);
    const pts: { x: number; y: number; pin: boolean; rest: number }[] = [];
    for (let k = 0; k < chiodi.length - 1; k++) {
      const [ax, ay] = [chiodi[k][0] * r.width, chiodi[k][1]];
      const [bx, by] = [chiodi[k + 1][0] * r.width, chiodi[k + 1][1]];
      const L = Math.hypot(bx - ax, by - ay);
      const n = Math.max(3, Math.round((L * slack) / PASSO));
      for (let i = k ? 1 : 0; i <= n; i++) {
        const t = i / n;
        pts.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t - (reduce ? 0 : 70), pin: i === 0 || i === n, rest: (L * slack) / n });
      }
    }
    const n = pts.length;
    const f: Fila = {
      a, chiodi, n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), ox: new Float32Array(n), oy: new Float32Array(n), oz: new Float32Array(n),
      pin: new Uint8Array(n), rest: new Float32Array(n), lamp: [], th: new Float32Array(0), tw: new Float32Array(0), ps: new Float32Array(0), pw: new Float32Array(0),
      avx: new Float32Array(0), avy: new Float32Array(0), col: [], fase: new Float32Array(0), acc: new Float32Array(0), w0: r.width, l0: 0, vis: true,
    };
    pts.forEach((p, i) => {
      f.x[i] = f.ox[i] = p.x;
      f.y[i] = f.oy[i] = p.pin ? p.y + (reduce ? 0 : 70) : p.y;
      f.pin[i] = p.pin ? 1 : 0;
      f.rest[i] = p.rest;
    });
    for (let i = 2; i < n - 1; i += 3) if (!f.pin[i] && !f.pin[i - 1] && !f.pin[i + 1]) f.lamp.push(i);
    const m = f.lamp.length;
    f.th = new Float32Array(m); f.tw = new Float32Array(m); f.ps = new Float32Array(m); f.pw = new Float32Array(m);
    f.avx = new Float32Array(m); f.avy = new Float32Array(m); f.fase = new Float32Array(m); f.acc = new Float32Array(m);
    for (let j = 0; j < m; j++) {
      f.col.push(new THREE.Color(tinte[(j + file.length * 3) % tinte.length]));
      f.fase[j] = rnd(0, 6.28);
      f.th[j] = rnd(-0.3, 0.3);
      f.acc[j] = reduce ? 1 : 0;
    }
    file.push(f);
  }
  const hero = $("#hero"), festeEl = $("#feste"), parEl = $("#partecipa"), ftEl = $(".ft");
  const costruisciFile = () => {
    file.length = 0;
    const y0 = mob ? 4 : 2;
    fila(hero, mob ? [[-0.06, y0], [0.5, y0], [1.06, y0]] : [[-0.03, y0], [0.2, y0], [0.42, y0], [0.63, y0], [0.83, y0], [1.03, y0]], mob ? 1.06 : 1.04);
    if (festeEl && getComputedStyle(festeEl).display !== "none") fila(festeEl, mob ? [[-0.06, 0], [0.5, 0], [1.06, 0]] : [[-0.02, 0], [0.33, 0], [0.67, 0], [1.02, 0]], 1.05);
    fila(parEl, mob ? [[-0.06, 0], [0.5, 0], [1.06, 0]] : [[-0.02, 0], [0.26, 0], [0.52, 0], [0.76, 0], [1.02, 0]], 1.045);
    fila(ftEl, mob ? [[-0.06, 0], [0.5, 0], [1.06, 0]] : [[-0.02, 0], [0.25, 0], [0.5, 0], [0.75, 0], [1.02, 0]], 1.045);
  };
  costruisciFile();
  const maxSeg = 900, maxLamp = 320;
  const matFilo = new THREE.MeshStandardMaterial({ color: 0x173222, roughness: 0.6 });
  const matPorta = new THREE.MeshStandardMaterial({ color: 0x1d3b27, roughness: 0.45, metalness: 0.2 });
  const matVetro = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matAlone = new THREE.MeshBasicMaterial({ map: sprAlone, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const iFilo = new THREE.InstancedMesh(filoGeo, matFilo, maxSeg);
  const iPorta = new THREE.InstancedMesh(portaGeo, matPorta, maxLamp);
  const iVetro = new THREE.InstancedMesh(lampGeo, matVetro, maxLamp);
  const iAlone = new THREE.InstancedMesh(aloneGeo, matAlone, maxLamp);
  for (const im of [iFilo, iPorta, iVetro, iAlone]) {
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(im);
  }
  iVetro.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxLamp * 3), 3);
  iAlone.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxLamp * 3), 3);
  iAlone.renderOrder = 2;

  // -------------------------------------------------------------- oggetti appoggiati sulle lettere: cappellini, albero, regali
  type Ogg = {
    g: THREE.Group; inner: THREE.Object3D; a: Ancora; ox: number; oy: number; s: number;
    tipo: "cap" | "albero" | "regalo"; th: number; tw: number; dy: number; vy: number; sq: number; sv: number; spin: number; spinT: number;
    base: number; dir: number; tilt: number; vis: boolean; pick: THREE.Object3D[]; luci?: THREE.InstancedMesh; luciCol?: THREE.Color[]; luciF?: Float32Array; ent: { v: number };
    salto?: number;
  };
  const oggetti: Ogg[] = [];
  const hatBox = new THREE.Box3().setFromObject(M.hat);
  const giftBox = new THREE.Box3().setFromObject(M.gift);
  const treeBox = new THREE.Box3().setFromObject(M.tree);
  const giftMats = carte.map(([, nastro, draw]) => {
    const t = new THREE.CanvasTexture(tex(256, draw));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return { carta: new THREE.MeshStandardMaterial({ map: t, roughness: 0.42 }), nastro: new THREE.MeshPhysicalMaterial({ color: nastro, roughness: 0.3, sheen: 0.6, sheenColor: new THREE.Color(0xffffff) }) };
  });

  function nuovo(tipo: Ogg["tipo"], c: Car, opts: { scala?: number; tilt?: number; dir?: number; variante?: number; at?: number } = {}): Ogg {
    const pt = appoggio(c);
    const a = ancora(c.el);
    const ar = rett(a, -3);
    const g = new THREE.Group();
    let inner: THREE.Object3D, s = 1;
    const pick: THREE.Object3D[] = [];
    let luci: THREE.InstancedMesh | undefined, luciCol: THREE.Color[] | undefined, luciF: Float32Array | undefined;
    if (tipo === "cap") {
      inner = M.hat.clone(true);
      s = (Math.max(pt.w, c.fs * 0.5) * (opts.scala ?? 1.05)) / (hatBox.max.z - hatBox.min.z);
      inner.position.set(0, -hatBox.min.y - 0.06, 0);
      if (opts.dir === -1) inner.rotation.y = Math.PI;
    } else if (tipo === "regalo") {
      const gm = giftMats[(opts.variante ?? 0) % giftMats.length];
      inner = M.gift.clone(true);
      inner.traverse((o: any) => {
        if (!o.isMesh) return;
        if (o.material.name === "carta") o.material = gm.carta;
        else if (o.material.name === "nastro") o.material = gm.nastro;
        pick.push(o);
      });
      s = (opts.scala ?? 0.5) * c.fs / (giftBox.max.x - giftBox.min.x);
      inner.position.y = -giftBox.min.y;
    } else {
      inner = M.tree.clone(true);
      s = ((opts.scala ?? 1.15) * c.fs * 0.72) / (treeBox.max.y - treeBox.min.y);
      inner.position.y = -treeBox.min.y - 0.04;
      inner.traverse((o: any) => o.isMesh && pick.push(o));
      // palline e lucine sui rami, appoggiate dove il raggio incontra l'albero
      inner.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      inner.traverse((o: any) => o.isMesh && /livello/.test(o.name) && meshes.push(o));
      const rc = new THREE.Raycaster();
      const sul = (k: number, N: number, giro: number, sfasa: number) => {
        const t = (k + 0.5) / N;
        const y = 0.5 + t * 2.15 + inner.position.y;
        const ang = k * giro + sfasa;
        const o = new THREE.Vector3(Math.cos(ang) * 3, y, Math.sin(ang) * 3);
        rc.set(o, new THREE.Vector3(-Math.cos(ang), -0.12, -Math.sin(ang)).normalize());
        const h = rc.intersectObjects(meshes, false)[0];
        return h ? h.point.add(h.face!.normal.clone().transformDirection(h.object.matrixWorld).multiplyScalar(0.035)) : null;
      };
      const pall = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.085, 16, 12),
        new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 }),
        30
      );
      const pc = [0xd9a441, 0x8a1c2b, 0xc9d6e6, 0xb8643a, 0xe9cf8a];
      let np = 0;
      for (let k = 0; k < 30; k++) {
        const p = sul(k, 30, 2.39996, 0.4);
        if (!p) continue;
        pall.setMatrixAt(np, new THREE.Matrix4().compose(p.sub(inner.position), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1).multiplyScalar(0.75 + (k % 3) * 0.18)));
        pall.setColorAt(np, new THREE.Color(pc[k % pc.length]));
        np++;
      }
      pall.count = np;
      inner.add(pall);
      luci = new THREE.InstancedMesh(new THREE.SphereGeometry(0.038, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 90);
      luciCol = [];
      let nl = 0;
      for (let k = 0; k < 90; k++) {
        const p = sul(k, 90, 0.52, 1.7);
        if (!p) continue;
        luci.setMatrixAt(nl, new THREE.Matrix4().makeTranslation(p.sub(inner.position)));
        luciCol.push(new THREE.Color(k % 4 === 0 ? 0xffd27a : k % 4 === 1 ? 0xfff1d0 : k % 4 === 2 ? 0xffb347 : 0xffe9b0));
        luci.setColorAt(nl, luciCol[nl]);
        nl++;
      }
      luci.count = nl;
      luciF = new Float32Array(nl).map(() => rnd(0, 6.28));
      inner.add(luci);
      // il bagliore della stella
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprAlone, color: 0xffc860, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      sp.position.set(0, 2.86, 0.05);
      sp.scale.setScalar(1.5);
      inner.add(sp);
    }
    g.add(inner);
    g.scale.setScalar(s);
    scene.add(g);
    const o: Ogg = {
      g, inner, a, ox: pt.x - ar.left, oy: pt.y - ar.top, s, tipo, th: 0, tw: 0, dy: reduce ? 0 : -(vh * 0.7 + rnd(0, 200)), vy: 0, sq: 1, sv: 0,
      spin: 0, spinT: 0, base: opts.tilt ?? 0, dir: opts.dir ?? 1, tilt: opts.tilt ?? 0, vis: true, pick, luci, luciCol, luciF, ent: { v: reduce ? 1 : 0 },
    };
    if (tipo === "regalo") o.base = rnd(-0.6, 0.6);
    if (!reduce) {
      // entrano dall'alto e rimbalzano dove si appoggiano
      gsap.to(o, { dy: 0, duration: 1.3, delay: opts.at ?? 0.3, ease: "bounce.out" });
      gsap.to(o.ent, { v: 1, duration: 0.5, delay: opts.at ?? 0.3 });
    }
    oggetti.push(o);
    return o;
  }

  // cappelli, albero e regali: le lettere che li reggono
  const esclusi = new Set<string>();
  const kc = (c: Car) => c.node.data + "#" + c.i + "@" + Math.round(c.r.left) + "," + Math.round(c.r.top);
  function costruisciOggetti() {
    for (const o of oggetti) scene.remove(o.g);
    oggetti.length = 0;
    esclusi.clear();
    const hw = $("#hero-word");
    const hc = hw ? caratteri(hw) : [];
    if (hc.length >= 12) {
      const cap = (c: Car, o: Parameters<typeof nuovo>[2]) => (esclusi.add(kc(c)), nuovo("cap", c, o));
      if (mob) {
        // telefono: "PIEDEL" sopra, "POGGIO" sotto. Albero sulla D, regalo sulla E, cappello sulla L
        nuovo("albero", hc[3], { scala: 1.25, at: 0.15 });
        nuovo("regalo", hc[4], { scala: 0.42, variante: 1, at: 0.55 });
        nuovo("regalo", hc[2], { scala: 0.34, variante: 0, at: 0.7 });
        cap(hc[5], { scala: 1.15, tilt: 0.2, dir: -1, at: 0.35 });
      } else {
        nuovo("albero", hc[3], { scala: 1.12, at: 0.15 });
        nuovo("regalo", hc[2], { scala: 0.36, variante: 0, at: 0.55 });
        nuovo("regalo", hc[4], { scala: 0.42, variante: 1, at: 0.65 });
        nuovo("regalo", hc[4], { scala: 0.26, variante: 3, at: 0.8 }).ox += hc[4].r.width * 0.42;
        cap(hc[0], { scala: 1.12, tilt: -0.16, dir: 1, at: 0.3 });
        cap(hc[hc.length - 1], { scala: 1.12, tilt: 0.18, dir: -1, at: 0.42 });
      }
    }
    // titoli delle sezioni: un cappello sulla prima lettera
    for (const sel of ["#feste h2", "#storia h2", "#partecipa h2"]) {
      const h = $(sel);
      if (!h || !h.offsetParent) continue;
      const cs = caratteri(h);
      if (!cs.length) continue;
      // sull'ultima lettera della prima riga: sopra la prima c'è l'occhiello della sezione
      let k = 0;
      while (k + 1 < cs.length && Math.abs(cs[k + 1].r.top - cs[0].r.top) < 3) k++;
      esclusi.add(kc(cs[k]));
      nuovo("cap", cs[k], { scala: 1.12, tilt: 0.2, dir: -1, at: 0.2 });
    }
    // regali sul titolo delle feste e sulla scritta del piede
    const fh = $("#feste h2");
    if (fh && fh.offsetParent) {
      const cs = caratteri(fh);
      if (cs.length > 4) {
        nuovo("regalo", cs[cs.length - 1], { scala: 0.55, variante: 2, at: 0.3 });
        nuovo("regalo", cs[cs.length - 3], { scala: 0.42, variante: 4, at: 0.45 });
      }
    }
    const fw = $("#ft-word");
    if (fw) {
      const cs = caratteri(fw);
      if (cs.length >= 12) {
        esclusi.add(kc(cs[0]));
        nuovo("cap", cs[0], { scala: 1.1, tilt: -0.22, dir: -1, at: 0.2 });
        nuovo("albero", cs[mob ? 9 : 10], { scala: 0.95, at: 0.2 });
        nuovo("regalo", cs[5], { scala: 0.32, variante: 3, at: 0.4 });
        nuovo("regalo", cs[6], { scala: 0.26, variante: 0, at: 0.5 });
      }
    }
  }
  costruisciOggetti();

  // -------------------------------------------------------------- palline appese nelle sezioni scure
  type Pallina = { a: Ancora; fx: number; L: number; R: number; th: number; tw: number; ps: number; pw: number; spin: number; g: THREE.Group; filo: THREE.Mesh; len: { v: number } };
  const palline: Pallina[] = [];
  const pallGeo = new THREE.SphereGeometry(1, 32, 24);
  const capGeo = new THREE.CylinderGeometry(0.24, 0.27, 0.22, 16);
  const anelloGeo = new THREE.TorusGeometry(0.1, 0.03, 8, 16);
  const matOro = new THREE.MeshStandardMaterial({ color: 0xd8b36a, metalness: 1, roughness: 0.28 });
  const matSpago = new THREE.MeshBasicMaterial({ color: 0xe8d3a0 });
  const colPall = [0xd9a441, 0x8a1c2b, 0x1f5a3c, 0xbfcad8, 0xb8643a];
  function pallina(el: Element | null, fx: number, L: number, R: number, ci: number) {
    if (!el) return;
    const g = new THREE.Group();
    const m = new THREE.Mesh(pallGeo, new THREE.MeshPhysicalMaterial({ color: colPall[ci % colPall.length], metalness: 0.9, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 }));
    m.position.y = -1;
    const cap = new THREE.Mesh(capGeo, matOro);
    cap.position.y = -0.04;
    const an = new THREE.Mesh(anelloGeo, matOro);
    an.position.y = 0.1;
    const inner = new THREE.Group();
    inner.add(m, cap, an);
    inner.scale.setScalar(R);
    g.add(inner);
    const filo = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1, 5), matSpago);
    scene.add(g, filo);
    const p: Pallina = { a: ancora(el), fx, L, R, th: rnd(-0.2, 0.2), tw: 0, ps: 0, pw: 0, spin: rnd(0, 6), g, filo, len: { v: reduce ? 1 : 0 } };
    if (!reduce) gsap.to(p.len, { v: 1, duration: 1.6, delay: rnd(0.2, 0.7), ease: "elastic.out(1, 0.45)" });
    palline.push(p);
  }
  const costruisciPalline = () => {
    for (const p of palline) scene.remove(p.g, p.filo);
    palline.length = 0;
    const k = mob ? 0.7 : 1;
    const set = (sel: string, list: [number, number, number][]) => list.forEach(([fx, L, R], i) => pallina($(sel), fx, L * k, R * k, i + sel.length));
    if (mob) {
      set("#numeri", [[0.78, 46, 17], [0.9, 92, 21]]);
      set("#storia", [[0.84, 70, 19]]);
      set("#archivio", [[0.9, 58, 17]]);
    } else {
      set("#numeri", [[0.8, 60, 24], [0.87, 120, 30], [0.94, 84, 22]]);
      set("#archivio", [[0.9, 70, 22], [0.96, 130, 28]]);
      set("#storia", [[0.82, 90, 26], [0.9, 50, 20], [0.96, 116, 24]]);
    }
  };
  costruisciPalline();

  // -------------------------------------------------------------- coriandoli quando salta un regalo
  const MAXC = 160;
  const iCor = new THREE.InstancedMesh(new THREE.PlaneGeometry(5, 9), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), MAXC);
  iCor.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3);
  iCor.frustumCulled = false;
  iCor.count = 0;
  scene.add(iCor);
  const cor: { x: number; y: number; vx: number; vy: number; r: number; vr: number; l: number; c: THREE.Color }[] = [];
  const colCor = [0xffc44d, 0xfff2d6, 0xe04848, 0x3ccf7e, 0x6fb8ff].map((c) => new THREE.Color(c));
  const scoppio = (x: number, y: number) => {
    for (let i = 0; i < 26 && cor.length < MAXC; i++) {
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05);
      const v = rnd(260, 620);
      cor.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(0, 6), vr: rnd(-14, 14), l: rnd(1.1, 1.8), c: colCor[i % colCor.length] });
    }
  };

  // -------------------------------------------------------------- tocchi: i regali saltano, l'albero si scuote
  const rc = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const colpito = (x: number, y: number) => {
    ndc.set((x / vw) * 2 - 1, -(y / vh) * 2 + 1);
    rc.setFromCamera(ndc, cam);
    let best: Ogg | null = null, bd = Infinity;
    for (const o of oggetti) {
      if (!o.vis || o.tipo === "cap" || !o.pick.length) continue;
      const h = rc.intersectObjects(o.pick, false)[0];
      if (h && h.distance < bd) (bd = h.distance), (best = o);
    }
    return best;
  };
  let blocca = 0;
  const onDown = (e: PointerEvent) => {
    const o = colpito(e.clientX, e.clientY);
    if (!o) return;
    blocca = performance.now();
    if (o.tipo === "regalo") {
      if (o.dy > -2) {
        o.vy = -rnd(520, 640);
        o.spinT += Math.PI * 2 * (Math.random() < 0.5 ? -1 : 1);
        o.sq = 0.78;
      }
      scoppio(e.clientX, e.clientY);
    } else {
      o.tw += 6 * (Math.random() < 0.5 ? -1 : 1);
      o.salto = performance.now();
      scoppio(e.clientX, e.clientY - 20);
    }
  };
  const onClick = (e: MouseEvent) => {
    if (performance.now() - blocca < 600) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("click", onClick, true);
  let hoverN = 0;
  const html = document.documentElement;

  // -------------------------------------------------------------- neve: fiocchi, superfici, mucchietti
  type Seg = { hero: boolean; a: Ancora; x0: number; dx: number; top: Float32Array; h: Float32Array; cap: Float32Array; ok: Uint8Array; n: number; max: number; tot: number; L: number; R: number; T: number };
  let segs: Seg[] = [];
  const nuovoSeg = (a: Ancora, x0: number, dx: number, tops: Float32Array, max: number) => {
    // spezza dove la lettera non ha bordo (buchi, spazi)
    let s = 0;
    while (s < tops.length) {
      while (s < tops.length && isNaN(tops[s])) s++;
      let e = s;
      while (e < tops.length && !isNaN(tops[e])) e++;
      const n = e - s;
      if (n >= 3) {
        const top = tops.slice(s, e);
        const cap = new Float32Array(n), ok = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          const ed = Math.min(i, n - 1 - i) + 0.5;
          cap[i] = max * Math.pow(Math.min(1, (ed * dx) / (max * 1.6)), 0.55);
          const sl = Math.abs(top[Math.min(n - 1, i + 1)] - top[Math.max(0, i - 1)]) / (2 * dx);
          ok[i] = sl < 0.8 ? 1 : 0;
        }
        let T = Infinity;
        for (let i = 0; i < n; i++) T = Math.min(T, top[i]);
        segs.push({ hero: !!a.el.closest("#hero-word"), a, x0: x0 + s * dx, dx, top, h: new Float32Array(n), cap, ok, n, max, tot: 0, L: x0 + s * dx, R: x0 + e * dx, T });
      }
      s = e;
    }
  };
  // profilo alto di un rettangolo con angoli arrotondati (bottoni, foto ad arco, il bollino tondo)
  function bordoScatola(el: HTMLElement) {
    const a = ancora(el);
    const r = rett(a, -4);
    if (r.width < 20 || r.height < 14) return;
    const cs = getComputedStyle(el);
    const rad = (v: string) => Math.min(parseFloat(v) || 0, r.width / 2, r.height / 2);
    const rl = rad(cs.borderTopLeftRadius), rr = rad(cs.borderTopRightRadius);
    const dx = 3;
    const n = Math.floor(r.width / dx);
    const tops = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      let t = 0;
      if (x < rl) t = rl - Math.sqrt(Math.max(0, rl * rl - (rl - x) ** 2));
      else if (x > r.width - rr) t = rr - Math.sqrt(Math.max(0, rr * rr - (x - (r.width - rr)) ** 2));
      tops[i] = t;
    }
    nuovoSeg(a, 0, dx, tops, clamp(r.width * 0.035, 4, el.matches(".btn") ? 7 : 13));
  }
  // i ritagli (carretto, gerani, torre, balcone): la neve segue il contorno vero dell'immagine
  function bordoImmagine(img: HTMLImageElement) {
    if (!img.complete || !img.naturalWidth) return;
    const a = ancora(img);
    const r = rett(a, -4);
    if (r.width < 30) return;
    const W = Math.min(300, Math.round(r.width / 2)), H = Math.round((W * img.naturalHeight) / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    try {
      x.drawImage(img, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data;
      const dx = r.width / W;
      const tops = new Float32Array(W).fill(NaN);
      for (let i = 0; i < W; i++)
        for (let y = 0; y < H; y++)
          if (d[(y * W + i) * 4 + 3] > 150) {
            tops[i] = (y * r.height) / H;
            break;
          }
      nuovoSeg(a, 0, dx, tops, clamp(r.width * 0.025, 5, 12));
    } catch {}
  }
  function costruisciNeve() {
    segs = [];
    const testi: Element[] = [];
    $$("#hero-word .ch").forEach((e) => testi.push(e));
    $$(".pdp h2.display, #ft-word, .num b, .ev-end .display").forEach((e) => {
      if (!(e as HTMLElement).offsetParent || e.closest(".cielo, .mn, .alto")) return;
      testi.push(e);
    });
    for (const root of testi) {
      for (const c of caratteri(root)) {
        if (esclusi.has(kc(c))) continue;
        const a = ancora(c.el);
        const ar = rett(a, -4);
        const step = Math.max(2, Math.round(c.fs / 55));
        const { tops, dx } = cime(c, step);
        const off = c.r.top - ar.top;
        for (let i = 0; i < tops.length; i++) tops[i] += off;
        nuovoSeg(a, c.r.left - ar.left, dx, tops, c.fs * 0.075);
      }
    }
    $$<HTMLElement>(".pdp .btn, .arch, .pillv, .ev-ph, .tl-ph, .badge").forEach((el) => {
      if (!el.offsetParent || el.closest(".cielo, .mn, .hd, .alto")) return;
      if (mob && el.matches(".badge")) return; // sul telefono il bollino si nasconde col Natale acceso
      bordoScatola(el);
    });
    $$<HTMLImageElement>("img.cut, img.cut-balcone").forEach(bordoImmagine);
    if (reduce)
      for (const s of segs) {
        for (let i = 0; i < s.n; i++) s.h[i] = s.cap[i] * (0.55 + 0.25 * Math.sin(i * 0.7));
        s.tot = 1;
      }
  }
  costruisciNeve();

  const NF = reduce ? 0 : mob ? 80 : 170;
  const fx = new Float32Array(NF), fy = new Float32Array(NF), fd = new Float32Array(NF), fv = new Float32Array(NF), fp = new Float32Array(NF), fpy = new Float32Array(NF);
  const nasce = (i: number, sopra: boolean) => {
    fx[i] = rnd(-20, vw + 20);
    fy[i] = sopra ? rnd(-60, -8) : rnd(-20, vh);
    fd[i] = Math.pow(Math.random(), 0.8);
    fv[i] = 26 + fd[i] * 62;
    fp[i] = rnd(0, 6.28);
    fpy[i] = fy[i];
  };
  for (let i = 0; i < NF; i++) nasce(i, false);
  let neveOn = true;
  const sbuffi: { x: number; y: number; vx: number; vy: number; l: number; s: number }[] = [];
  const scint: { x: number; y: number; vy: number; l: number; s: number; r: number }[] = [];
  let neveAlpha = { v: 0 };
  gsap.to(neveAlpha, { v: 1, duration: 1.2 });
  // dove cade il fiocco: c'è una superficie sotto?
  const visibili: Seg[] = [];
  function posa(px: number, py0: number, py1: number, size: number) {
    for (const s of visibili) {
      const r = s.a.r;
      const lx = px - r.left - s.x0;
      if (lx < 0 || lx >= s.n * s.dx) continue;
      const i = Math.floor(lx / s.dx);
      const y = r.top + s.top[i] - s.h[i];
      if (py0 <= y && py1 >= y) {
        if (!s.ok[i] && s.h[i] < 0.5) continue; // troppo ripido: scivola giù
        const amt = s.max * (0.45 + size * 0.12);
        const k = [0.06, 0.12, 0.18, 0.24, 0.18, 0.12, 0.06];
        for (let j = -3; j <= 3; j++) {
          const q = i + j;
          if (q < 0 || q >= s.n) continue;
          s.h[q] = Math.min(s.cap[q], s.h[q] + amt * k[j + 3]);
        }
        s.tot = 1;
        return true;
      }
    }
    return false;
  }
  function assesta(s: Seg) {
    // la neve non sta in pendenza: si livella verso i vicini
    const lim = s.dx * 0.85;
    // sui fianchi ripidi (il tondo della O, gli angoli dei bottoni) la neve scivola via
    for (let i = 0; i < s.n; i++) if (!s.ok[i] && s.h[i] > 0) s.h[i] = s.h[i] < 0.4 ? 0 : s.h[i] * 0.94;
    for (let i = 0; i < s.n - 1; i++) {
      const a = s.top[i] - s.h[i], b = s.top[i + 1] - s.h[i + 1];
      const d = b - a;
      if (d > lim && s.h[i] > 0) {
        const m = Math.min(s.h[i], (d - lim) * 0.35);
        s.h[i] -= m;
        s.h[i + 1] = Math.min(s.cap[i + 1], s.h[i + 1] + m);
      } else if (-d > lim && s.h[i + 1] > 0) {
        const m = Math.min(s.h[i + 1], (-d - lim) * 0.35);
        s.h[i + 1] -= m;
        s.h[i] = Math.min(s.cap[i], s.h[i] + m);
      }
    }
  }
  function disegnaSeg(s: Seg, c: CanvasRenderingContext2D) {
    const r = s.a.r;
    const X = r.left + s.x0, Y = r.top;
    const x = (i: number) => X + (i + 0.5) * s.dx;
    // disegna solo i tratti dove la neve c'è davvero: ogni mucchietto ha i bordi arrotondati
    let i = 0;
    while (i < s.n) {
      while (i < s.n && s.h[i] <= 0.3) i++;
      if (i >= s.n) break;
      const a = i;
      while (i < s.n && s.h[i] > 0.3) i++;
      const b = i - 1;
      let hm = 0;
      for (let k = a; k <= b; k++) hm = Math.max(hm, s.h[k]);
      if (hm < 1.5) continue;
      const path = new Path2D();
      const x0 = x(a) - s.dx * 0.5, x1 = x(b) + s.dx * 0.5;
      path.moveTo(x0, Y + s.top[a] + 1);
      let px = x0, py = Y + s.top[a] - s.h[a] * 0.35;
      path.lineTo(px, py);
      for (let k = a; k <= b; k++) {
        const nx = x(k), ny = Y + s.top[k] - s.h[k];
        path.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
        px = nx;
        py = ny;
      }
      path.quadraticCurveTo(px, py, x1, Y + s.top[b] - s.h[b] * 0.35);
      path.lineTo(x1, Y + s.top[b] + 1);
      for (let k = b; k >= a; k--) path.lineTo(x(k), Y + s.top[k] + 1.3);
      path.closePath();
      c.save();
      c.translate(0, 1.5);
      c.fillStyle = "rgba(118,140,176,.5)";
      c.fill(path);
      c.restore();
      c.fillStyle = "#fbfdff";
      c.fill(path);
    }
  }

  // -------------------------------------------------------------- un passo dell'animazione
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), m4 = new THREE.Matrix4(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tc = new THREE.Color();
  let t0 = performance.now(), tempo = 0, acc = 0;
  let accese = { v: reduce ? 1 : 0 };
  if (!reduce) gsap.to(accese, { v: 1, duration: 2.4, delay: 0.6, ease: "none" });
  let spento = false;
  let meteoEl = $("#meteo");

  function fisicaFile(h: number) {
    for (const f of file) {
      const r = rett(f.a);
      f.vis = r.bottom > -260 && r.top < vh + 200;
      if (!f.vis) continue;
      const G = 1500 * h * h;
      const ay = clamp(sA, -9000, 9000) * h * h * 0.45;
      const rx = P.x - r.left, ry = P.y - r.top;
      const sp = Math.hypot(P.vx, P.vy);
      for (let i = 0; i < f.n; i++) {
        if (f.pin[i]) continue;
        const vx = (f.x[i] - f.ox[i]) * 0.986, vy = (f.y[i] - f.oy[i]) * 0.986, vz = (f.z[i] - f.oz[i]) * 0.97;
        f.ox[i] = f.x[i];
        f.oy[i] = f.y[i];
        f.oz[i] = f.z[i];
        f.x[i] += vx;
        f.y[i] += vy + G + ay;
        f.z[i] += vz - f.z[i] * 0.01;
        if (P.on && sp > 30) {
          const d = Math.hypot(f.x[i] - rx, f.y[i] - ry);
          if (d < 80) {
            const k = (1 - d / 80) ** 2;
            f.x[i] += P.vx * h * 0.55 * k;
            f.y[i] += P.vy * h * 0.55 * k;
            f.z[i] += sp * h * 0.35 * k * (i % 2 ? 1 : -1);
          }
        }
      }
      for (let it = 0; it < 10; it++)
        for (let i = 0; i < f.n - 1; i++) {
          const dx = f.x[i + 1] - f.x[i], dy = f.y[i + 1] - f.y[i], dz = f.z[i + 1] - f.z[i];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
          const df = (d - f.rest[i + 1]) / d;
          const pa = f.pin[i], pb = f.pin[i + 1];
          if (pa && pb) continue;
          const ka = pa ? 0 : pb ? 1 : 0.5, kb = pb ? 0 : pa ? 1 : 0.5;
          f.x[i] += dx * df * ka; f.y[i] += dy * df * ka; f.z[i] += dz * df * ka;
          f.x[i + 1] -= dx * df * kb; f.y[i + 1] -= dy * df * kb; f.z[i + 1] -= dz * df * kb;
        }
      // le lampadine: piccoli pendoli attaccati al filo
      const g = 1500 / 22;
      for (let j = 0; j < f.lamp.length; j++) {
        const i = f.lamp[j];
        const vx = (f.x[i] - f.ox[i]) / h, vy = (f.y[i] - f.oy[i]) / h;
        const ax = (vx - f.avx[j]) / h;
        f.avx[j] = vx;
        f.avy[j] = vy;
        let a1 = -g * Math.sin(f.th[j]) - clamp(ax, -6000, 6000) / 22 * Math.cos(f.th[j]) - 2.2 * f.tw[j];
        let a2 = -g * Math.sin(f.ps[j]) - 2.2 * f.pw[j];
        if (P.on && sp > 30) {
          const d = Math.hypot(f.x[i] - rx, f.y[i] + 14 - ry);
          if (d < 56) {
            const k = 1 - d / 56;
            a1 += P.vx * 0.9 * k;
            a2 += (Math.abs(P.vx) + Math.abs(P.vy)) * 0.5 * k * (j % 2 ? 1 : -1);
          }
        }
        f.tw[j] += a1 * h;
        f.pw[j] += a2 * h;
        f.th[j] += f.tw[j] * h;
        f.ps[j] += f.pw[j] * h;
        f.th[j] = clamp(f.th[j], -1.4, 1.4);
        f.ps[j] = clamp(f.ps[j], -1.2, 1.2);
      }
    }
  }

  function aggiornaLuci() {
    let si = 0, li = 0;
    const scala = mob ? 0.8 : 1;
    for (const f of file) {
      const r = rett(f.a);
      f.vis = r.bottom > -260 && r.top < vh + 200;
      if (!f.vis) continue;
      for (let i = 0; i < f.n - 1 && si < maxSeg; i++) {
        mondo(r.left + f.x[i], r.top + f.y[i], v3);
        v3.z = f.z[i];
        mondo(r.left + f.x[i + 1], r.top + f.y[i + 1], v4);
        v4.z = f.z[i + 1];
        const len = v3.distanceTo(v4);
        v4.sub(v3);
        q.setFromUnitVectors(up, v4.normalize());
        v3.addScaledVector(v4, len / 2);
        sc.set(1, len, 1);
        iFilo.setMatrixAt(si++, m4.compose(v3, q, sc));
      }
      for (let j = 0; j < f.lamp.length && li < maxLamp; j++) {
        const i = f.lamp[j];
        mondo(r.left + f.x[i], r.top + f.y[i], v3);
        v3.z = f.z[i] + 2;
        // le lampadine si accendono una dopo l'altra, poi tremolano piano
        const on = clamp(accese.v * (f.lamp.length + 8) - j, 0, 1);
        const flick = on > 0 && on < 1 ? (Math.random() < 0.5 ? 0.25 : 1) : 1;
        const tw = reduce ? 1 : 0.78 + 0.22 * Math.sin(tempo * (1.3 + (j % 5) * 0.35) + f.fase[j]) + (Math.random() < 0.002 ? 0.5 : 0);
        const I = on * flick * tw;
        e3.set(f.ps[j], 0, f.th[j]);
        q.setFromEuler(e3);
        sc.setScalar(scala);
        m4.compose(v3, q, sc);
        iPorta.setMatrixAt(li, m4);
        iVetro.setMatrixAt(li, m4);
        const c = f.col[j];
        const base = 0.35;
        iVetro.setColorAt(li, tc.setRGB(c.r * (base + 1.9 * I), c.g * (base + 1.9 * I), c.b * (base + 1.9 * I)));
        // l'alone sta al centro del vetro, davanti
        v4.set(0, -14 * scala, 6).applyQuaternion(q).add(v3);
        sc.setScalar(54 * scala * (0.85 + 0.25 * I));
        iAlone.setMatrixAt(li, m4.compose(v4, q.identity(), sc));
        iAlone.setColorAt(li, tc.setRGB(c.r * 0.55 * I, c.g * 0.55 * I, c.b * 0.55 * I));
        li++;
      }
    }
    iFilo.count = si;
    iPorta.count = iVetro.count = iAlone.count = li;
    iFilo.instanceMatrix.needsUpdate = iPorta.instanceMatrix.needsUpdate = iVetro.instanceMatrix.needsUpdate = iAlone.instanceMatrix.needsUpdate = true;
    if (iVetro.instanceColor) iVetro.instanceColor.needsUpdate = true;
    if (iAlone.instanceColor) iAlone.instanceColor.needsUpdate = true;
    return li > 0;
  }

  function aggiornaOggetti(dt: number) {
    let any = false;
    const sp = Math.hypot(P.vx, P.vy);
    for (const o of oggetti) {
      const r = rett(o.a);
      const sx = r.left + o.ox, sy = r.top + o.oy;
      o.vis = sy > -400 && sy < vh + 260 && maschera(o.a, frameNo) && o.a.el.isConnected;
      o.g.visible = o.vis && o.ent.v > 0.01;
      if (!o.g.visible) continue;
      any = true;
      // salto dei regali: gravità e schiacciamento quando atterrano
      if (o.vy !== 0 || o.dy < 0) {
        if (!gsap.isTweening(o)) {
          o.vy += 2200 * dt;
          o.dy += o.vy * dt;
          if (o.dy >= 0) {
            o.dy = 0;
            if (o.vy > 160) o.sq = 0.82;
            o.vy = 0;
          }
        }
      }
      o.sv += ((1 - o.sq) * 260 - o.sv * 14) * dt;
      o.sq += o.sv * dt;
      o.spin += (o.spinT - o.spin) * Math.min(1, dt * 5);
      // pendolo: cappelli e albero oscillano con lo scorrimento e col cursore
      const kk = o.tipo === "cap" ? 34 : o.tipo === "albero" ? 26 : 40;
      let a = -kk * o.th - 3.2 * o.tw + clamp(sA, -12000, 12000) * (o.tipo === "cap" ? 0.00012 : 0.00005);
      if (P.on && sp > 40) {
        const d = Math.hypot(P.x - sx, P.y - (sy - 30));
        const R = Math.max(70, (o.s * (o.tipo === "albero" ? 2.2 : 1)) );
        if (d < R) a += P.vx * 0.016 * (1 - d / R);
      }
      o.tw += a * dt;
      o.th += o.tw * dt;
      o.th = clamp(o.th, -0.7, 0.7);
      mondo(sx, sy + o.dy, v3);
      o.g.position.copy(v3);
      const sy2 = scrollY;
      if (o.tipo === "cap") {
        o.g.rotation.set(0, 0, -(o.tilt + o.th));
      } else if (o.tipo === "albero") {
        o.g.rotation.set(0.06, sy2 * 0.0016 + tempo * 0.12, -o.th * 0.6);
        if (o.luci && o.luciCol && o.luciF) {
          const chase = o.salto && performance.now() - o.salto < 1800 ? (performance.now() - o.salto) / 1800 : -1;
          for (let i = 0; i < o.luciCol.length; i++) {
            const c = o.luciCol[i];
            let I = reduce ? 1 : 0.6 + 0.4 * Math.sin(tempo * 2.2 + o.luciF[i]);
            if (chase >= 0) I = Math.abs(i / o.luciCol.length - chase) < 0.08 ? 2.4 : 0.35;
            I *= accese.v;
            o.luci.setColorAt(i, tc.setRGB(c.r * (0.3 + 1.6 * I), c.g * (0.3 + 1.6 * I), c.b * (0.3 + 1.6 * I)));
          }
          if (o.luci.instanceColor) o.luci.instanceColor.needsUpdate = true;
        }
      } else {
        o.g.rotation.set(0.16, o.base + sy2 * 0.0022 * (o.base > 0 ? 1 : -1) + o.spin, -o.th * 0.5);
      }
      const s = o.s * o.ent.v;
      o.g.scale.set(s * (1 + (1 - o.sq) * 0.6), s * o.sq, s * (1 + (1 - o.sq) * 0.6));
    }
    return any;
  }

  function aggiornaPalline(dt: number) {
    let any = false;
    const sp = Math.hypot(P.vx, P.vy);
    for (const p of palline) {
      const r = rett(p.a);
      const ax = r.left + p.fx * r.width, ay = r.top;
      const L = p.L * p.len.v;
      const vis = ay + L + p.R * 2 > -50 && ay < vh + 50;
      p.g.visible = p.filo.visible = vis;
      if (!vis) continue;
      any = true;
      const g = 1500 / Math.max(30, p.L);
      let a1 = -g * Math.sin(p.th) - 1.1 * p.tw;
      let a2 = -g * Math.sin(p.ps) - 1.1 * p.pw - clamp(sA, -12000, 12000) * 0.00003;
      const bx = ax + Math.sin(p.th) * L, by = ay + Math.cos(p.th) * L + p.R;
      if (P.on && sp > 30) {
        const d = Math.hypot(P.x - bx, P.y - by);
        if (d < p.R * 2.6) {
          const k = 1 - d / (p.R * 2.6);
          a1 += (P.vx / Math.max(30, p.L)) * 9 * k;
          a2 += (sp / Math.max(30, p.L)) * 4 * k * (p.fx > 0.88 ? 1 : -1);
        }
      }
      p.tw += a1 * dt;
      p.pw += a2 * dt;
      p.th = clamp(p.th + p.tw * dt, -1.2, 1.2);
      p.ps = clamp(p.ps + p.pw * dt, -1, 1);
      p.spin += dt * 0.4;
      // il filo dal bordo della sezione alla pallina
      mondo(ax, ay, v3);
      const dir = v4.set(Math.sin(p.th) * Math.cos(p.ps), -Math.cos(p.th) * Math.cos(p.ps), Math.sin(p.ps)).normalize();
      const end = v3.clone().addScaledVector(dir, L);
      q.setFromUnitVectors(up, dir.clone().negate());
      p.filo.position.copy(v3).addScaledVector(dir, L / 2);
      p.filo.quaternion.copy(q);
      p.filo.scale.set(1, Math.max(0.01, L), 1);
      p.g.position.copy(end);
      p.g.quaternion.copy(q);
      p.g.rotateY(p.spin);
    }
    return any;
  }

  function aggiornaCoriandoli(dt: number) {
    let n = 0;
    for (let i = cor.length - 1; i >= 0; i--) {
      const c = cor[i];
      c.l -= dt;
      if (c.l <= 0) {
        cor.splice(i, 1);
        continue;
      }
      c.vy += 900 * dt;
      c.vx *= 0.985;
      c.vy *= 0.985;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += c.vr * dt;
    }
    for (const c of cor) {
      mondo(c.x, c.y, v3);
      v3.z = 30;
      e3.set(c.r * 0.7, c.r * 0.4, c.r);
      q.setFromEuler(e3);
      sc.setScalar(Math.min(1, c.l * 2));
      iCor.setMatrixAt(n, m4.compose(v3, q, sc));
      iCor.setColorAt(n, c.c);
      n++;
    }
    iCor.count = n;
    iCor.instanceMatrix.needsUpdate = true;
    if (iCor.instanceColor) iCor.instanceColor.needsUpdate = true;
    return n > 0;
  }

  function neve(dt: number) {
    ctx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    ctx.globalAlpha = neveAlpha.v;
    // superfici visibili in questo momento
    visibili.length = 0;
    for (const s of segs) {
      const r = rett(s.a);
      if (r.bottom + 30 < 0 || r.top - 30 > vh || r.right < 0 || r.left > vw) continue;
      if (!s.a.el.isConnected || !maschera(s.a, frameNo)) continue;
      visibili.push(s);
    }
    // il meteo vero resta vero: sulla sezione del cielo non nevica per finta
    const mr = meteoEl ? meteoEl.getBoundingClientRect() : null;
    const fuoriMeteo = (y: number) => !mr || y < mr.top || y > mr.bottom;
    // fiocchi
    const wind = Math.sin(tempo * 0.13) * 10;
    for (let i = 0; i < NF; i++) {
      const y0 = fy[i];
      fy[i] += fv[i] * dt - sV * dt * 0.18 * fd[i];
      fx[i] += (Math.sin(tempo * 0.8 + fp[i]) * 16 * (0.4 + fd[i]) + wind) * dt;
      if (P.on) {
        const d = Math.hypot(fx[i] - P.x, fy[i] - P.y);
        if (d < 90) {
          fx[i] += P.vx * dt * 0.22 * (1 - d / 90);
          fy[i] += P.vy * dt * 0.22 * (1 - d / 90);
        }
      }
      if (fd[i] > 0.12 && fd[i] < 0.9 && fy[i] > y0 && fuoriMeteo(fy[i]) && posa(fx[i], y0, fy[i], 1 + fd[i] * 3)) {
        if (neveOn) nasce(i, true);
        else fy[i] = vh + 100;
        continue;
      }
      if (fy[i] > vh + 12 || fy[i] < -120) {
        if (neveOn) nasce(i, true);
        else fy[i] = vh + 100;
      }
      if (fx[i] < -30) fx[i] += vw + 60;
      else if (fx[i] > vw + 30) fx[i] -= vw + 60;
    }
    // oltre ai fiocchi che si vedono, una spolverata fine e continua: la neve cresce piano dappertutto
    if (neveOn && !reduce) {
      const rate = tempo < 10 ? 0.05 : 0.016;
      for (const s of visibili) {
        if (Math.random() > dt * 9) continue;
        const i = Math.floor(Math.random() * s.n);
        if (!s.ok[i]) continue;
        const add = s.max * rate * 2.2;
        for (let j = -2; j <= 2; j++) {
          const q = i + j;
          if (q >= 0 && q < s.n) s.h[q] = Math.min(s.cap[q], s.h[q] + add * (1 - Math.abs(j) * 0.3));
        }
        s.tot = 1;
      }
    }
    // spazzare la neve col cursore (o col dito)
    const sp = Math.hypot(P.vx, P.vy);
    if (P.on && sp > 240) {
      for (const s of visibili) {
        const r = s.a.r;
        const L = r.left + s.x0;
        if (P.x < L - 24 || P.x > L + s.n * s.dx + 24) continue;
        for (let i = 0; i < s.n; i++) {
          const X = L + (i + 0.5) * s.dx;
          if (Math.abs(X - P.x) > 22) continue;
          const Y = r.top + s.top[i] - s.h[i];
          if (Math.abs(Y - P.y) > 20 || s.h[i] < 0.6) continue;
          const tolto = s.h[i] * 0.75;
          s.h[i] -= tolto;
          for (let k = 0; k < Math.min(3, tolto / 1.5) && sbuffi.length < 260; k++)
            sbuffi.push({ x: X + rnd(-2, 2), y: Y, vx: P.vx * 0.12 + rnd(-40, 40), vy: rnd(-90, -10) + P.vy * 0.08, l: rnd(0.8, 1.5), s: rnd(1, 2.4) });
        }
      }
    }
    // scintille dietro al cursore
    if (fine && P.on && P.dist > 16 && scint.length < 70) {
      P.dist = 0;
      scint.push({ x: P.x + rnd(-6, 6), y: P.y + rnd(-6, 6), vy: rnd(10, 40), l: rnd(0.5, 0.9), s: rnd(7, 14), r: rnd(0, 3) });
    }
    ctx.save();
    if (mr && mr.bottom > 0 && mr.top < vh) {
      ctx.beginPath();
      ctx.rect(0, 0, vw, vh);
      ctx.rect(0, mr.top, vw, mr.height);
      ctx.clip("evenodd");
    }
    for (const s of visibili) {
      if (!s.tot || s.hero) continue;
      assesta(s);
      disegnaSeg(s, ctx);
    }
    for (let i = 0; i < NF; i++) {
      const r = 1 + fd[i] * 3.1;
      ctx.globalAlpha = neveAlpha.v * (0.4 + 0.55 * fd[i]);
      ctx.drawImage(sprFiocco, fx[i] - r, fy[i] - r, r * 2, r * 2);
    }
    for (let i = sbuffi.length - 1; i >= 0; i--) {
      const b = sbuffi[i];
      b.l -= dt;
      if (b.l <= 0 || b.y > vh + 10) {
        sbuffi.splice(i, 1);
        continue;
      }
      b.vy += 520 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      ctx.globalAlpha = neveAlpha.v * Math.min(1, b.l * 1.5);
      ctx.drawImage(sprFiocco, b.x - b.s, b.y - b.s, b.s * 2, b.s * 2);
    }
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = scint.length - 1; i >= 0; i--) {
      const s = scint[i];
      s.l -= dt;
      if (s.l <= 0) {
        scint.splice(i, 1);
        continue;
      }
      s.y += s.vy * dt;
      s.r += dt * 2;
      ctx.globalAlpha = Math.min(1, s.l * 1.6) * 0.9;
      ctx.translate(s.x, s.y);
      ctx.rotate(s.r);
      ctx.drawImage(sprScint, -s.s / 2, -s.s / 2, s.s, s.s);
      ctx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // la scritta dell'apertura, sulla sua tela
    if (heroEl) {
      const hr = heroEl.getBoundingClientRect();
      if (hr.bottom > 0 && hr.top < vh) {
        hctx.setTransform(sdpr, 0, 0, sdpr, -hr.left * sdpr, -hr.top * sdpr);
        hctx.clearRect(hr.left, hr.top, hr.width, hr.height);
        hctx.globalAlpha = neveAlpha.v;
        for (const s of visibili) {
          if (!s.tot || !s.hero) continue;
          assesta(s);
          disegnaSeg(s, hctx);
        }
      }
    }
  }

  // -------------------------------------------------------------- ciclo
  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - t0) / 1000);
    t0 = now;
    if (dt <= 0) return;
    tempo += dt;
    frameNo++;
    const y = scrollY;
    const v = (y - lastY) / dt;
    sA = sA * 0.6 + ((v - sV) / dt) * 0.4;
    sV = v;
    lastY = y;
    P.vx *= Math.pow(0.02, dt);
    P.vy *= Math.pow(0.02, dt);
    if (!reduce) {
      acc += dt;
      let n = 0;
      while (acc >= 1 / 60 && n < 3) {
        fisicaFile(1 / 60);
        acc -= 1 / 60;
        n++;
      }
      if (n === 3) acc = 0;
    } else for (const f of file) rett(f.a), (f.vis = true);
    const a = aggiornaLuci();
    const b = aggiornaOggetti(dt);
    const c = aggiornaPalline(dt);
    const d = aggiornaCoriandoli(dt);
    if (a || b || c || d) renderer.render(scene, cam);
    else renderer.clear();
    neve(dt);
    // la manina sopra i regali e l'albero
    if (fine && ++hoverN % 4 === 0 && P.on) html.classList.toggle("xm-mano", !!colpito(P.x, P.y));
  };
  gsap.ticker.add(frame);

  // -------------------------------------------------------------- ridimensionamento: si ricalcola tutto
  let rt = 0;
  const onResize = () => {
    clearTimeout(rt);
    rt = window.setTimeout(() => {
      const w0 = vw;
      vw = larg();
      vh = innerHeight;
      mob = vw <= 760;
      dimensiona();
      dimNeve();
      dimHero();
      if (Math.abs(vw - w0) > 2) {
        ancore.clear();
        costruisciFile();
        costruisciOggetti();
        costruisciPalline();
        for (const o of oggetti) (o.dy = 0), (o.ent.v = 1), gsap.killTweensOf(o);
        costruisciNeve();
      }
    }, 350);
  };
  addEventListener("resize", onResize);
  // le righe dei titoli si ricompongono quando si allarga la finestra: ricostruisce se un'ancora sparisce
  const guardia = window.setInterval(() => {
    for (const s of segs)
      if (!s.a.el.isConnected) {
        ancore.clear();
        costruisciOggetti();
        for (const o of oggetti) (o.dy = 0), (o.ent.v = 1), gsap.killTweensOf(o);
        costruisciNeve();
        break;
      }
  }, 1500);

  // -------------------------------------------------------------- spegnere
  const spegni = async () => {
    if (spento) return;
    spento = true;
    neveOn = false;
    const tl = gsap.timeline();
    tl.to(accese, { v: 0, duration: 0.6, ease: "power2.in" }, 0);
    oggetti.forEach((o, i) => tl.to(o, { dy: -vh, duration: 0.7, ease: "power3.in" }, i * 0.03));
    palline.forEach((p) => tl.to(p.len, { v: 0, duration: 0.6, ease: "power3.in" }, 0));
    tl.to(neveAlpha, { v: 0, duration: 0.9 }, 0.1);
    tl.to([cv3, cvh], { opacity: 0, duration: 0.5 }, 0.55);
    await tl.then();
    gsap.ticker.remove(frame);
    removeEventListener("pointermove", onPM);
    removeEventListener("touchmove", onTM);
    removeEventListener("touchstart", onTM);
    document.removeEventListener("pointerout", onOut);
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("click", onClick, true);
    removeEventListener("resize", onResize);
    clearInterval(guardia);
    html.classList.remove("xm-mano");
    renderer.dispose();
    renderer.forceContextLoss();
    cv3.remove();
    cvn.remove();
    cvh.remove();
  };
  return { spegni };
}
