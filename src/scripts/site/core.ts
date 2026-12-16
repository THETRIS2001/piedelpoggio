// Comportamenti comuni a tutte le pagine (la home ha scripts/home.ts):
// scorrimento morbido, testata e menu, comparse, titoli che salgono, profondità,
// indice dei capitoli, binari orizzontali, numeri che contano, finestre.
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

declare global {
  interface Window {
    __pdpOk?: boolean;
    pdp?: { lenis: Lenis | null; lock: (on: boolean) => void; openModal: (id: string) => void; closeModal: (id?: string) => void; refresh: () => void };
  }
}

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];

const html = document.documentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
if (reduce) html.classList.add("reduce");
// animazioni legate allo scorrimento fatte dal browser (fluide su iPhone); il JavaScript fa da ripiego col mouse
const sda = typeof CSS !== "undefined" && CSS.supports("animation-timeline: view()");
if (sda) html.classList.add("sda");
const jsScroll = !sda && finePointer && !reduce;
window.__pdpOk = true;

// ------------------------------------------------------------------ scorrimento morbido (solo mouse e trackpad)
let lenis: Lenis | null = null;
if (!reduce && finePointer) {
  lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
let locks = 0;
function lock(on: boolean) {
  locks = Math.max(0, locks + (on ? 1 : -1));
  const l = locks > 0;
  l ? lenis?.stop() : lenis?.start();
  document.body.style.overflow = l ? "hidden" : "";
}

// ------------------------------------------------------------------ testata e menu
const hd = $("#hd");
const menu = $("#menu");
const openBtn = $("#menu-open");
const closeBtn = $("#menu-close");
if (hd) {
  let last = 0;
  const onScroll = () => {
    const y = scrollY;
    const nascosta = y > 160 && y > last && !menu?.classList.contains("open");
    if (nascosta !== hd.classList.contains("hide")) {
      hd.classList.toggle("hide", nascosta);
      // quanto spazio occupa la testata: gli indici appiccicati in alto si spostano sotto
      html.style.setProperty("--hdh", nascosta ? "0px" : "");
    }
    last = y;
  };
  addEventListener("scroll", onScroll, { passive: true });
}
function setMenu(open: boolean) {
  if (!menu || !openBtn || !closeBtn) return;
  if (menu.classList.contains("open") === open) return;
  menu.classList.toggle("open", open);
  openBtn.setAttribute("aria-expanded", String(open));
  lock(open);
  (open ? closeBtn : openBtn).focus({ preventScroll: true });
}
openBtn?.addEventListener("click", () => setMenu(true));
closeBtn?.addEventListener("click", () => setMenu(false));

// ------------------------------------------------------------------ finestre (modali)
let modaleAperta: HTMLElement | null = null;
let primaDelModale: HTMLElement | null = null;
function openModal(id: string) {
  const m = document.getElementById(id);
  if (!m || m.classList.contains("open")) return;
  primaDelModale = document.activeElement as HTMLElement;
  m.classList.add("open");
  m.setAttribute("aria-hidden", "false");
  modaleAperta = m;
  lock(true);
  ($<HTMLElement>(".modal-x", m) || m).focus({ preventScroll: true });
}
function closeModal(id?: string) {
  const m = id ? document.getElementById(id) : modaleAperta;
  if (!m || !m.classList.contains("open")) return;
  m.classList.remove("open");
  m.setAttribute("aria-hidden", "true");
  modaleAperta = null;
  lock(false);
  primaDelModale?.focus({ preventScroll: true });
}
document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const apri = t.closest<HTMLElement>("[data-modal-open]");
  if (apri) {
    e.preventDefault();
    openModal(apri.dataset.modalOpen!);
    return;
  }
  if (t.closest("[data-modal-close]")) {
    const m = t.closest<HTMLElement>(".modal");
    closeModal(m?.id);
  }
});
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (modaleAperta) closeModal();
  else if (menu?.classList.contains("open")) setMenu(false);
});

// ------------------------------------------------------------------ link interni: scorrono morbidi, sotto la testata
const offset = () => (innerWidth < 900 ? 70 : 90);
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null;
  if (!a) return;
  const id = a.getAttribute("href")!;
  if (id.length < 2) return;
  const el = document.getElementById(decodeURIComponent(id.slice(1)));
  if (!el) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(el, { offset: -offset(), duration: 1.3 });
  else scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset(), behavior: reduce ? "auto" : "smooth" });
  history.replaceState(null, "", id);
});

// ------------------------------------------------------------------ comparse: il JavaScript mette solo la classe .in
const io = new IntersectionObserver(
  (es) => {
    let k = 0;
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      if (!el.style.getPropertyValue("--dl")) el.style.setProperty("--dl", (k++ * 0.07).toFixed(2) + "s");
      el.classList.add("in");
      io.unobserve(el);
    }
  },
  { rootMargin: "0px 0px -4% 0px" }
);
function osserva(root: ParentNode = document) {
  $$("[data-up]", root).forEach((el) => (reduce ? el.classList.add("in") : io.observe(el)));
  $$("[data-stagger]", root).forEach((el) => {
    Array.from(el.children).forEach((c, i) => (c as HTMLElement).style.setProperty("--k", String(Math.min(i, 12))));
    reduce ? el.classList.add("in") : io.observe(el);
  });
}
function spezza(root: ParentNode = document) {
  $$("[data-split]", root).forEach((el) => {
    if (el.dataset.splitDone) return;
    // righe già divise nel markup (titoli delle testate): basta farle salire
    if (el.dataset.split === "pre") {
      el.dataset.splitDone = "1";
      return void (reduce ? el.classList.add("in") : io.observe(el));
    }
    el.dataset.splitDone = "1";
    SplitText.create(el, {
      type: "lines",
      mask: "lines",
      linesClass: "ln",
      autoSplit: true,
      onSplit: (self) => self.lines.forEach((l, i) => (l as HTMLElement).style.setProperty("--i", String(i))),
    });
    reduce ? el.classList.add("in") : io.observe(el);
  });
}
osserva();
// i titoli si spezzano in righe quando i font sono pronti, altrimenti le righe cambiano dopo
(document.fonts?.ready ?? Promise.resolve()).then(() => spezza());

// ------------------------------------------------------------------ titoli che riempiono la larghezza (come la scritta della home)
// la riga più lunga occupa tutto lo spazio; l'altezza massima è una % dello schermo (data-fit)
function adatta() {
  $$("[data-fit]").forEach((el) => {
    const inner = el.firstElementChild as HTMLElement | null;
    if (!inner) return;
    // lo spazio è la larghezza dell'elemento stesso (blocco): così funziona anche dentro una griglia
    const cs = getComputedStyle(el);
    const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    el.style.fontSize = "100px";
    const w = inner.getBoundingClientRect().width;
    const maxVh = parseFloat(el.dataset.fit || "30");
    let size = Math.min((100 * avail) / w, (innerHeight * maxVh) / 100);
    // titolo della testata sul computer: deve stare tutto nella prima schermata, sotto i testi in alto
    const ph = el.classList.contains("ph-t") && innerWidth > 900 && !("libero" in el.dataset) ? el.closest<HTMLElement>(".ph") : null;
    const top = ph?.querySelector<HTMLElement>(".ph-top");
    const bottom = el.closest<HTMLElement>(".ph-bottom");
    if (ph && top && bottom) {
      const bcs = getComputedStyle(bottom);
      const sopra = top.getBoundingClientRect().bottom - ph.getBoundingClientRect().top;
      // anche quel che sta sotto il titolo nello stesso blocco (es. il sismogramma) deve entrare
      const altri = Array.from(bottom.children).reduce((h, c) => (c === el ? h : h + (c as HTMLElement).getBoundingClientRect().height + parseFloat(getComputedStyle(c).marginTop) + parseFloat(getComputedStyle(c).marginBottom)), 0);
      const spazio = Math.min(innerHeight, 1060) - sopra - parseFloat(bcs.paddingTop) - parseFloat(bcs.paddingBottom) - altri - 8;
      const righe = Math.max(1, el.querySelectorAll(".ln").length);
      size = Math.min(size, Math.max(64, spazio / (righe * 0.86)));
      // e non deve finire sotto il ritaglio (o il riquadro) che sta a destra: resta un margine libero tra i due
      const destra = ph.querySelector<HTMLElement>(":scope > .ph-cut, :scope > .mazzo, :scope > .vd-hero");
      if (destra && destra.offsetWidth > 0) {
        const sinistra = el.getBoundingClientRect().left - ph.getBoundingClientRect().left;
        const libero = destra.offsetLeft - sinistra - Math.max(28, innerWidth * 0.025);
        if (libero > 0) size = Math.min(size, (100 * libero) / w);
      }
    }
    el.style.fontSize = size.toFixed(2) + "px";
  });
}
adatta();
document.fonts?.ready.then(adatta);
// il ritaglio ha larghezza vera solo quando l'immagine è arrivata: allora si rifà il conto
$$<HTMLImageElement>(".ph-cut").forEach((img) => !img.complete && img.addEventListener("load", adatta, { once: true }));
let rAdatta = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(rAdatta);
  rAdatta = requestAnimationFrame(adatta);
});

// ------------------------------------------------------------------ parola del piede: riempie la larghezza e sale lettera per lettera
const ftWord = $("#ft-word");
if (ftWord) {
  ftWord.innerHTML = `<span style="display:inline-block">${ftWord.textContent}</span>`;
  const inner = ftWord.firstElementChild as HTMLElement;
  const fit = () => {
    const w = ftWord.closest(".wrap") as HTMLElement;
    const cs = getComputedStyle(w);
    const avail = w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    ftWord.style.fontSize = "100px";
    const size = Math.min((100 * avail) / inner.getBoundingClientRect().width, innerHeight * 0.4);
    ftWord.style.fontSize = size.toFixed(2) + "px";
  };
  fit();
  document.fonts?.ready.then(fit);
  addEventListener("resize", fit);
  if (!reduce) {
    const fs = SplitText.create(inner, { type: "chars", charsClass: "fch" });
    fs.chars.forEach((c, i) => (c as HTMLElement).style.setProperty("--i", String(i)));
    io.observe(ftWord);
  }
}

// ------------------------------------------------------------------ profondità: ripiego col mouse dove il browser non lega le animazioni allo scorrimento
if (jsScroll) {
  const k = innerWidth < 900 ? 0.5 : 1;
  $$("[data-par]").forEach((el) => {
    const d = parseFloat(el.dataset.par || "0") * k;
    gsap.fromTo(el, { y: -d * 0.9 }, { y: d * 0.9, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
  });
  $$<HTMLImageElement>(":is(.frame, .arch, .pillv).mov > img, .par-bg > img").forEach((img) => {
    gsap.set(img, { scale: 1.2 });
    gsap.fromTo(img, { yPercent: -8 }, { yPercent: 8, ease: "none", scrollTrigger: { trigger: img.parentElement!, start: "top bottom", end: "bottom top", scrub: true } });
  });
  $$(".tl-fill").forEach((f) =>
    gsap.fromTo(f, { scaleY: 0 }, { scaleY: 1, ease: "none", scrollTrigger: { trigger: f.parentElement!, start: "top 60%", end: "bottom 60%", scrub: 0.4 } })
  );
} else if (!sda) {
  $$<HTMLElement>(".tl-fill").forEach((f) => (f.style.transform = "scaleY(1)"));
}
// ritagli: la profondità vale doppio sul computer, metà sul telefono
if (sda) {
  const k = innerWidth < 900 ? 0.5 : 1;
  $$("[data-par]").forEach((el) => el.style.setProperty("--par", (parseFloat(el.dataset.par || "0") * k).toFixed(1)));
}

// ------------------------------------------------------------------ linea del tempo: i pallini si accendono quando la linea ci arriva
const ioTl = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting || e.boundingClientRect.top < 0)), {
  rootMargin: "0px 0px -55% 0px",
});
$$(".tl-it").forEach((it) => ioTl.observe(it));

// ------------------------------------------------------------------ indici a striscia appiccicati in alto: quando sono attaccati
// si allungano (con l'ombra piena) fin sotto i pulsanti della testata, così il testo non si vede scorrere tra i due
const strisce = $$<HTMLElement>(".toc-bar, .toc");
if (strisce.length) {
  const segna = () =>
    strisce.forEach((t) => {
      const cs = getComputedStyle(t);
      const ok = cs.position === "sticky" && cs.flexDirection === "row";
      const r = t.getBoundingClientRect();
      t.classList.toggle("attaccata", ok && Math.abs(r.top - (parseFloat(cs.top) || 0)) < 1.5);
    });
  addEventListener("scroll", segna, { passive: true });
  addEventListener("resize", segna);
  segna();
}

// ------------------------------------------------------------------ indice dei capitoli: segna dove sei, sul telefono la voce attiva resta in vista
$$(".toc").forEach((toc) => {
  const links = $$<HTMLAnchorElement>('a[href^="#"]', toc);
  const secs = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean) as HTMLElement[];
  if (!secs.length) return;
  let cur = -1;
  const segna = () => {
    const y = innerHeight * 0.32;
    let i = 0;
    secs.forEach((s, j) => s.getBoundingClientRect().top <= y && (i = j));
    if (i === cur) return;
    cur = i;
    links.forEach((a, j) => a.classList.toggle("on", j === i));
    const a = links[i];
    if (toc.scrollWidth > toc.clientWidth) toc.scrollTo({ left: a.offsetLeft - 20, behavior: reduce ? "auto" : "smooth" });
  };
  addEventListener("scroll", segna, { passive: true });
  segna();
});

// ------------------------------------------------------------------ binari orizzontali: frecce e barra di avanzamento
$$("[data-rail]").forEach((box) => {
  const rail = $(".rail", box);
  if (!rail) return;
  const bar = $(".rail-bar i", box);
  const passo = () => (rail.firstElementChild as HTMLElement | null)?.getBoundingClientRect().width ?? 300;
  $$<HTMLButtonElement>("[data-dir]", box).forEach((b) =>
    b.addEventListener("click", () => rail.scrollBy({ left: Number(b.dataset.dir) * (passo() + 20), behavior: "smooth" }))
  );
  const upd = () => {
    const m = rail.scrollWidth - rail.clientWidth;
    if (bar) bar.style.transform = `scaleX(${m > 0 ? Math.max(0.04, rail.scrollLeft / m) : 1})`;
  };
  rail.addEventListener("scroll", upd, { passive: true });
  addEventListener("resize", upd);
  upd();
});

// ------------------------------------------------------------------ numeri che contano quando arrivano
$$("[data-count]").forEach((el) => {
  const to = parseFloat(el.dataset.count || "0");
  const from = parseFloat(el.dataset.from || "0");
  const dec = (el.dataset.count || "").split(".")[1]?.length ?? 0;
  const fmt = (v: number) => v.toLocaleString("it-IT", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  if (reduce) return void (el.textContent = fmt(to));
  el.textContent = fmt(from);
  ScrollTrigger.create({
    trigger: el,
    start: "top 90%",
    once: true,
    onEnter: () => {
      const o = { v: from };
      gsap.to(o, { v: to, duration: 1.6, ease: "power3.out", onUpdate: () => (el.textContent = fmt(o.v)) });
    },
  });
});

// ------------------------------------------------------------------ col mouse: i titoli si inclinano un poco quando si scorre veloce
if (!reduce && finePointer) {
  const titoli = $$("h2.display");
  const inVista = new Set<Element>();
  const ioT = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? inVista.add(e.target) : inVista.delete(e.target))));
  titoli.forEach((t) => ioT.observe(t));
  const inclina = titoli.map((t) => ({ t, f: gsap.quickTo(t, "skewY", { duration: 0.5, ease: "power3" }) }));
  let ultimo = 0;
  ScrollTrigger.create({
    start: 0,
    end: "max",
    onUpdate(self) {
      const v = gsap.utils.clamp(-4, 4, self.getVelocity() / -420);
      if (Math.abs(v - ultimo) < 0.08) return;
      ultimo = v;
      inclina.forEach((x) => inVista.has(x.t) && x.f(v));
    },
  });
  gsap.ticker.add(() => {
    if (Math.abs(ultimo) < 0.01) return;
    ultimo *= 0.9;
    inclina.forEach((x) => inVista.has(x.t) && x.f(ultimo));
  });
}

// le pagine possono riusare questi servizi dai loro script
window.pdp = {
  lenis,
  lock,
  openModal,
  closeModal,
  refresh: () => {
    osserva();
    spezza();
    ScrollTrigger.refresh();
    lenis?.resize();
  },
};
addEventListener("load", () => ScrollTrigger.refresh());
