// Natale a Piedelpoggio, versione leggera.
// Tutto vive DENTRO la pagina (nelle lettere, nei titoli, nelle sezioni) e scorre con lei senza lavoro:
// gli oggetti 3D sono fotogrammi già renderizzati dai modelli Blender, la neve che cade è solo CSS,
// la neve posata è un piccolo SVG dentro ogni lettera. Il JavaScript lavora solo quando qualcosa si muove.
import { gsap } from "gsap";

export type Natale = { spegni: () => Promise<void> };

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// fotogrammi (renderizzati dai modelli 3D): dimensioni del fotogramma e punto d'appoggio
type Sp = { src: string; n: number; w: number; h: number; ax: number; ay: number };
const D = "/home/natale/";
const SP = {
  capDx: { src: D + "cappello-dx.webp", n: 1, w: 325, h: 259, ax: 0.4508, ay: 0.9884 },
  capSx: { src: D + "cappello-sx.webp", n: 1, w: 325, h: 259, ax: 0.5523, ay: 0.9884 },
  regalo: (i: number): Sp => ({ src: `${D}regalo${i % 4}.webp`, n: 18, w: 178, h: 169, ax: 0.4522, ay: 0.9645 }),
  albero: { src: D + "albero.webp", n: 24, w: 258, h: 400, ax: 0.5019, ay: 0.9975 },
  pallina: (i: number): Sp => ({ src: `${D}pallina${i % 5}.webp`, n: 1, w: 150, h: 167, ax: 0.4967, ay: 0.012 }),
  lamp: { src: D + "lampadine.webp", n: 5, w: 46, h: 96, ax: 0.4891, ay: 0 },
};
export const precarica = () => {
  for (const s of [SP.capDx, SP.capSx, SP.albero, SP.lamp, SP.regalo(0), SP.regalo(1), SP.regalo(2), SP.regalo(3), SP.pallina(0), SP.pallina(1), SP.pallina(2), SP.pallina(3), SP.pallina(4)]) new Image().src = s.src;
};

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
    const el = t.parentElement;
    if (!el || el.closest("svg, .xm-o")) continue;
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    for (let i = 0; i < t.data.length; i++) {
      if (/\s/.test(t.data[i])) continue;
      rg.setStart(t, i);
      rg.setEnd(t, i + 1);
      const r = rg.getClientRects()[0];
      if (!r || r.width < 1) continue;
      out.push({ node: t, i, ch: cs.textTransform === "uppercase" ? t.data[i].toUpperCase() : t.data[i], r, el, cs, fs });
    }
  }
  return out;
}
function cime(c: Car, step: number) {
  const g = glifo(c.ch, c.cs);
  const k = c.fs / g.S;
  const n = Math.max(2, Math.floor(c.r.width / step));
  const tops = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const cx = Math.round(4 + ((i + 0.5) / n) * g.adv);
    let v = g.cols[clamp(cx, 0, g.W - 1)];
    if (isNaN(v)) v = Math.min(g.cols[clamp(cx - 1, 0, g.W - 1)], g.cols[clamp(cx + 1, 0, g.W - 1)]);
    tops[i] = isNaN(v) ? NaN : v * k;
  }
  return { tops, dx: c.r.width / n };
}
// il punto più alto nella parte centrale della lettera: lì si appoggiano cappelli, albero e regali
function appoggio(c: Car) {
  const { tops } = cime(c, 2);
  let best = Infinity;
  for (let i = Math.floor(tops.length * 0.25); i < Math.ceil(tops.length * 0.75); i++) if (!isNaN(tops[i]) && tops[i] < best) best = tops[i];
  if (!isFinite(best)) best = c.fs * 0.2;
  return { x: c.r.left + c.r.width / 2, y: c.r.top + best, w: c.r.width };
}
// un elemento posizionato, per contenere figli assoluti
const posiziona = (el: HTMLElement) => {
  if (getComputedStyle(el).position === "static") el.style.position = "relative";
  return el;
};

// ==================================================================================================
export async function accendi(opt: { reduce: boolean }): Promise<Natale> {
  const reduce = opt.reduce;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  await document.fonts?.ready;
  const larg = () => document.documentElement.clientWidth || innerWidth;
  let mob = larg() <= 760;
  const creati: Element[] = []; // tutto quello che aggiungo, da togliere allo spegnimento
  const tween: (gsap.core.Tween | gsap.core.Timeline)[] = [];
  const pulizie: (() => void)[] = [];

  // visibilità: si lavora solo su quello che si vede
  const visibili = new Set<Element>();
  const io = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? visibili.add(e.target) : visibili.delete(e.target))), { rootMargin: "150px 0px" });
  pulizie.push(() => io.disconnect());

  // ---------------------------------------------------------------- un solo ciclo, acceso solo quando qualcosa si muove
  type Mobile = { passo: (dt: number) => boolean };
  const svegli = new Set<Mobile>();
  const sempre = new Set<(t: number) => void>();
  let raf = 0, tPrima = 0;
  const giro = (t: number) => {
    const dt = Math.min(0.04, tPrima ? (t - tPrima) / 1000 : 1 / 60);
    tPrima = t;
    for (const m of svegli) if (!m.passo(dt)) svegli.delete(m);
    for (const f of sempre) f(t / 1000);
    raf = svegli.size || sempre.size ? requestAnimationFrame(giro) : 0;
    if (!raf) tPrima = 0;
  };
  const avvia = () => {
    if (!raf) raf = requestAnimationFrame(giro);
  };
  const sveglia = (m: Mobile) => {
    svegli.add(m);
    avvia();
  };

  // ---------------------------------------------------------------- scorrimento e puntatore: solo letture leggere
  let lastY = scrollY, lastT = performance.now(), vel = 0;
  const urti = new Set<(a: number) => void>();
  const onScroll = () => {
    const t = performance.now();
    const dt = Math.max(8, t - lastT) / 1000;
    const v = (scrollY - lastY) / dt;
    const a = (v - vel) / dt;
    vel = v;
    lastY = scrollY;
    lastT = t;
    if (Math.abs(a) > 2500) for (const f of urti) f(clamp(a, -40000, 40000));
    aggiornaFotogrammi();
  };
  addEventListener("scroll", onScroll, { passive: true });
  pulizie.push(() => removeEventListener("scroll", onScroll));
  const P = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0 };
  const vicini = new Set<(x: number, y: number, vx: number, vy: number) => void>();
  let pmRaf = 0;
  const onPM = (x: number, y: number) => {
    const t = performance.now();
    const dt = Math.max(8, t - P.t) / 1000;
    const fresco = t - P.t < 120;
    P.vx = fresco ? (x - P.x) / dt : 0;
    P.vy = fresco ? (y - P.y) / dt : 0;
    P.x = x;
    P.y = y;
    P.t = t;
    if (pmRaf) return;
    pmRaf = requestAnimationFrame(() => {
      pmRaf = 0;
      for (const f of vicini) f(P.x, P.y, P.vx, P.vy);
    });
  };
  const pm = (e: PointerEvent) => onPM(e.clientX, e.clientY);
  const tm = (e: TouchEvent) => e.touches[0] && onPM(e.touches[0].clientX, e.touches[0].clientY);
  addEventListener("pointermove", pm, { passive: true });
  addEventListener("touchmove", tm, { passive: true });
  pulizie.push(() => (removeEventListener("pointermove", pm), removeEventListener("touchmove", tm)));

  // ---------------------------------------------------------------- fotogrammi
  function sprite(sp: Sp, w: number, cls: string) {
    const h = (w * sp.h) / sp.w;
    const o = document.createElement("div");
    o.className = "xm-o " + cls;
    o.style.cssText = `width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;margin-left:${(-sp.ax * w).toFixed(1)}px;margin-top:${(-sp.ay * h).toFixed(1)}px;transform-origin:${(sp.ax * 100).toFixed(1)}% ${(sp.ay * 100).toFixed(1)}%`;
    const s = document.createElement("div");
    s.className = "xm-s";
    s.style.cssText = `background-image:url(${sp.src});background-size:${(sp.n * w).toFixed(1)}px ${h.toFixed(1)}px;transform-origin:${(sp.ax * 100).toFixed(1)}% ${(sp.ay * 100).toFixed(1)}%`;
    o.appendChild(s);
    return { o, s, w, h };
  }
  const fotogramma = (s: HTMLElement, w: number, i: number) => (s.style.backgroundPosition = `${(-i * w).toFixed(1)}px 0`);

  // ---------------------------------------------------------------- oggetti appoggiati sulle lettere
  type Ogg = { o: HTMLElement; s: HTMLElement; w: number; h: number; tipo: string; th: number; tw: number; base: number; dir: number; f: number; m: Mobile };
  const oggetti: Ogg[] = [];
  const esclusi = new Set<string>();
  const kc = (c: Car) => c.node.data + "#" + c.i + "@" + Math.round(c.r.left) + "," + Math.round(c.r.top);
  const ioAlberi = new IntersectionObserver((es) => {
    for (const e of es) {
      const g = oggetti.find((x) => x.o === e.target);
      if (g) (g as any).vis = e.isIntersecting;
    }
    const any = oggetti.some((g) => g.tipo === "albero" && (g as any).vis);
    if (any && !reduce) (sempre.add(giraAlberi), avvia());
    else sempre.delete(giraAlberi);
  });
  pulizie.push(() => ioAlberi.disconnect());
  function metti(tipo: "cap" | "albero" | "regalo", c: Car, host: HTMLElement, opz: { scala?: number; tilt?: number; dir?: number; variante?: number; at?: number; dx?: number } = {}) {
    const pt = appoggio(c);
    posiziona(host);
    const hr = host.getBoundingClientRect();
    let sp: Sp, w: number;
    if (tipo === "cap") {
      sp = opz.dir === -1 ? SP.capSx : SP.capDx;
      w = (Math.max(pt.w, c.fs * 0.5) * (opz.scala ?? 1.1)) / 0.88;
    } else if (tipo === "regalo") {
      sp = SP.regalo(opz.variante ?? 0);
      w = ((opz.scala ?? 0.45) * c.fs) / 0.85;
    } else {
      sp = SP.albero;
      w = ((opz.scala ?? 1.1) * c.fs * 0.72 * sp.w) / sp.h;
    }
    const { o, s, h } = sprite(sp, w, "xm-" + tipo);
    o.style.left = (pt.x - hr.left + (opz.dx ?? 0) * pt.w).toFixed(1) + "px";
    o.style.top = (pt.y - hr.top).toFixed(1) + "px";
    host.appendChild(o);
    creati.push(o);
    const tilt = opz.tilt ?? 0;
    const g: Ogg = { o, s, w, h, tipo, th: 0, tw: 0, base: tipo === "regalo" ? Math.floor(rnd(0, 18)) : 0, dir: Math.random() < 0.5 ? -1 : 1, f: -1, m: { passo: () => false } };
    // un pendolo morbido: si muove col cursore e con gli strattoni dello scorrimento, poi si ferma
    g.m = {
      passo(dt) {
        const k = tipo === "cap" ? 40 : 28;
        g.tw += (-k * g.th - 3.4 * g.tw) * dt;
        g.th += g.tw * dt;
        o.style.transform = `rotate(${(tilt + g.th).toFixed(4)}rad)`;
        return Math.abs(g.th) > 0.0015 || Math.abs(g.tw) > 0.003;
      },
    };
    o.style.transform = `rotate(${tilt}rad)`;
    if (tipo !== "cap") fotogramma(s, w, g.base);
    if (!reduce) tween.push(gsap.from(s, { y: -innerHeight * 0.6 - rnd(0, 120), opacity: 0, duration: 1.25, delay: opz.at ?? 0.3, ease: "bounce.out" }));
    io.observe(o);
    oggetti.push(g);
    if (tipo !== "cap") {
      o.addEventListener("click", (e) => (e.preventDefault(), e.stopPropagation(), tocco(g)));
      o.setAttribute("role", "button");
      o.setAttribute("aria-label", tipo === "albero" ? "Scuoti l'albero" : "Fai saltare il regalo");
    }
    if (tipo === "albero") {
      ioAlberi.observe(o);
      // stella e lucine che brillano sopra i fotogrammi
      const st = document.createElement("i");
      st.className = "xm-stella";
      o.appendChild(st);
      for (let k = 0; k < 9; k++) {
        const b = document.createElement("i");
        b.className = "xm-scint";
        const y = rnd(0.2, 0.85);
        b.style.cssText = `left:${(50 + rnd(-1, 1) * 36 * y).toFixed(1)}%;top:${(y * 86 + 6).toFixed(1)}%;animation-delay:-${rnd(0, 3).toFixed(2)}s;animation-duration:${rnd(1.4, 2.8).toFixed(2)}s`;
        o.appendChild(b);
      }
    }
    return g;
  }
  function tocco(g: Ogg) {
    coriandoli(g.o);
    if (g.tipo === "regalo") {
      if (gsap.isTweening(g.s)) return;
      const spin = { v: 0 };
      const f0 = g.f < 0 ? g.base : g.f;
      tween.push(
        gsap
          .timeline()
          .to(g.s, { y: -g.h * 1.1, scaleY: 1.08, scaleX: 0.94, duration: 0.32, ease: "power2.out" })
          .to(g.s, { y: 0, scaleY: 1, scaleX: 1, duration: 0.42, ease: "bounce.out" })
          .to(g.s, { scaleY: 0.82, scaleX: 1.14, duration: 0.08, ease: "power2.out" }, 0.62)
          .to(g.s, { scaleY: 1, scaleX: 1, duration: 0.5, ease: "elastic.out(1, 0.35)" }, 0.7)
          .to(spin, { v: 18 * g.dir, duration: 0.75, ease: "power2.out", onUpdate: () => fotogramma(g.s, g.w, (((Math.round(f0 + spin.v) % 18) + 18) % 18)) }, 0)
      );
    } else {
      g.tw += 7 * g.dir;
      sveglia(g.m);
      tween.push(gsap.fromTo(g.s, { filter: "brightness(1.5)" }, { filter: "brightness(1)", duration: 1.2, ease: "power2.out", clearProps: "filter" }));
    }
  }
  // coriandoli: rettangolini animati dal browser, poi tolti
  const colCor = ["#ffc44d", "#fff2d6", "#e04848", "#3ccf7e", "#6fb8ff"];
  function coriandoli(o: HTMLElement) {
    if (reduce) return;
    const host = o.parentElement!;
    const x = parseFloat(o.style.left), y = parseFloat(o.style.top) - parseFloat(o.style.height) * 0.6;
    for (let i = 0; i < 22; i++) {
      const c = document.createElement("i");
      c.className = "xm-cor";
      c.style.cssText = `left:${x}px;top:${y}px;background:${colCor[i % colCor.length]}`;
      host.appendChild(c);
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), v = rnd(70, 170);
      const dx = Math.cos(a) * v, dy = Math.sin(a) * v;
      c.animate(
        [
          { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
          { transform: `translate(${dx}px,${dy}px) rotate(${rnd(-300, 300)}deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${dx * 1.3}px,${dy + 140}px) rotate(${rnd(-600, 600)}deg)`, opacity: 0 },
        ],
        { duration: rnd(900, 1400), easing: "cubic-bezier(.2,.7,.4,1)" }
      ).onfinish = () => c.remove();
    }
  }
  // i regali girano scorrendo: cambia solo il fotogramma
  let fRaf = 0;
  function aggiornaFotogrammi() {
    if (fRaf) return;
    fRaf = requestAnimationFrame(() => {
      fRaf = 0;
      const y = scrollY;
      for (const g of oggetti) {
        if (g.tipo !== "regalo" || !visibili.has(g.o) || gsap.isTweening(g.s)) continue;
        const f = (((Math.floor(g.base + y * 0.012 * g.dir)) % 18) + 18) % 18;
        if (f !== g.f) fotogramma(g.s, g.w, (g.f = f));
      }
    });
  }
  // l'albero gira piano da solo, e più svelto quando scorri
  function giraAlberi(t: number) {
    for (const g of oggetti) {
      if (g.tipo !== "albero" || !(g as any).vis) continue;
      const f = Math.floor(t * 1.6 + scrollY * 0.02) % 24;
      if (f !== g.f) fotogramma(g.s, g.w, (g.f = f));
    }
  }

  // ---------------------------------------------------------------- dove vanno: lettere grandi, titoli, piede
  function oggettiApertura() {
    const hw = $("#hero-word");
    if (!hw) return;
    const hc = caratteri(hw).filter((c) => c.el.classList.contains("ch"));
    if (hc.length < 12) return;
    const cap = (c: Car, o: Parameters<typeof metti>[3]) => (esclusi.add(kc(c)), metti("cap", c, c.el, o));
    if (mob) {
      metti("albero", hc[3], hc[3].el, { scala: 1.25, at: 0.15 });
      metti("regalo", hc[4], hc[4].el, { scala: 0.42, variante: 1, at: 0.55 });
      metti("regalo", hc[2], hc[2].el, { scala: 0.34, variante: 0, at: 0.7 });
      cap(hc[5], { scala: 1.15, tilt: 0.2, dir: -1, at: 0.35 });
    } else {
      metti("albero", hc[3], hc[3].el, { scala: 1.12, at: 0.15 });
      metti("regalo", hc[2], hc[2].el, { scala: 0.36, variante: 0, at: 0.55 });
      metti("regalo", hc[4], hc[4].el, { scala: 0.42, variante: 1, at: 0.65 });
      metti("regalo", hc[4], hc[4].el, { scala: 0.26, variante: 3, at: 0.8, dx: 0.42 });
      cap(hc[0], { scala: 1.12, tilt: -0.16, dir: 1, at: 0.3 });
      cap(hc[hc.length - 1], { scala: 1.12, tilt: 0.18, dir: -1, at: 0.42 });
    }
  }
  function oggettiPiede() {
    const fw = $("#ft-word");
    if (!fw) return;
    const cs = caratteri(fw);
    if (cs.length < 12) return;
    esclusi.add(kc(cs[0]));
    metti("cap", cs[0], cs[0].el, { scala: 1.1, tilt: -0.2, dir: 1, at: 0.2 });
    metti("albero", cs[mob ? 9 : 10], cs[mob ? 9 : 10].el, { scala: 0.95, at: 0.2 });
    metti("regalo", cs[5], cs[5].el, { scala: 0.32, variante: 3, at: 0.4 });
    metti("regalo", cs[6], cs[6].el, { scala: 0.26, variante: 2, at: 0.5 });
  }
  // i titoli entrano da sotto una maschera: neve e oggetti arrivano quando il titolo è al suo posto
  const primaRiga = (cs: Car[]) => {
    let k = 0;
    while (k + 1 < cs.length && Math.abs(cs[k + 1].r.top - cs[0].r.top) < 3) k++;
    return k;
  };
  const cappelloTitolo = (h: HTMLElement, cs: Car[]) => {
    const k = primaRiga(cs);
    esclusi.add(kc(cs[k]));
    metti("cap", cs[k], h, { scala: 1.12, tilt: 0.18, dir: -1, at: 0 });
  };
  const titoli: [string, (h: HTMLElement, cs: Car[]) => void][] = [
    ["#feste h2", (h, cs) => {
      cappelloTitolo(h, cs);
      metti("regalo", cs[cs.length - 1], h, { scala: 0.55, variante: 2, at: 0.15 });
      metti("regalo", cs[cs.length - 3], h, { scala: 0.42, variante: 0, at: 0.25 });
    }],
    ["#storia h2", cappelloTitolo],
    ["#partecipa h2", cappelloTitolo],
  ];
  const fermo = (h: HTMLElement) =>
    $$(".ln", h).every((l) => {
      const m = getComputedStyle(l).transform;
      return m === "none" || Math.abs(new DOMMatrix(m).m42) < 0.5;
    });
  const ioTitoli = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const h = e.target as HTMLElement;
        ioTitoli.unobserve(h);
        const prova = (n: number) => {
          if (!fermo(h) && n < 12) return void setTimeout(() => prova(n + 1), 250);
          const cs = caratteri(h);
          if (cs.length < 3) return;
          titoli.find(([s]) => h.matches(s))?.[1](h, cs);
          neveSu(h, cs);
        };
        prova(0);
      }
    },
    { threshold: 0.3 }
  );
  pulizie.push(() => ioTitoli.disconnect());

  // ---------------------------------------------------------------- luci appese: filo SVG e lampadine; la fisica gira solo quando serve
  const tinte = [0, 1, 2, 3, 4, 0, 1, 4];
  const aloni = ["255,179,71", "255,74,61", "55,212,122", "74,168,255", "255,227,160"];
  function fila(sez: HTMLElement | null, chiodi: [number, number][], slack: number, nf: number) {
    if (!sez || getComputedStyle(sez).display === "none") return;
    posiziona(sez);
    const W = sez.clientWidth;
    const box = document.createElement("div");
    box.className = "xm-fila";
    box.setAttribute("aria-hidden", "true");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "xm-filo");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.appendChild(path);
    box.appendChild(svg);
    const X: number[] = [], Y: number[] = [], OX: number[] = [], OY: number[] = [], pin: boolean[] = [], rest: number[] = [];
    const PASSO = mob ? 15 : 13;
    for (let k = 0; k < chiodi.length - 1; k++) {
      const ax = chiodi[k][0] * W, ay = chiodi[k][1], bx = chiodi[k + 1][0] * W, by = chiodi[k + 1][1];
      const L = Math.hypot(bx - ax, by - ay);
      const n = Math.max(3, Math.round((L * slack) / PASSO));
      for (let i = k ? 1 : 0; i <= n; i++) {
        const t = i / n, p = i === 0 || i === n;
        X.push(ax + (bx - ax) * t);
        // parte già quasi alla forma di riposo: cade solo un poco e si assesta
        Y.push(ay + (by - ay) * t + (p ? 0 : Math.sin(Math.PI * t) * Math.sqrt(0.375 * L * L * (slack - 1)) * (reduce ? 1 : 0.55)));
        pin.push(p);
        rest.push((L * slack) / n);
      }
    }
    X.forEach((x, i) => ((OX[i] = x), (OY[i] = Y[i])));
    const lamp: number[] = [];
    for (let i = 2; i < X.length - 1; i += 3) if (!pin[i] && !pin[i - 1] && !pin[i + 1]) lamp.push(i);
    const sc = mob ? 0.27 : 0.33;
    const lw = SP.lamp.w * sc, lh = SP.lamp.h * sc;
    const bulbs = lamp.map((_, j) => {
      const b = document.createElement("i");
      b.className = "xm-lamp";
      const ci = tinte[(j + nf * 3) % tinte.length];
      b.style.cssText = `width:${lw.toFixed(1)}px;height:${lh.toFixed(1)}px;margin-left:${(-lw / 2).toFixed(1)}px;--alone:rgba(${aloni[ci]},.5);--d:${rnd(1.4, 3.2).toFixed(2)}s;--dl:-${rnd(0, 3).toFixed(2)}s`;
      const s = document.createElement("b");
      s.style.cssText = `background-image:url(${SP.lamp.src});background-size:${(SP.lamp.n * lw).toFixed(1)}px ${lh.toFixed(1)}px;background-position:${(-ci * lw).toFixed(1)}px 0;transition-delay:${(j * 45).toFixed(0)}ms`;
      b.appendChild(s);
      box.appendChild(b);
      return b;
    });
    const th = lamp.map(() => rnd(-0.25, 0.25)), tw = lamp.map(() => 0), pvx = lamp.map(() => 0);
    sez.appendChild(box);
    creati.push(box);
    let quieto = 0;
    const disegna = () => {
      let d = `M${X[0].toFixed(1)} ${Y[0].toFixed(1)}`;
      for (let i = 1; i < X.length - 1; i++) d += `Q${X[i].toFixed(1)} ${Y[i].toFixed(1)} ${((X[i] + X[i + 1]) / 2).toFixed(1)} ${((Y[i] + Y[i + 1]) / 2).toFixed(1)}`;
      d += `L${X[X.length - 1].toFixed(1)} ${Y[Y.length - 1].toFixed(1)}`;
      path.setAttribute("d", d);
      for (let j = 0; j < lamp.length; j++) bulbs[j].style.transform = `translate3d(${X[lamp[j]].toFixed(1)}px,${Y[lamp[j]].toFixed(1)}px,0) rotate(${th[j].toFixed(3)}rad)`;
    };
    const f: Mobile = {
      passo(dt) {
        const h = 1 / 60;
        const steps = clamp(Math.round(dt / h), 1, 3);
        let mv = 0;
        for (let s = 0; s < steps; s++) {
          for (let i = 0; i < X.length; i++) {
            if (pin[i]) continue;
            const vx = (X[i] - OX[i]) * 0.984, vy = (Y[i] - OY[i]) * 0.984;
            OX[i] = X[i];
            OY[i] = Y[i];
            X[i] += vx;
            Y[i] += vy + 1500 * h * h;
            mv = Math.max(mv, Math.abs(vx) + Math.abs(vy));
          }
          for (let it = 0; it < 8; it++)
            for (let i = 0; i < X.length - 1; i++) {
              const dx = X[i + 1] - X[i], dy = Y[i + 1] - Y[i];
              const dd = Math.hypot(dx, dy) || 1e-4;
              const df = (dd - rest[i + 1]) / dd;
              const ka = pin[i] ? 0 : pin[i + 1] ? 1 : 0.5, kb = pin[i + 1] ? 0 : pin[i] ? 1 : 0.5;
              X[i] += dx * df * ka;
              Y[i] += dy * df * ka;
              X[i + 1] -= dx * df * kb;
              Y[i + 1] -= dy * df * kb;
            }
          // le lampadine: piccoli pendoli attaccati al filo
          for (let j = 0; j < lamp.length; j++) {
            const i = lamp[j];
            const vx = (X[i] - OX[i]) / h;
            const ax = (vx - pvx[j]) / h;
            pvx[j] = vx;
            tw[j] += (-68 * Math.sin(th[j]) - clamp(ax, -5000, 5000) / 26 - 2.4 * tw[j]) * h;
            th[j] = clamp(th[j] + tw[j] * h, -1.3, 1.3);
            mv = Math.max(mv, Math.abs(tw[j]) * 0.05);
          }
        }
        disegna();
        quieto = mv < 0.02 ? quieto + 1 : 0;
        return quieto < 30;
      },
    };
    // il cursore (o il dito) che passa tra le luci le fa dondolare
    vicini.add((px, py, vx, vy) => {
      if (!visibili.has(box)) return;
      if (Math.hypot(vx, vy) < 40) return;
      const r = sez.getBoundingClientRect();
      const x = px - r.left, y = py - r.top;
      if (y < -40 || y > 200) return;
      let tocc = false;
      for (let i = 0; i < X.length; i++) {
        if (pin[i]) continue;
        const d = Math.hypot(X[i] - x, Y[i] - y);
        if (d < 80) {
          const k = (1 - d / 80) ** 2;
          X[i] += clamp(vx, -3000, 3000) * 0.0075 * k;
          Y[i] += clamp(vy, -3000, 3000) * 0.0075 * k;
          tocc = true;
        }
      }
      for (let j = 0; j < lamp.length; j++) {
        const d = Math.hypot(X[lamp[j]] - x, Y[lamp[j]] + 16 - y);
        if (d < 54) {
          tw[j] += clamp(vx, -3000, 3000) * 0.012 * (1 - d / 54);
          tocc = true;
        }
      }
      if (tocc) sveglia(f);
    });
    urti.add((a) => {
      if (!visibili.has(box)) return;
      for (let i = 0; i < X.length; i++) if (!pin[i]) Y[i] += clamp(a, -20000, 20000) * 0.00012;
      sveglia(f);
    });
    disegna();
    io.observe(box);
    if (!reduce) sveglia(f);
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add("acceso")));
  }
  function costruisciFile() {
    const y0 = mob ? 4 : 2;
    fila($("#hero"), mob ? [[-0.06, y0], [0.5, y0], [1.06, y0]] : [[-0.03, y0], [0.2, y0], [0.42, y0], [0.63, y0], [0.83, y0], [1.03, y0]], mob ? 1.06 : 1.04, 0);
    // nelle sezioni le luci stanno più alte: non coprono l'occhiello del titolo
    fila($("#feste"), mob ? [[-0.06, -6], [0.5, -6], [1.06, -6]] : [[-0.02, -8], [0.26, -8], [0.5, -8], [0.74, -8], [1.02, -8]], 1.035, 1);
    fila($("#partecipa"), mob ? [[-0.06, -6], [0.5, -6], [1.06, -6]] : [[-0.02, -8], [0.26, -8], [0.52, -8], [0.76, -8], [1.02, -8]], 1.035, 2);
    fila($(".ft"), mob ? [[-0.06, -6], [0.5, -6], [1.06, -6]] : [[-0.02, -8], [0.25, -8], [0.5, -8], [0.75, -8], [1.02, -8]], 1.035, 3);
  }

  // ---------------------------------------------------------------- palline appese nelle sezioni scure
  function pallina(sez: HTMLElement | null, fx: number, L: number, R: number, ci: number) {
    if (!sez) return;
    posiziona(sez);
    const sp = SP.pallina(ci);
    const w = (R * 2) / 0.95, h = (w * sp.h) / sp.w;
    const o = document.createElement("div");
    o.className = "xm-pall";
    o.setAttribute("aria-hidden", "true");
    o.style.left = (fx * 100).toFixed(2) + "%";
    o.innerHTML = `<div class="xm-pall-in"><div class="xm-pall-sw" style="--d:${rnd(3.5, 5.5).toFixed(2)}s;--dl:-${rnd(0, 4).toFixed(2)}s"><i class="xm-spago" style="height:${L.toFixed(0)}px"></i><b style="width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;top:${L.toFixed(0)}px;margin-left:${(-sp.ax * w).toFixed(1)}px;background-image:url(${sp.src})"></b></div></div>`;
    sez.appendChild(o);
    creati.push(o);
    let th = 0, tw = 0;
    const g = 1500 / Math.max(40, L + R);
    const m: Mobile = {
      passo(dt) {
        tw += (-g * Math.sin(th) - 1.2 * tw) * dt;
        th += tw * dt;
        o.style.transform = `rotate(${th.toFixed(4)}rad)`;
        return Math.abs(th) > 0.001 || Math.abs(tw) > 0.002;
      },
    };
    vicini.add((px, py, vx) => {
      if (!visibili.has(o) || Math.abs(vx) < 30) return;
      const b = o.querySelector("b")!.getBoundingClientRect();
      const d = Math.hypot(px - (b.left + b.width / 2), py - (b.top + b.height / 2));
      if (d < R * 2.6) {
        tw += (clamp(vx, -3000, 3000) / (L + R)) * 0.9 * (1 - d / (R * 2.6));
        sveglia(m);
      }
    });
    urti.add((a) => {
      if (!visibili.has(o)) return;
      tw += clamp(a, -20000, 20000) * 0.000008 * (ci % 2 ? 1 : -1);
      sveglia(m);
    });
    io.observe(o);
    if (!reduce) tween.push(gsap.from(o.firstElementChild, { y: -L - h - 40, duration: 1.6, delay: rnd(0.2, 0.7), ease: "elastic.out(1, 0.45)" }));
  }
  function costruisciPalline() {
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
  }

  // ---------------------------------------------------------------- neve posata: un SVG dentro ogni lettera, bottone, foto
  type Seg = { x0: number; dx: number; top: Float32Array; h: Float32Array; cap: Float32Array; ok: Uint8Array; n: number };
  type Strato = { host: HTMLElement; ombra: SVGPathElement; bianco: SVGPathElement; segs: Seg[]; mosso: boolean; max: number };
  const strati: Strato[] = [];
  const stratoDi = new Map<HTMLElement, Strato>();
  function strato(host: HTMLElement, max: number) {
    let s = stratoDi.get(host);
    if (s) {
      s.max = Math.max(s.max, max);
      return s;
    }
    posiziona(host);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "xm-neve");
    svg.setAttribute("aria-hidden", "true");
    const ombra = document.createElementNS("http://www.w3.org/2000/svg", "path") as SVGPathElement;
    ombra.setAttribute("class", "o");
    const bianco = document.createElementNS("http://www.w3.org/2000/svg", "path") as SVGPathElement;
    svg.append(ombra, bianco);
    host.appendChild(svg);
    creati.push(svg);
    s = { host, ombra, bianco, segs: [], mosso: false, max };
    stratoDi.set(host, s);
    strati.push(s);
    io.observe(host);
    return s;
  }
  function segmenti(s: Strato, x0: number, dx: number, tops: Float32Array, max: number) {
    let a = 0;
    while (a < tops.length) {
      while (a < tops.length && isNaN(tops[a])) a++;
      let e = a;
      while (e < tops.length && !isNaN(tops[e])) e++;
      const n = e - a;
      if (n >= 3) {
        const top = tops.slice(a, e), cap = new Float32Array(n), ok = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
          const ed = Math.min(i, n - 1 - i) + 0.5;
          cap[i] = max * Math.pow(Math.min(1, (ed * dx) / (max * 1.6)), 0.55);
          ok[i] = Math.abs(top[Math.min(n - 1, i + 1)] - top[Math.max(0, i - 1)]) / (2 * dx) < 0.8 ? 1 : 0;
        }
        s.segs.push({ x0: x0 + a * dx, dx, top, h: new Float32Array(n), cap, ok, n });
      }
      a = e;
    }
  }
  function neveSu(root: Element, cs?: Car[]) {
    for (const c of cs || caratteri(root)) {
      if (esclusi.has(kc(c))) continue;
      // la neve sta nell'elemento che contiene davvero la lettera, così ne segue ogni movimento
      const host = (c.el.closest(".ch, .fch, .ln, h2, b") as HTMLElement) || c.el;
      const s = strato(host, c.fs * 0.075);
      const hr = host.getBoundingClientRect();
      const step = Math.max(2, Math.round(c.fs / 55));
      const { tops, dx } = cime(c, step);
      const off = c.r.top - hr.top;
      for (let i = 0; i < tops.length; i++) tops[i] += off;
      segmenti(s, c.r.left - hr.left, dx, tops, c.fs * 0.075);
    }
  }
  // il bordo alto di un riquadro con gli angoli tondi (bottoni, foto ad arco, il bollino)
  function neveScatola(el: HTMLElement, host: HTMLElement) {
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 14) return;
    const hr = host.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const rad = (v: string) => Math.min(parseFloat(v) || 0, r.width / 2, r.height / 2);
    const rl = rad(cs.borderTopLeftRadius), rr = rad(cs.borderTopRightRadius);
    const dx = 3, n = Math.floor(r.width / dx), tops = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      let t = 0;
      if (x < rl) t = rl - Math.sqrt(Math.max(0, rl * rl - (rl - x) ** 2));
      else if (x > r.width - rr) t = rr - Math.sqrt(Math.max(0, rr * rr - (x - (r.width - rr)) ** 2));
      tops[i] = t + (r.top - hr.top);
    }
    const max = clamp(r.width * 0.035, 4, el.matches(".btn") ? 7 : 13);
    segmenti(strato(host, max), r.left - hr.left, dx, tops, max);
  }
  // i ritagli (carretto, balcone): la neve segue il contorno vero e lo stesso movimento
  function neveRitaglio(img: HTMLImageElement) {
    if (!img.complete || !img.naturalWidth || !img.offsetParent) return;
    const host = img.offsetParent as HTMLElement;
    const r = img.getBoundingClientRect(), hr = host.getBoundingClientRect();
    if (r.width < 30) return;
    const W = Math.min(300, Math.round(r.width / 2)), H = Math.round((W * img.naturalHeight) / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    try {
      x.drawImage(img, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data;
      const tops = new Float32Array(W).fill(NaN);
      for (let i = 0; i < W; i++)
        for (let y = 0; y < H; y++)
          if (d[(y * W + i) * 4 + 3] > 150) {
            tops[i] = (y * r.height) / H;
            break;
          }
      const ty = Number(gsap.getProperty(img, "y")) || 0;
      const box = document.createElement("div");
      box.className = "xm-rit";
      box.style.cssText = `left:${(r.left - hr.left).toFixed(1)}px;top:${(r.top - hr.top - ty).toFixed(1)}px;width:${r.width.toFixed(1)}px;height:${r.height.toFixed(1)}px`;
      host.appendChild(box);
      creati.push(box);
      const max = clamp(r.width * 0.025, 5, 12);
      segmenti(strato(box, max), 0, r.width / W, tops, max);
      // stessa profondità di scorrimento del ritaglio, nello stesso istante
      const segui = () => (box.style.transform = img.style.transform);
      segui();
      const mo = new MutationObserver(segui);
      mo.observe(img, { attributes: true, attributeFilter: ["style"] });
      pulizie.push(() => mo.disconnect());
    } catch {}
  }
  function costruisciNeve() {
    $$("#hero-word .ch").forEach((ch) => neveSu(ch));
    $$("#ft-word .fch").forEach((ch) => neveSu(ch));
    $$(".num b").forEach((b) => b.offsetParent && neveSu(b));
    $$<HTMLElement>(".pdp .btn").forEach((b) => {
      if (!b.offsetParent || b.closest(".cielo, .mn, .hd, .alto")) return;
      neveScatola(b, b);
    });
    const badge = $("#badge");
    if (badge && !mob) neveScatola(badge, badge);
    $$<HTMLElement>(".fcard .arch, .fcard .pillv, .ev-ph, .tl-ph, #sen-ph").forEach((el) => {
      if (el.offsetParent) neveScatola(el, el.parentElement as HTMLElement);
    });
    $$<HTMLImageElement>("img.cut-carretto, img.cut-balcone").forEach(neveRitaglio);
  }
  // la neve cresce piano: pochi ritocchi al secondo, solo dove si vede
  let tNeve = 0;
  const accumula = () => {
    tNeve += 0.14;
    const rate = tNeve < 10 ? 0.07 : 0.022;
    for (const s of strati) {
      if (!visibili.has(s.host) || !s.segs.length) continue;
      for (let k = 0; k < Math.max(1, s.segs.length / 3); k++) {
        if (Math.random() > 0.55) continue;
        const g = s.segs[(Math.random() * s.segs.length) | 0];
        const i = (Math.random() * g.n) | 0;
        if (!g.ok[i]) continue;
        const add = s.max * rate * 2.4;
        for (let j = -3; j <= 3; j++) {
          const q = i + j;
          if (q >= 0 && q < g.n) g.h[q] = Math.min(g.cap[q], g.h[q] + add * (1 - Math.abs(j) * 0.22));
        }
        s.mosso = true;
      }
      if (s.mosso) disegnaStrato(s);
    }
  };
  function disegnaStrato(s: Strato) {
    s.mosso = false;
    let d = "";
    for (const g of s.segs) {
      // la neve non sta in pendenza: si livella
      const lim = g.dx * 0.85;
      for (let i = 0; i < g.n - 1; i++) {
        const a = g.top[i] - g.h[i], b = g.top[i + 1] - g.h[i + 1], df = b - a;
        if (df > lim && g.h[i] > 0) {
          const m = Math.min(g.h[i], (df - lim) * 0.35);
          g.h[i] -= m;
          g.h[i + 1] = Math.min(g.cap[i + 1], g.h[i + 1] + m);
        } else if (-df > lim && g.h[i + 1] > 0) {
          const m = Math.min(g.h[i + 1], (-df - lim) * 0.35);
          g.h[i + 1] -= m;
          g.h[i] = Math.min(g.cap[i], g.h[i] + m);
        }
      }
      for (let i = 0; i < g.n; i++) if (!g.ok[i]) g.h[i] = 0;
      let i = 0;
      while (i < g.n) {
        while (i < g.n && g.h[i] <= 0.3) i++;
        if (i >= g.n) break;
        const a = i;
        let hm = 0;
        while (i < g.n && g.h[i] > 0.3) hm = Math.max(hm, g.h[i++]);
        const b = i - 1;
        if (hm < 1.3) continue;
        const x = (k: number) => g.x0 + (k + 0.5) * g.dx;
        const x0 = x(a) - g.dx / 2, x1 = x(b) + g.dx / 2;
        let px = x0, py = g.top[a] - g.h[a] * 0.35;
        let p = `M${x0.toFixed(1)} ${(g.top[a] + 1).toFixed(1)}L${x0.toFixed(1)} ${py.toFixed(1)}`;
        for (let k = a; k <= b; k++) {
          const nx = x(k), ny = g.top[k] - g.h[k];
          p += `Q${px.toFixed(1)} ${py.toFixed(1)} ${((px + nx) / 2).toFixed(1)} ${((py + ny) / 2).toFixed(1)}`;
          px = nx;
          py = ny;
        }
        p += `Q${px.toFixed(1)} ${py.toFixed(1)} ${x1.toFixed(1)} ${(g.top[b] - g.h[b] * 0.35).toFixed(1)}L${x1.toFixed(1)} ${(g.top[b] + 1).toFixed(1)}`;
        for (let k = b; k >= a; k--) p += `L${x(k).toFixed(1)} ${(g.top[k] + 1.3).toFixed(1)}`;
        d += p + "Z";
      }
    }
    s.bianco.setAttribute("d", d);
    s.ombra.setAttribute("d", d);
  }
  // spazzare la neve col cursore o col dito
  const sbuffi = document.createElement("div");
  sbuffi.className = "xm-sbuffi";
  sbuffi.setAttribute("aria-hidden", "true");
  document.body.appendChild(sbuffi);
  const puff = (x: number, y: number, vx: number) => {
    const p = document.createElement("i");
    p.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px`;
    sbuffi.appendChild(p);
    p.animate([{ transform: "translate(0,0)", opacity: 1 }, { transform: `translate(${(clamp(vx * 0.08, -60, 60) + rnd(-20, 20)).toFixed(0)}px,${rnd(60, 140).toFixed(0)}px)`, opacity: 0 }], { duration: rnd(700, 1200), easing: "cubic-bezier(.3,.1,.6,1)" }).onfinish = () => p.remove();
  };
  const spazza = (px: number, py: number, vx: number, vy: number) => {
    if (Math.hypot(vx, vy) < 420) return;
    for (const s of strati) {
      if (!visibili.has(s.host) || !s.segs.length) continue;
      const r = s.host.getBoundingClientRect();
      if (px < r.left - 40 || px > r.right + 40 || py < r.top - 60 || py > r.bottom + 10) continue;
      let tolto = false;
      for (const g of s.segs)
        for (let i = 0; i < g.n; i++) {
          const X = r.left + g.x0 + (i + 0.5) * g.dx, Y = r.top + g.top[i] - g.h[i];
          if (Math.abs(X - px) > 22 || Math.abs(Y - py) > 22 || g.h[i] < 0.6) continue;
          g.h[i] *= 0.2;
          tolto = true;
          if (Math.random() < 0.35 && sbuffi.childElementCount < 40) puff(X, Y, vx);
        }
      if (tolto) disegnaStrato(s);
    }
  };

  // ---------------------------------------------------------------- neve che cade: solo CSS, la muove il browser
  const fiocchi = document.createElement("div");
  fiocchi.className = "xm-fiocchi";
  fiocchi.setAttribute("aria-hidden", "true");
  if (!reduce) {
    const N = mob ? 40 : 76;
    let h = "";
    for (let i = 0; i < N; i++) {
      const z = Math.pow(Math.random(), 0.8);
      const d = 9 + (1 - z) * 12;
      h += `<i style="--x:${rnd(0, 100).toFixed(1)}vw;--d:${d.toFixed(1)}s;--dl:-${rnd(0, d).toFixed(1)}s"><b style="--s:${(2 + z * 5).toFixed(1)}px;--dx:${rnd(8, 30).toFixed(0)}px;--d2:${rnd(2.5, 5).toFixed(1)}s;--o:${(0.45 + z * 0.5).toFixed(2)}"></b></i>`;
    }
    fiocchi.innerHTML = h;
  }
  document.body.appendChild(fiocchi);
  // sul meteo vero non nevica per finta
  const meteoEl = $("#meteo");
  if (meteoEl) {
    const iom = new IntersectionObserver(([e]) => fiocchi.classList.toggle("via", e.intersectionRatio > 0.3), { threshold: [0, 0.3, 0.6] });
    iom.observe(meteoEl);
    pulizie.push(() => iom.disconnect());
  }

  // ---------------------------------------------------------------- scintille dietro al cursore (solo col mouse)
  if (fine && !reduce) {
    let acc = 0, lx = 0, ly = 0;
    const sc = (e: PointerEvent) => {
      acc += Math.hypot(e.clientX - lx, e.clientY - ly);
      lx = e.clientX;
      ly = e.clientY;
      if (acc < 18 || sbuffi.childElementCount > 50) return;
      acc = 0;
      const s = document.createElement("b");
      s.style.cssText = `left:${(e.clientX + rnd(-6, 6)).toFixed(0)}px;top:${(e.clientY + rnd(-6, 6)).toFixed(0)}px`;
      sbuffi.appendChild(s);
      s.addEventListener("animationend", () => s.remove(), { once: true });
    };
    addEventListener("pointermove", sc, { passive: true });
    pulizie.push(() => removeEventListener("pointermove", sc));
  }

  // ---------------------------------------------------------------- tutto insieme
  const ondeggia = (px: number, py: number, vx: number) => {
    if (Math.abs(vx) < 40) return;
    for (const g of oggetti) {
      if (!visibili.has(g.o)) continue;
      const r = g.o.getBoundingClientRect();
      const R = Math.max(60, r.width * 0.8);
      const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
      if (d < R) {
        g.tw += clamp(vx, -3000, 3000) * 0.0028 * (1 - d / R);
        sveglia(g.m);
      }
    }
  };
  const strattoni = (a: number) => {
    for (const g of oggetti) if (g.tipo === "cap" && visibili.has(g.o)) (g.tw += clamp(a, -20000, 20000) * 0.00006), sveglia(g.m);
  };
  function costruisci() {
    vicini.add(ondeggia);
    vicini.add(spazza);
    urti.add(strattoni);
    oggettiApertura();
    oggettiPiede();
    costruisciNeve();
    costruisciFile();
    costruisciPalline();
    $$<HTMLElement>("h2.display:not(.alto-t)").forEach((h) => h.offsetParent && !h.closest(".cielo") && ioTitoli.observe(h));
    aggiornaFotogrammi();
    if (reduce)
      for (const s of strati) {
        for (const g of s.segs) for (let i = 0; i < g.n; i++) g.h[i] = g.cap[i] * 0.6;
        disegnaStrato(s);
      }
  }
  costruisci();
  const neveTimer = reduce ? 0 : window.setInterval(accumula, 140);

  // ridimensionamento: si rifà tutto (pochi millisecondi)
  let rt = 0, w0 = larg();
  const onResize = () => {
    clearTimeout(rt);
    rt = window.setTimeout(() => {
      if (Math.abs(larg() - w0) < 3) return;
      w0 = larg();
      mob = w0 <= 760;
      togli();
      costruisci();
    }, 400);
  };
  addEventListener("resize", onResize);
  pulizie.push(() => removeEventListener("resize", onResize));

  function togli() {
    for (const t of tween) t.kill();
    tween.length = 0;
    for (const el of creati) el.remove();
    creati.length = 0;
    oggetti.length = 0;
    strati.length = 0;
    stratoDi.clear();
    esclusi.clear();
    svegli.clear();
    vicini.clear();
    urti.clear();
    visibili.clear();
    io.disconnect();
    ioAlberi.disconnect();
    sempre.delete(giraAlberi);
  }

  const spegni = async () => {
    clearInterval(neveTimer);
    svegli.clear();
    sempre.clear();
    const tl = gsap.timeline();
    tl.to(".xm-o .xm-s, .xm-pall-in", { y: -innerHeight * 0.8, opacity: 0, duration: 0.6, ease: "power3.in", stagger: 0.02 }, 0);
    tl.to(".xm-fila, .xm-neve, .xm-fiocchi", { opacity: 0, duration: 0.5 }, 0.1);
    await tl.then();
    cancelAnimationFrame(raf);
    pulizie.forEach((f) => f());
    togli();
    fiocchi.remove();
    sbuffi.remove();
  };
  return { spegni };
}
