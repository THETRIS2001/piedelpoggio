// Home di Piedelpoggio: scorrimento morbido, animazioni, meteo e numeri dell'archivio.
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];

const html = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
if (reduce) html.classList.add("reduce");

// ------------------------------------------------------------------ scorrimento
// Lenis solo con mouse/trackpad: su telefono resta lo scorrimento nativo (niente scatti su iPhone).
let lenis: Lenis | null = null;
if (!reduce) {
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

// ------------------------------------------------------------------ parola che riempie la larghezza
function fit(el: HTMLElement | null, inner: HTMLElement | null, avail: () => number, maxVh: number) {
  if (!el || !inner) return;
  el.style.fontSize = "100px";
  const w = inner.getBoundingClientRect().width;
  const size = Math.min((100 * avail()) / w, (innerHeight * maxVh) / 100);
  el.style.fontSize = size.toFixed(2) + "px";
}
// il margine laterale reale (--pad è un clamp: lo legge da un .wrap già calcolato)
const pad = () => parseFloat(getComputedStyle($(".wrap")!).paddingLeft) || 20;
const wrapInner = (el: HTMLElement) => {
  const w = el.closest(".wrap") as HTMLElement;
  const cs = getComputedStyle(w);
  return w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
};
const heroWord = $("#hero-word");
const heroInner = $(".hw-in", heroWord || document);
const ftWord = $("#ft-word");
let ftInner: HTMLElement | null = null;
if (ftWord) {
  ftWord.innerHTML = `<span style="display:inline-block">${ftWord.textContent}</span>`;
  ftInner = ftWord.firstElementChild as HTMLElement;
}
const fitAll = () => {
  fit(heroWord, heroInner, () => innerWidth - 2 * pad(), 40);
  fit(ftWord, ftInner, () => wrapInner(ftWord!), 40);
};
fitAll();
document.fonts?.ready.then(() => {
  fitAll();
  ScrollTrigger.refresh();
});

// ------------------------------------------------------------------ testata e menu
const menu = $("#menu")!;
const openBtn = $("#menu-open")!;
const closeBtn = $("#menu-close")!;
const hd = $("#hd")!;
const hero = $("#hero")!;
ScrollTrigger.create({
  start: 0,
  end: "max",
  onUpdate(self) {
    const y = self.scroll();
    hd.classList.toggle("hide", y > 160 && self.direction === 1 && !menu.classList.contains("open"));
  },
});
function setMenu(open: boolean) {
  menu.classList.toggle("open", open);
  openBtn.setAttribute("aria-expanded", String(open));
  if (open) {
    lenis?.stop();
    document.body.style.overflow = "hidden";
    closeBtn.focus({ preventScroll: true });
  } else {
    lenis?.start();
    document.body.style.overflow = "";
    openBtn.focus({ preventScroll: true });
  }
}
openBtn.addEventListener("click", () => setMenu(true));
closeBtn.addEventListener("click", () => setMenu(false));
addEventListener("keydown", (e) => e.key === "Escape" && menu.classList.contains("open") && setMenu(false));

// ------------------------------------------------------------------ link interni e stagione
if (html.classList.contains("natale")) $("#badge")?.setAttribute("href", "#feste");
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null;
  if (!a) return;
  const id = a.getAttribute("href")!;
  if (id.length < 2 || !document.querySelector(id)) return;
  e.preventDefault();
  lenis ? lenis.scrollTo(id, { duration: 1.4 }) : document.querySelector(id)!.scrollIntoView({ behavior: "smooth" });
});

// ------------------------------------------------------------------ apertura
const chiesa = $("#hero-chiesa");
const chiesaNeve = $("#hero-chiesa-neve");
const chiese = [chiesa, chiesaNeve].filter(Boolean) as HTMLElement[];
const badge = $("#badge");
const card = $("#hero-meteo");
if (!reduce && heroWord) {
  const split = SplitText.create(heroInner!, { type: "chars", charsClass: "ch" });
  fitAll();
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(split.chars, { yPercent: 110, duration: 1.3, stagger: { each: 0.035, from: "center" } }, 0.1)
    .from(chiese, { yPercent: 28, duration: 1.6 }, 0.25)
    .to("[data-in]", { opacity: 1, y: 0, duration: 1.1, stagger: 0.08 }, 0.55)
    .from(badge, { scale: 0.6, rotate: -40, opacity: 0, duration: 1.2, ease: "back.out(1.6)" }, 0.9);
  gsap.set(heroWord, { overflow: "hidden", paddingBottom: "0.06em" });
  tl.add(() => gsap.set(heroWord, { overflow: "visible" }));

  // il cursore sposta i livelli: la chiesa davanti si muove più della scritta dietro
  if (finePointer) {
    const layers: [HTMLElement | null, number][] = [[heroInner, 16], [chiesa, -40], [chiesaNeve, -40], [badge, 52], [card, 64]];
    const movers = layers
      .filter(([el]) => el)
      .map(([el, k]) => ({ k, x: gsap.quickTo(el!, "x", { duration: 0.9, ease: "power3" }), y: gsap.quickTo(el!, "y", { duration: 0.9, ease: "power3" }) }));
    hero.addEventListener("pointermove", (e) => {
      const nx = e.clientX / innerWidth - 0.5;
      const ny = e.clientY / innerHeight - 0.5;
      movers.forEach((m) => (m.x(nx * m.k), m.y(ny * m.k * 0.6)));
    });
  }
  // scorrendo: la scritta resta indietro, la chiesa sale
  gsap.to(heroWord, { yPercent: 38, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
  gsap.to(chiese, { yPercent: -14, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
  gsap.to(".hero-head", { yPercent: -45, opacity: 0.2, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
  // le lettere si separano scorrendo, ognuna alla sua velocità; la chiesa si avvicina
  const onda = split.chars.map((_, i) => 6 + 26 * Math.abs(Math.sin(i * 1.7 + 0.6)));
  const fsz = () => parseFloat(getComputedStyle(heroWord).fontSize) || 100;
  gsap.to(split.chars, { y: (i) => (onda[i] * fsz()) / 100, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.4, invalidateOnRefresh: true } });
  gsap.to(chiese, { scale: 1.09, transformOrigin: "50% 100%", ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
  gsap.to(badge, { rotate: 160, ease: "none", scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.6 } });
}

// ------------------------------------------------------------------ dall'alto: il riquadro si apre a tutto schermo
const video = $("#hero-video") as HTMLVideoElement | null;
const frame = $("#alto-frame");
if (video && frame) {
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    // sul telefono la versione leggera: stessa ripresa, un terzo del peso
    video.src = innerWidth <= 900 || matchMedia("(pointer: coarse)").matches ? "/video/hero_720.mp4" : "/video/hero_1080.mp4";
    video.preload = "auto";
  };
  const play = () => video.play().catch(() => {});
  // il video si scarica appena la pagina è pronta, così quando arrivi c'è già
  addEventListener("load", () => setTimeout(load, 600), { once: true });
  new IntersectionObserver(([e]) => (e.isIntersecting ? (load(), play()) : video.pause()), { rootMargin: "300px 0px" }).observe(frame);
  addEventListener("touchstart", play, { passive: true, once: true });

  // il riquadro ad arco si apre fino a tutto schermo.
  // Col mouse: ritaglio (clip-path). Col dito: una maschera ad arco che si ingrandisce, solo trasformazioni,
  // così su iPhone non si ridisegna niente mentre scorri.
  const altoSez = $("#alto")!;
  const maschera = $("#alto-mask") as unknown as SVGSVGElement | null;
  const touch = matchMedia("(pointer: coarse)").matches;
  const mob = () => innerWidth <= 900;
  let sMax = 3;
  const costruisciMaschera = () => {
    if (!maschera) return;
    const W = altoSez.querySelector<HTMLElement>(".alto-sticky")!.clientWidth, H = altoSez.querySelector<HTMLElement>(".alto-sticky")!.clientHeight;
    const hw = W * (mob() ? 0.76 : 0.32), hh = H * (mob() ? 0.46 : 0.58);
    const cx = W / 2, cy = H / 2, x0 = cx - hw / 2, x1 = cx + hw / 2, y0 = cy - hh / 2, y1 = cy + hh / 2;
    const r = Math.min(hw / 2, hh * 0.8), rb = mob() ? 22 : 28;
    maschera.setAttribute("viewBox", `0 0 ${W} ${H}`);
    maschera.querySelector("path")!.setAttribute("d", `M0 0H${W}V${H}H0Z M${x0} ${y0 + r}A${r} ${r} 0 0 1 ${x1} ${y0 + r}V${y1 - rb}Q${x1} ${y1} ${x1 - rb} ${y1}H${x0 + rb}Q${x0} ${y1} ${x0} ${y1 - rb}Z`);
    // quanto ingrandire perché l'arco contenga tutto lo schermo
    const dentro = (px: number, py: number, s: number) => {
      const x = cx + (px - cx) / s, y = cy + (py - cy) / s;
      if (x < x0 || x > x1 || y > y1 || y < y0) return false;
      if (y < y0 + r) return Math.hypot(x - cx, y - (y0 + r)) <= r;
      return true;
    };
    let s = 1;
    while (s < 12 && ![[0, 0], [W, 0], [0, H], [W, H]].every(([px, py]) => dentro(px, py, s))) s += 0.02;
    sMax = s * 1.01;
  };
  const usaMaschera = touch && !!maschera;
  if (usaMaschera) {
    altoSez.classList.add("mask-on");
    costruisciMaschera();
    addEventListener("resize", costruisciMaschera);
  }
  const setClip = (p: number) => {
    if (usaMaschera) {
      maschera!.style.transform = `scale(${(1 + (sMax - 1) * p).toFixed(4)})`;
      maschera!.style.visibility = p >= 0.999 ? "hidden" : "visible";
      return;
    }
    const e = 1 - p;
    const v = mob() ? 27 * e : 21 * e;
    const h = mob() ? 12 * e : 34 * e;
    const rt = Math.round(999 * e);
    const rb = Math.round((mob() ? 22 : 28) * e);
    const c = `inset(${v.toFixed(2)}% ${h.toFixed(2)}% ${v.toFixed(2)}% ${h.toFixed(2)}% round ${rt}px ${rt}px ${rb}px ${rb}px)`;
    frame.style.clipPath = c;
    (frame.style as any).webkitClipPath = c;
  };
  setClip(0);
  if (reduce) setClip(1);
  else {
    const L = $("#alto-l"), R = $("#alto-r");
    ScrollTrigger.create({
      trigger: "#alto",
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate(self) {
        const p = gsap.utils.clamp(0, 1, self.progress / 0.8);
        const q = gsap.parseEase("power2.inOut")(p);
        setClip(q);
        video.style.transform = `scale(${(1.25 - 0.25 * q).toFixed(4)})`;
        const t = gsap.utils.clamp(0, 1, self.progress / 0.55);
        if (L && R) {
          const dx = mob() ? 0 : t * 60;
          const dy = mob() ? t * 60 : 0;
          L.style.transform = `translate3d(${-dx}%, ${-dy}%, 0)`;
          R.style.transform = `translate3d(${dx}%, ${dy}%, 0)`;
          L.style.opacity = R.style.opacity = String(1 - t);
        }
      },
    });
  }
}

// ------------------------------------------------------------------ comparse
if (!reduce) {
  ScrollTrigger.batch("[data-up]", {
    start: "top 98%",
    once: true,
    onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out", stagger: 0.05, overwrite: true }),
  });
  $$("[data-split]").forEach((el) => {
    SplitText.create(el, {
      type: "lines",
      mask: "lines",
      linesClass: "ln",
      autoSplit: true,
      onSplit: (self) =>
        gsap.from(self.lines, {
          yPercent: 105,
          duration: 0.95,
          ease: "expo.out",
          stagger: 0.07,
          scrollTrigger: { trigger: el, start: "top 94%", once: true },
        }),
    });
  });
}

// il manifesto si accende parola per parola, le frasi chiave si evidenziano
const introText = $("#intro-text");
if (introText) {
  const words = $$(".w", introText);
  if (reduce) {
    words.forEach((w) => ((w.style.opacity = "1"), w.style.setProperty("--mk", "100%")));
  } else {
    const tl = gsap.timeline({ scrollTrigger: { trigger: introText, start: "top 78%", end: "bottom 42%", scrub: 0.6 } });
    words.forEach((w, i) => {
      tl.to(w, { opacity: 1, duration: 1, ease: "none" }, i * 0.32);
      if (w.classList.contains("mark")) tl.to(w, { "--mk": "100%", duration: 2.2, ease: "none" }, i * 0.32 + 0.4);
    });
  }
}

// ------------------------------------------------------------------ profondità dei ritagli
if (!reduce) {
  const k = innerWidth < 900 ? 0.5 : 1;
  $$("[data-par]").forEach((el) => {
    const d = parseFloat(el.dataset.par || "0") * k;
    gsap.fromTo(el, { y: -d / 2 }, { y: d / 2, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
  });
}

// ------------------------------------------------------------------ numeri che contano
function countUp(el: HTMLElement) {
  if (reduce) return;
  const from = parseInt(el.dataset.from || "0", 10);
  el.textContent = String(from);
  ScrollTrigger.create({
    trigger: el,
    start: "top 88%",
    once: true,
    onEnter: () => {
      const o = { v: from };
      gsap.to(o, {
        v: () => parseInt(el.dataset.count || "0", 10),
        duration: 1.8,
        ease: "expo.out",
        onUpdate: () => (el.textContent = String(Math.round(o.v))),
        onComplete: () => (el.dataset.done = "1"),
      });
    },
  });
}
function setCount(el: HTMLElement | null, n: number) {
  if (!el) return;
  el.dataset.count = String(n);
  if (reduce || el.dataset.done) el.textContent = String(n);
}
$$("[data-count]").forEach(countUp);

// nastro dei luoghi: scorre sempre, accelera con lo scorrimento della pagina
const ribbon = $("#ribbon");
if (ribbon && !reduce) {
  const loop = gsap.fromTo(ribbon, { xPercent: 0 }, { xPercent: -50, duration: 38, ease: "none", repeat: -1 });
  let dir = 1, target = 1, cur = 1;
  ScrollTrigger.create({
    trigger: ribbon,
    start: "top bottom",
    end: "bottom top",
    onUpdate(self) {
      const v = self.getVelocity();
      if (Math.abs(v) > 20) dir = v > 0 ? 1 : -1;
      target = dir * gsap.utils.clamp(1, 7, 1 + Math.abs(v) / 260);
    },
  });
  gsap.ticker.add(() => {
    target += (dir - target) * 0.04;
    cur += (target - cur) * 0.12;
    loop.timeScale(cur);
  });
}

// ------------------------------------------------------------------ l'estate: binario orizzontale
// le foto delle schede scorrono dentro la cornice e le schede si piegano un poco con la velocità
const evImgs = $$<HTMLImageElement>(".ev-ph img");
const evCards = $$(".ev");
if (!reduce) gsap.set(evImgs, { scale: 1.22 });
let evTilt = 0;
function evPar(vel: number) {
  if (reduce) return;
  const w = innerWidth;
  evCards.forEach((c, i) => {
    const r = c.getBoundingClientRect();
    if (r.right < -100 || r.left > w + 100) return;
    const p = (r.left + r.width / 2 - w / 2) / w;
    const img = evImgs[i];
    if (img) gsap.set(img, { xPercent: -p * 14 });
  });
  const t = gsap.utils.clamp(-7, 7, vel / -260);
  if (Math.abs(t - evTilt) > 0.05) {
    evTilt = t;
    gsap.to(evCards, { rotate: t * 0.6, skewX: t * 0.5, duration: 0.6, ease: "power3", overwrite: "auto", stagger: 0.01 });
    gsap.to(evCards, { rotate: 0, skewX: 0, duration: 1.1, ease: "elastic.out(1,0.5)", delay: 0.35, overwrite: false });
  }
}
const track = $("#est-track");
const bar = $("#est-bar");
const scroller = $("#est-scroller");
if (track && bar && scroller) {
  const mm = gsap.matchMedia();
  mm.add("(min-width: 901px) and (pointer: fine)", () => {
    if (reduce) return;
    const dist = () => Math.max(0, track.scrollWidth - innerWidth);
    gsap.to(track, {
      x: () => -dist(),
      ease: "none",
      scrollTrigger: {
        trigger: "#est-pin",
        start: () => `center center`,
        end: () => `+=${dist()}`,
        pin: true,
        scrub: 0.8,
        invalidateOnRefresh: true,
        anticipatePin: 1,
        onUpdate: (self) => (gsap.set(bar, { scaleX: self.progress }), evPar(self.getVelocity())),
      },
    });
  });
  mm.add("(max-width: 900px), (pointer: coarse)", () => {
    const upd = () => {
      const m = scroller.scrollWidth - scroller.clientWidth;
      bar.style.transform = `scaleX(${m > 0 ? scroller.scrollLeft / m : 0})`;
      evPar(0);
    };
    scroller.addEventListener("scroll", upd, { passive: true });
    upd();
    return () => scroller.removeEventListener("scroll", upd);
  });
}

// ------------------------------------------------------------------ sentieri: la foto segue la riga
const senPh = $("#sen-ph");
if (senPh && finePointer) {
  const base = senPh.querySelector("img")!;
  const top = base.cloneNode() as HTMLImageElement;
  top.style.opacity = "0";
  senPh.appendChild(top);
  let cur = base.src;
  const torre = $(".cut-torre");
  $$(".trail").forEach((t) => {
    const src = t.dataset.img!;
    new Image().src = src;
    t.addEventListener("mouseenter", () => {
      if (src === cur) return;
      cur = src;
      // la torre ritagliata sparisce quando la foto mostra già la torre
      torre?.classList.toggle("off", src.includes("sen-torre"));
      top.src = src;
      gsap.fromTo(top, { opacity: 0 }, {
        opacity: 1,
        duration: 0.5,
        ease: "power2.out",
        overwrite: true,
        onComplete: () => {
          base.src = src;
          top.style.opacity = "0";
        },
      });
    });
  });
}

// ------------------------------------------------------------------ storia: la linea passa per i pallini
const tl = $("#tl");
if (tl) {
  const line = $(".tl-line", tl)!;
  const fill = $("#tl-fill")!;
  const items = $$(".tl-it", tl);
  const dots = items.map((it) => $(".dot", it)!);
  const place = () => {
    const r = tl.getBoundingClientRect();
    const c = (d: HTMLElement) => {
      const b = d.getBoundingClientRect();
      return { x: b.left - r.left + b.width / 2, y: b.top - r.top + b.height / 2 };
    };
    const a = c(dots[0]);
    const z = c(dots[dots.length - 1]);
    for (const el of [line, fill]) {
      el.style.left = `${a.x - 1}px`;
      el.style.top = `${a.y}px`;
      el.style.height = `${z.y - a.y}px`;
    }
    return { a, z };
  };
  place();
  ScrollTrigger.addEventListener("refreshInit", place);
  if (reduce) {
    fill.style.transform = "scaleY(1)";
    items.forEach((i) => i.classList.add("on"));
  } else {
    gsap.fromTo(fill, { scaleY: 0 }, {
      scaleY: 1,
      ease: "none",
      scrollTrigger: {
        trigger: tl,
        start: () => `top+=${parseFloat(line.style.top) || 0} 60%`,
        end: () => `top+=${(parseFloat(line.style.top) || 0) + (parseFloat(line.style.height) || 0)} 60%`,
        scrub: 0.3,
        invalidateOnRefresh: true,
      },
    });
    // il pallino si accende quando la linea lo raggiunge (stesso punto: 60% dello schermo)
    dots.forEach((d, i) =>
      ScrollTrigger.create({ trigger: d, start: "center 60%", end: "max", onToggle: (s) => items[i].classList.toggle("on", s.isActive) })
    );
  }
}

// ------------------------------------------------------------------ meteo: il cielo sopra il paese, in diretta
let datiVecchi = false;
// Dati Open-Meteo per il paese (927 m) e per la cima del Monte di Cambio (2036 m nel modello): ogni effetto segue il tempo vero.
const WMO: Record<number, string> = {
  0: "Sereno", 1: "Poco nuvoloso", 2: "Parzialmente nuvoloso", 3: "Coperto",
  45: "Nebbia", 48: "Nebbia con brina",
  51: "Pioviggine leggera", 53: "Pioviggine", 55: "Pioviggine intensa", 56: "Pioviggine gelata", 57: "Pioviggine gelata",
  61: "Pioggia debole", 63: "Pioggia", 65: "Pioggia forte", 66: "Pioggia gelata", 67: "Pioggia gelata forte",
  71: "Neve debole", 73: "Neve", 75: "Neve forte", 77: "Nevischio",
  80: "Rovesci deboli", 81: "Rovesci", 82: "Rovesci forti", 85: "Rovesci di neve", 86: "Forti rovesci di neve",
  95: "Temporale", 96: "Temporale con grandine", 99: "Temporale con grandine",
};
// icone animate Meteocons (licenza MIT, in /home/meteo)
function icona(code: number, day = true) {
  const dn = day ? "day" : "night";
  if (code === 0) return `clear-${dn}`;
  if (code === 1 || code === 2) return `partly-cloudy-${dn}`;
  if (code === 3) return `overcast-${dn}`;
  if (code === 45 || code === 48) return `fog-${dn}`;
  if (code >= 51 && code <= 57) return `partly-cloudy-${dn}-drizzle`;
  if (code >= 61 && code <= 67) return "rain";
  if (code >= 80 && code <= 82) return `partly-cloudy-${dn}-rain`;
  if (code === 71 || code === 73 || code === 75 || code === 77) return "snow";
  if (code === 85 || code === 86) return `partly-cloudy-${dn}-snow`;
  if (code >= 95) return `thunderstorms-${dn}`;
  return `partly-cloudy-${dn}`;
}
const ico = (n: string) => `/home/meteo/${n}.svg`;
const hm = (iso: string) => iso.slice(11, 16);
const toMin = (iso: string) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16);
const cielo = $("#meteo");
const isRain = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
const isSnow = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;

// nuvole vere (ritagliate da una foto di cielo sopra i Monti Reatini): quante ne dice la copertura, veloci quanto il vento
function nuvole(cover: number, wind: number) {
  const box = $("#c-clouds");
  if (!box) return;
  const n = cover < 8 ? 0 : Math.max(1, Math.round((cover / 100) * 9));
  const dur = gsap.utils.clamp(45, 220, 220 - wind * 6);
  box.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const c = document.createElement("img");
    c.className = "cl";
    c.alt = "";
    c.src = `/home/nuvole/n${i % 4}.webp`;
    const big = i % 4 < 2;
    const w = (big ? 340 : 160) + Math.random() * (big ? 320 : 140);
    const d = dur * (0.75 + Math.random() * 0.5);
    c.style.cssText = `--w:${w.toFixed(0)}px;--o:${(0.75 + Math.random() * 0.25).toFixed(2)};--d:${d.toFixed(0)}s;--dl:-${(Math.random() * d).toFixed(0)}s;top:${(2 + Math.random() * 40).toFixed(1)}%`;
    box.appendChild(c);
  }
}

// pioggia e neve su canvas: due o tre piani di profondità, inclinate dal vento vero; ferme quando non si vedono
type Fx = { kind: "pioggia" | "neve" | null; intensity: number; wind: number };
function precip(cv: HTMLCanvasElement | null, fx: Fx) {
  if (!cv || reduce) return;
  const host = cv as any;
  if (host._set) return host._set(fx);
  const ctx = cv.getContext("2d")!;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  let W = 0, H = 0, on = false, cur: Fx = fx;
  let P: { x: number; y: number; v: number; r: number; z: number; s: number }[] = [];
  const size = () => { W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  const seed = () => {
    const base = cur.kind === "neve" ? 160 : 220;
    const N = cur.kind ? Math.round(base * gsap.utils.clamp(0.35, 1.8, cur.intensity) * (W / 1440 + 0.35)) : 0;
    P = Array.from({ length: N }, () => {
      const z = Math.random();
      return cur.kind === "neve"
        ? { x: Math.random() * W, y: Math.random() * H, v: 0.35 + z * 1.3, r: 0.8 + z * 2.6, z, s: Math.random() * 6.28 }
        : { x: Math.random() * W, y: Math.random() * H, v: 9 + z * 9, r: 0, z, s: 0 };
    });
  };
  host._set = (f: Fx) => { cur = f; seed(); if (!f.kind) ctx.clearRect(0, 0, W, H); };
  size(); seed();
  addEventListener("resize", () => { size(); seed(); });
  new IntersectionObserver(([e]) => (on = e.isIntersecting)).observe(cv);
  gsap.ticker.add(() => {
    if (!on || !cur.kind) return;
    ctx.clearRect(0, 0, W, H);
    const slant = gsap.utils.clamp(-0.6, 0.6, cur.wind / 60);
    if (cur.kind === "pioggia") {
      for (const layer of [0, 1]) {
        ctx.strokeStyle = layer ? "rgba(225,235,248,.55)" : "rgba(225,235,248,.28)";
        ctx.lineWidth = layer ? 1.4 : 0.9;
        ctx.beginPath();
        for (const p of P) {
          if ((p.z > 0.55 ? 1 : 0) !== layer) continue;
          const len = 10 + p.z * 14;
          ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - slant * len, p.y + len);
          p.y += p.v; p.x -= slant * p.v;
          if (p.y > H) { p.y = -20; p.x = Math.random() * (W + 200) - 100; }
        }
        ctx.stroke();
      }
    } else {
      for (const p of P) {
        p.s += 0.012 + p.z * 0.01; p.y += p.v; p.x += Math.sin(p.s) * 0.6 + slant * 1.2;
        if (p.y > H) { p.y = -6; p.x = Math.random() * W; }
        if (p.x > W + 10) p.x = -10; else if (p.x < -10) p.x = W + 10;
        ctx.globalAlpha = 0.45 + p.z * 0.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fillStyle = "#fff"; ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  });
}

// lampi, solo quando c'è davvero un temporale
let lampiTimer = 0;
function lampi(on: boolean) {
  clearTimeout(lampiTimer);
  const f = $("#c-flash");
  if (!on || !f || reduce) return;
  const go = () => {
    f.style.setProperty("--fx", `${(15 + Math.random() * 70).toFixed(0)}%`);
    gsap.timeline().set(f, { opacity: 0 }).to(f, { opacity: 0.9, duration: 0.05 }).to(f, { opacity: 0.1, duration: 0.08 }).to(f, { opacity: 0.7, duration: 0.05 }).to(f, { opacity: 0, duration: 0.6, ease: "power2.out" });
    lampiTimer = window.setTimeout(go, 3500 + Math.random() * 7000);
  };
  lampiTimer = window.setTimeout(go, 1200);
}

// la luna con la sua fase vera di stanotte
function luna(date: Date) {
  const syn = 29.530588853;
  const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5;
  const p = ((days % syn) + syn) % syn / syn; // 0 nuova, 0,5 piena
  const r = 46, k = Math.cos(2 * Math.PI * p), waxing = p < 0.5, rx = Math.abs(k) * r;
  const outer = waxing ? 1 : 0, inner = (k > 0) === waxing ? 0 : 1;
  return `M 50 ${50 - r} A ${r} ${r} 0 0 ${outer} 50 ${50 + r} A ${rx.toFixed(2)} ${r} 0 0 ${inner} 50 ${50 - r} Z`;
}

// prossime ore: una curva bianca sul cielo; le temperature stanno sopra ai punti
function ore(h: any) {
  const cols = $("#c-hcols"), svg = $("#c-hline") as unknown as SVGSVGElement | null;
  if (!cols || !svg) return;
  cols.querySelectorAll(".co-col").forEach((e) => e.remove());
  const n = h.time.length;
  cols.style.setProperty("--n", String(n));
  const T = h.temperature_2m as number[];
  const lo = Math.min(...T), hi = Math.max(...T), span = Math.max(1, hi - lo);
  const yOf = (t: number) => 112 + (1 - (t - lo) / span) * 52;
  h.time.forEach((t: string, i: number) => {
    const d = document.createElement("div");
    d.className = "co-col";
    const pp = h.precipitation_probability?.[i] ?? 0;
    d.style.setProperty("--y", yOf(T[i]).toFixed(1) + "px");
    d.innerHTML = `<span class="hh">${i === 0 && !datiVecchi ? "Ora" : t.slice(11, 13)}</span><img src="${ico(icona(h.weather_code[i], h.is_day[i] === 1))}" alt="${WMO[h.weather_code[i]] ?? ""}" /><span class="tt">${Math.round(T[i])}°</span><span class="pp">${pp >= 20 ? pp + "%" : ""}</span>`;
    cols.appendChild(d);
  });
  const draw = () => {
    const cs = [...cols.querySelectorAll<HTMLElement>(".co-col")];
    const W = cols.scrollWidth;
    const pts = cs.map((c, i) => [c.offsetLeft + c.offsetWidth / 2, yOf(T[i])] as [number, number]);
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2, k = 0.18;
      d += ` C ${(p1[0] + (p2[0] - p0[0]) * k).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) * k).toFixed(1)}, ${(p2[0] - (p3[0] - p1[0]) * k).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) * k).toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    svg.setAttribute("viewBox", `0 0 ${W} 196`);
    svg.style.width = W + "px";
    svg.innerHTML = `<defs><linearGradient id="coGrad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path class="area" fill="url(#coGrad)" d="${d} L ${pts[pts.length - 1][0].toFixed(1)} 180 L ${pts[0][0].toFixed(1)} 180 Z"/><path class="ln" d="${d}"/>${pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5"/>`).join("")}`;
  };
  $("#c-hours")!.hidden = false;
  draw();
  const w = cols as any;
  if (!w._ro) {
    w._ro = new ResizeObserver(() => draw());
    w._ro.observe(cols);
  }
  if (!reduce && primaVolta) {
    const ln = svg.querySelector<SVGPathElement>(".ln")!;
    const L = ln.getTotalLength();
    const st = { trigger: "#c-hours", start: "top 92%", once: true };
    gsap.fromTo(ln, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 1.8, ease: "power2.out", scrollTrigger: st, onComplete: () => ln.style.removeProperty("stroke-dasharray") });
    gsap.from(cols.querySelectorAll(".co-col"), { y: 24, opacity: 0, duration: 0.8, ease: "expo.out", stagger: 0.04, scrollTrigger: st });
  }
}

async function datiMeteo() {
  const key = "pdp-meteo-v3";
  try {
    const c = JSON.parse(localStorage.getItem(key) || "null");
    if (c && Date.now() - c.t < 10 * 60e3) return c.d;
  } catch {}
  const url =
    "https://api.open-meteo.com/v1/forecast?latitude=42.556,42.512&longitude=12.9941,13.024&elevation=927,2036" +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation,snow_depth,visibility,is_day" +
    "&hourly=temperature_2m,weather_code,precipitation_probability,is_day&forecast_hours=13" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=Europe%2FRome&forecast_days=6";
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error("meteo " + r.status);
    const d = await r.json();
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch {}
    datiVecchi = false;
    return d;
  } catch (e) {
    // il servizio non risponde: usa l'istantanea salvata nella pagina, se ha meno di 12 ore
    const el = document.getElementById("meteo-snap");
    const snap = el ? JSON.parse(el.textContent || "null") : null;
    if (snap && Date.now() - snap.t < 12 * 3600e3) { datiVecchi = true; return snap.d; }
    throw e;
  }
}

let primaVolta = true;
async function meteo() {
  const [paese, cima] = await datiMeteo();
  const c = { ...paese.current }, d = paese.daily;
  // anteprima degli effetti: ?meteo=pioggia | temporale | neve | nebbia | coperto | notte | sereno | tramonto
  const prova = new URLSearchParams(location.search).get("meteo");
  if (prova) {
    const P: Record<string, any> = {
      sereno: { weather_code: 0, is_day: 1, cloud_cover: 10 }, coperto: { weather_code: 3, is_day: 1, cloud_cover: 95 },
      pioggia: { weather_code: 63, is_day: 1, cloud_cover: 100, precipitation: 2.5 }, temporale: { weather_code: 95, is_day: 1, cloud_cover: 100, precipitation: 6 },
      neve: { weather_code: 73, is_day: 1, cloud_cover: 100, precipitation: 1.5, snow_depth: 0.2 }, nebbia: { weather_code: 45, is_day: 1, cloud_cover: 90, visibility: 400 },
      notte: { weather_code: 0, is_day: 0, cloud_cover: 10 }, tramonto: { weather_code: 1, is_day: 1, cloud_cover: 30, time: d.sunset[0].slice(0, 11) + String(Math.max(0, toMin(d.sunset[0]) - 20) / 60 | 0).padStart(2, "0") + ":" + String((toMin(d.sunset[0]) - 20) % 60).padStart(2, "0") },
    };
    Object.assign(c, P[prova] || {});
    if (prova === "neve" && cima?.current) cima.current = { ...cima.current, snow_depth: 0.5 };
  }
  const t = Math.round(c.temperature_2m);
  const code = c.weather_code as number;
  const day = c.is_day === 1;
  const cond = WMO[code] ?? "";
  const wind = c.wind_speed_10m ?? 0;
  const cover = c.cloud_cover ?? 30;

  // lo stato del cielo, deciso dai dati
  const now = toMin(c.time), sr = toMin(d.sunrise[0]), ss = toMin(d.sunset[0]);
  let state = day ? "giorno" : "notte";
  if (code >= 95) state = "temporale";
  else if (isRain(code)) state = "pioggia";
  else if (isSnow(code)) state = "neve";
  else if (code === 45 || code === 48) state = "nebbia";
  else if (code === 3 && day) state = "coperto";
  if (state === "giorno" && Math.abs(now - sr) < 50) state = "alba";
  if (state === "giorno" && Math.abs(now - ss) < 50) state = "tramonto";
  const heroState = !day ? "notte" : ["giorno", "alba", "tramonto"].includes(state) ? (state === "giorno" ? "" : state) : "coperto";
  void heroState; // l'apertura resta nell'azzurro della casa; il cielo vero è nella scena sotto

  // neve vera: sul paese cambia la chiesa, in cima al Monte di Cambio cambiano le montagne. D'inverno senza neve, boschi spogli.
  const chiesaImg = $("#hero-chiesa") as HTMLImageElement | null;
  if (chiesaImg && (c.snow_depth ?? 0) > 0.01) { chiesaImg.srcset = ""; chiesaImg.src = "/home/cut-chiesa-neve.webp"; }
  const montiImg = $("#c-monti") as HTMLImageElement | null;
  const m = new Date().getMonth();
  let woods = m >= 10 || m <= 3 ? "spoglio" : "";
  if ((cima?.current?.snow_depth ?? 0) > 0.01) {
    woods = "neve";
    if (montiImg) { montiImg.srcset = "/home/monti-neve-s.webp 900w, /home/monti-neve.webp 1536w"; montiImg.src = "/home/monti-neve-s.webp"; }
  }

  // il cielo dell'apertura finisce esattamente nel colore in cima al meteo
  const cime: Record<string, string> = { giorno: "#2b8fdc", notte: "#08142a", alba: "#3c78c9", tramonto: "#3c78c9", coperto: "#4d6079", pioggia: "#34465c", temporale: "#1e2a3a", neve: "#7c8ea6", nebbia: "#8e9cae" };
  html.style.setProperty("--cielo-top", !day && state !== "notte" ? "#0d1a30" : cime[state] || "#2b8fdc");
  if (cielo) {
    cielo.dataset.state = state;
    cielo.dataset.night = day ? "0" : "1";
    cielo.dataset.sky = cover > 60 ? "nuvolo" : "";
    cielo.dataset.fog = code === 45 || code === 48 || (c.visibility ?? 99999) < 2500 ? "1" : "0";
    if (woods) cielo.dataset.woods = woods; else cielo.removeAttribute("data-woods");
    // il sole dove è davvero lungo l'arco tra alba e tramonto
    const p = gsap.utils.clamp(0, 1, (now - sr) / (ss - sr));
    cielo.style.setProperty("--sx", `${(12 + p * 76).toFixed(1)}%`);
    cielo.style.setProperty("--sy", `${(50 - Math.sin(p * Math.PI) * 32).toFixed(1)}vh`);
    const sun = $("#c-sun");
    if (sun) { sun.style.display = day && code <= 2 ? "" : "none"; ($(".rays", sun) as HTMLElement).style.display = code <= 1 ? "" : "none"; }
    const moon = $("#c-moon");
    if (moon) {
      moon.style.display = !day && cover < 85 && !isRain(code) && !isSnow(code) ? "block" : "none";
      $("#c-moon-lit")!.setAttribute("d", luna(new Date()));
    }
  }
  nuvole(isRain(code) || isSnow(code) || code === 3 ? Math.max(cover, 75) : cover, wind);
  const fx: Fx = { kind: isRain(code) ? "pioggia" : isSnow(code) ? "neve" : null, intensity: Math.max(0.5, (c.precipitation || 0.6) / 1.2), wind: wind * Math.sin(((c.wind_direction_10m ?? 270) * Math.PI) / 180) };
  precip($("#c-fx") as HTMLCanvasElement, fx);
  lampi(code >= 95);

  // bigliettino in apertura
  const card = $("#hero-meteo");
  if (card) {
    $("#hm-t")!.textContent = `${t}°`;
    $("#hm-c")!.textContent = cond;
    ($("#hm-ico") as HTMLImageElement).src = ico(icona(code, day));
    if (primaVolta) {
      card.hidden = false;
      if (!reduce) gsap.from(card, { scale: 0.7, opacity: 0, rotate: -14, duration: 1, ease: "back.out(1.7)", delay: 0.4 });
      card.addEventListener("click", () => (lenis ? lenis.scrollTo("#meteo", { duration: 1.4 }) : $("#meteo")!.scrollIntoView({ behavior: "smooth" })));
    }
  }

  $("#c-t")!.textContent = `${t}°`;
  $("#c-temp")!.hidden = false;
  ($("#c-ico") as HTMLImageElement).src = ico(icona(code, day));
  $("#c-cond")!.textContent = cond;
  $("#c-feel")!.textContent = `${Math.round(c.apparent_temperature)}°`;
  const dirs = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  $("#c-wind")!.textContent = `${Math.round(wind)} km/h ${dirs[Math.round(((c.wind_direction_10m ?? 0) % 360) / 45) % 8]}`;
  $("#c-hum")!.textContent = `${Math.round(c.relative_humidity_2m)}%`;
  $("#c-sr")!.textContent = hm(d.sunrise[0]);
  $("#c-ss")!.textContent = hm(d.sunset[0]);
  $("#c-facts")!.hidden = false;
  $("#c-upd")!.textContent = datiVecchi ? `Ultimi dati disponibili: ore ${hm(c.time)} · Open-Meteo` : `Aggiornato alle ${hm(c.time)} · dati Open-Meteo`;

  ore(paese.hourly);
  const fmt = new Intl.DateTimeFormat("it-IT", { weekday: "short" });
  const mins = d.temperature_2m_min as number[], maxs = d.temperature_2m_max as number[];
  const wlo = Math.min(...mins), whi = Math.max(...maxs), wsp = Math.max(1, whi - wlo);
  $("#c-days")!.innerHTML = d.time
    .map((dd: string, i: number) => {
      const name = i === 0 ? "Oggi" : i === 1 ? "Domani" : fmt.format(new Date(dd + "T12:00:00")).replace(".", "");
      const pr = d.precipitation_probability_max?.[i];
      const a = ((mins[i] - wlo) / wsp) * 100, b = ((whi - maxs[i]) / wsp) * 100;
      return `<div class="cday"><span class="d">${name}</span><img src="${ico(icona(d.weather_code[i]))}" alt="${WMO[d.weather_code[i]] ?? ""}" /><span class="mx">${Math.round(maxs[i])}°</span><span class="tmin">${Math.round(mins[i])}°</span><span class="bar"><i style="--a:${a.toFixed(1)}%;--b:${b.toFixed(1)}%"></i></span><span class="p">${pr != null ? `Pioggia ${pr}%` : WMO[d.weather_code[i]] ?? ""}</span></div>`;
    })
    .join("");
  if (!reduce && primaVolta) {
    const st = { trigger: "#c-days", start: "top 95%", once: true };
    gsap.from(".cday", { y: 34, opacity: 0, duration: 0.9, ease: "expo.out", stagger: 0.06, scrollTrigger: st });
    gsap.from(".cday .bar i", { scaleX: 0, transformOrigin: "left center", duration: 1.2, ease: "expo.out", stagger: 0.06, delay: 0.2, scrollTrigger: st });
  }
  primaVolta = false;
}
// la luna con la fase di stanotte c'è anche prima che arrivino i dati
$("#c-moon-lit")?.setAttribute("d", luna(new Date()));
meteo().catch(() => {
  // se il servizio non risponde: la scena resta (giorno o notte dall'ora), riprova tra poco
  $("#c-upd")!.textContent = "Dati meteo momentaneamente non disponibili, riprovo tra poco";
  nuvole(25, 8);
  setTimeout(() => meteo().catch(() => {}), 20000);
});
// si aggiorna da solo ogni dieci minuti
setInterval(() => meteo().catch(() => {}), 10 * 60e3);

// profondità della scena: le montagne restano indietro, le nuvole e il testo vanno più veloci; il cursore sposta i piani
if (cielo && !reduce) {
  const monti = $("#c-monti"), clouds = $("#c-clouds"), sun = $("#c-sun"), inner = $(".cielo-in", cielo), moonEl = $("#c-moon");
  const st = { trigger: cielo, start: "top bottom", end: "bottom top", scrub: true };
  gsap.fromTo(monti, { yPercent: 10 }, { yPercent: -4, ease: "none", scrollTrigger: st });
  gsap.fromTo(clouds, { y: 80 }, { y: -80, ease: "none", scrollTrigger: st });
  gsap.fromTo([sun, moonEl], { y: 120 }, { y: -40, ease: "none", scrollTrigger: st });
  gsap.fromTo(inner, { y: 60 }, { y: -40, ease: "none", scrollTrigger: st });
  if (finePointer) {
    const L = [[monti, 12], [clouds, -28], [sun, 8]] as const;
    const mv = L.filter(([e]) => e).map(([e, k]) => ({ k, x: gsap.quickTo(e!, "x", { duration: 1.1, ease: "power3" }) }));
    cielo.addEventListener("pointermove", (e) => mv.forEach((m) => m.x((e.clientX / innerWidth - 0.5) * m.k)));
  }
}

// ------------------------------------------------------------------ archivio: numeri e ultimi album dal sito
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
async function archivio() {
  const r = await fetch("/api/media?list=events");
  if (!r.ok) return;
  const { events } = (await r.json()) as { events: { folder: string; meta: { eventName?: string; date?: string } | null; files: unknown[] }[] };
  if (!events?.length) return;
  const foto = events.reduce((n, e) => n + (e.files?.length || 0), 0);
  setCount($("#n-foto"), foto);
  setCount($("#n-foto2"), foto);
  setCount($("#n-album"), events.length);

  const ultimi = events
    .filter((e) => e.meta?.date && /^\d{4}-\d{2}-\d{2}$/.test(e.meta.date))
    .sort((a, b) => (a.meta!.date! < b.meta!.date! ? 1 : -1))
    .slice(0, 4);
  const box = $("#arc-last");
  if (box && ultimi.length) {
    const df = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric" });
    box.insertAdjacentHTML(
      "beforeend",
      ultimi
        .map((e) => {
          const name = cap((e.meta?.eventName || e.folder).trim());
          const dt = df.format(new Date(e.meta!.date! + "T12:00:00"));
          return `<a href="/media/${encodeURIComponent(e.folder)}"><span>${name.replace(/</g, "&lt;")}</span><span>${dt}</span></a>`;
        })
        .join("")
    );
    box.hidden = false;
    ScrollTrigger.refresh();
  }
}
archivio().catch(() => {});

addEventListener("resize", () => fitAll());

// ------------------------------------------------------------------ foto pronte prima che ci arrivi
const foto = $$<HTMLImageElement>(".arch img, .pillv img, .ev-ph img, .tl-ph img, .arc-col img");
foto.forEach((img) => {
  if (img.complete && img.naturalWidth) return;
  img.classList.add("fade-img");
  const ok = () => img.classList.add("ok");
  img.addEventListener("load", ok, { once: true });
  img.addEventListener("error", ok, { once: true });
});
addEventListener(
  "load",
  () => {
    const lazy = $$<HTMLImageElement>('img[loading="lazy"]');
    let i = 0;
    const next = () => {
      // poche alla volta, per non rallentare lo scorrimento
      for (let k = 0; k < 4 && i < lazy.length; k++, i++) lazy[i].loading = "eager";
      if (i < lazy.length) ("requestIdleCallback" in window ? (window as any).requestIdleCallback(next, { timeout: 400 }) : setTimeout(next, 120));
    };
    next();
  },
  { once: true }
);

// ------------------------------------------------------------------ Natale: si accende col pulsante
const xBtns = $$<HTMLButtonElement>("[data-xmas]");
let festa: { spegni: () => Promise<void> } | null = null;
let festaBusy = false;
const premuto = (on: boolean) =>
  xBtns.forEach((b) => {
    b.setAttribute("aria-pressed", String(on));
    if (b.title) b.title = on ? "Spegni il Natale" : "Accendi il Natale";
  });
const ricorda = (v: string) => {
  try {
    localStorage.setItem("pdp-natale", v);
  } catch {}
};
async function accendiNatale() {
  if (festa || festaBusy) return;
  festaBusy = true;
  premuto(true);
  html.classList.add("xmas-anim", "xmas-on");
  // la chiesa si imbianca piano piano
  const nv = chiesaNeve as HTMLImageElement | null;
  if (nv && !nv.getAttribute("src")) {
    nv.srcset = nv.dataset.srcset || "";
    nv.src = nv.dataset.src || "";
  }
  try {
    const m = await import("./natale");
    festa = await m.accendi({ reduce });
    ricorda("1");
  } catch (e) {
    console.error(e);
    premuto(false);
    html.classList.remove("xmas-on");
  }
  festaBusy = false;
}
async function spegniNatale() {
  if (!festa || festaBusy) return;
  festaBusy = true;
  premuto(false);
  html.classList.remove("xmas-on");
  ricorda("0");
  await festa.spegni();
  festa = null;
  festaBusy = false;
}
xBtns.forEach((b) => b.addEventListener("click", () => (festa ? spegniNatale() : accendiNatale())));
if (html.classList.contains("natale") && xBtns.length) {
  let salvato: string | null = null;
  try {
    salvato = localStorage.getItem("pdp-natale");
  } catch {}
  if (new URLSearchParams(location.search).get("natale") === "acceso") salvato = "1";
  addEventListener(
    "load",
    () => {
      if (salvato === "1") setTimeout(accendiNatale, 250);
      else setTimeout(() => import("./natale").then((m) => m.precarica()).catch(() => {}), 2500);
    },
    { once: true }
  );
}

// ------------------------------------------------------------------ più profondità dappertutto
if (!reduce) {
  // le foto si muovono dentro le loro cornici, più lente della pagina
  $$<HTMLImageElement>(".arch > img, .pillv > img, .tl-ph > img").forEach((img) => {
    if (img.closest("#sen-ph")) return;
    const box = img.parentElement!;
    gsap.set(img, { scale: 1.16 });
    gsap.fromTo(img, { yPercent: -7 }, { yPercent: 7, ease: "none", scrollTrigger: { trigger: box, start: "top bottom", end: "bottom top", scrub: true } });
  });
  // i titoli si inclinano appena quando si scorre veloce, poi tornano dritti
  const titoli = $$("h2.display:not(.alto-t)");
  const inVista = new Set<Element>();
  const ioT = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? inVista.add(e.target) : inVista.delete(e.target))));
  titoli.forEach((t) => ioT.observe(t));
  const inclinaTutti = titoli.map((t) => ({ t, f: gsap.quickTo(t, "skewY", { duration: 0.5, ease: "power3" }) }));
  const inclina = [{ call: (v: number) => inclinaTutti.forEach((x) => inVista.has(x.t) && x.f(v)) }].map((x) => x.call);
  let ultimo = 0;
  ScrollTrigger.create({
    start: 0,
    end: "max",
    onUpdate(self) {
      const v = gsap.utils.clamp(-5, 5, self.getVelocity() / -380);
      if (Math.abs(v - ultimo) < 0.08) return;
      ultimo = v;
      inclina.forEach((f) => f(v));
    },
  });
  gsap.ticker.add(() => {
    if (Math.abs(ultimo) < 0.01) return;
    ultimo *= 0.9;
    inclina.forEach((f) => f(ultimo));
  });
  // il muro dell'archivio accelera quando scorri
  const colonne = $$(".arc-col").flatMap((c) => c.getAnimations?.() || []);
  if (colonne.length)
    ScrollTrigger.create({
      trigger: "#archivio",
      start: "top bottom",
      end: "bottom top",
      onUpdate(self) {
        const v = Math.abs(self.getVelocity());
        colonne.forEach((a) => (a.playbackRate = 1 + Math.min(6, v / 300)));
      },
      onLeave: () => colonne.forEach((a) => (a.playbackRate = 1)),
      onLeaveBack: () => colonne.forEach((a) => (a.playbackRate = 1)),
    });
  gsap.ticker.add(() => colonne.forEach((a) => a.playbackRate > 1.01 && (a.playbackRate += (1 - a.playbackRate) * 0.05)));
  // la scritta del piede sale lettera per lettera
  if (ftInner) {
    const fs = SplitText.create(ftInner, { type: "chars", charsClass: "fch" });
    gsap.from(fs.chars, { yPercent: 55, opacity: 0, ease: "power2.out", stagger: 0.05, scrollTrigger: { trigger: ftWord, start: "top bottom", end: "bottom bottom-=30", scrub: 0.6 } });
  }
  // le foto della storia e del borgo si avvicinano un poco
  $$(".intro-photos .arch, .intro-photos .pillv, .sen-ph .arch").forEach((el) => {
    gsap.fromTo(el, { rotate: -2.5 }, { rotate: 2.5, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
  });
}
