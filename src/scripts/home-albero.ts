// L'albero genealogico nella pagina iniziale: i numeri di adesso, l'animazione di «Come siamo parenti?», il ventaglio
// degli antenati che si apre, le famiglie. Nelle animazioni nessun nome: le persone sono archi, le famiglie colori.

import { gsap } from "gsap";

type Fam = { n: string; c: number; k: string };
type Ven = { G: number; s: number[][]; r: number[][]; t: number[]; c: number[]; trovati: number; posti: number; ripetuti: number };
type Dati = { v?: number; persone: number; matrimoni: number; generazioni: number; anno: number | null; famiglie: Fam[]; ventaglio: Ven | null };

const NS = "http://www.w3.org/2000/svg";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Con «animazioni ridotte» (impostazione del computer) restano solo i movimenti leggeri: la linea che si disegna,
// le persone che si accendono, le dissolvenze. Niente rotazioni, salti o ingrandimenti.
const crea = <K extends keyof SVGElementTagNameMap>(tag: K, attr: Record<string, string | number> = {}, padre?: Element) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attr)) el.setAttribute(k, String(v));
  padre?.appendChild(el);
  return el;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const r1 = (n: number) => Math.round(n * 10) / 10;

function avvia(sez: HTMLElement) {
  let dati: Dati | null = null;
  try {
    dati = JSON.parse(document.getElementById("alb-snap")?.textContent || "null");
  } catch {}

  // ---------------------------------------------------------------- i numeri
  const numero = (id: string, n: number | null | undefined) => {
    const el = document.getElementById(id);
    if (!el || n == null) return;
    el.dataset.count = String(n);
    if (reduce || el.dataset.done) el.textContent = String(n);
  };
  const coppie = (n: number) => {
    const c = (n * (n - 1)) / 2;
    return c >= 1e6 ? `${(Math.floor(c / 1e5) / 10).toLocaleString("it-IT")} milioni` : Math.floor(c).toLocaleString("it-IT");
  };

  // ---------------------------------------------------------------- le famiglie
  const lista = document.getElementById("alb-fam");
  const altre = document.getElementById("alb-altre");
  const altreL = document.getElementById("alb-altre-l");
  const tutte = document.getElementById("alb-tutte");
  const link = (k: string) => `/info/albero#/famiglia/${encodeURIComponent(k)}`;
  let famFirma = JSON.stringify(dati?.famiglie || []);
  const famiglie = (f: Fam[]) => {
    const firma = JSON.stringify(f);
    if (firma === famFirma || !lista) return;
    famFirma = firma;
    const top = f.slice(0, 8), max = top[0]?.c || 1, resto = f.slice(8);
    lista.innerHTML = top
      .map((x, i) => `<li><a href="${link(x.k)}" style="--w:${(x.c / max).toFixed(3)};--i:${i}"><b>${esc(x.n)}</b><span>${x.c} ${x.c === 1 ? "persona" : "persone"}</span><i></i></a></li>`)
      .join("");
    if (altreL) altreL.innerHTML = resto.map((x) => `<a href="${link(x.k)}">${esc(x.n)}</a> `).join("");
    const na = document.getElementById("alb-n-altre");
    if (na) na.textContent = String(resto.length);
    if (altre) altre.hidden = !resto.length;
    numero("alb-n-fam", f.length);
  };
  tutte?.addEventListener("click", () => {
    const aperto = !altre?.classList.contains("aperto");
    altre?.classList.toggle("aperto", aperto);
    tutte.setAttribute("aria-expanded", String(aperto));
    tutte.textContent = aperto ? "Mostra meno" : "Mostra tutti i cognomi";
  });
  if (lista) {
    if (reduce) lista.classList.add("in");
    else {
      const io = new IntersectionObserver(([e]) => e.isIntersecting && (lista.classList.add("in"), io.disconnect()), { rootMargin: "0px 0px -12% 0px" });
      io.observe(lista);
    }
  }

  // ---------------------------------------------------------------- le foto d'epoca: si sviluppano entrando, una dopo l'altra
  const ioFoto = new IntersectionObserver((es) => {
    let k = 0;
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      el.style.setProperty("--dl", (k++ * 0.25).toFixed(2) + "s");
      el.classList.add("in");
      ioFoto.unobserve(el);
    }
  }, { rootMargin: "0px 0px -10% 0px" });
  sez.querySelectorAll<HTMLElement>(".alb-foto").forEach((el) => ioFoto.observe(el));

  // ---------------------------------------------------------------- le animazioni
  const parEl = document.getElementById("alb-par");
  const venEl = document.getElementById("alb-ven");
  const par = parEl ? scenaParentela(parEl) : null;
  const ven = venEl ? scenaVentaglio(venEl, document.getElementById("alb-ven-nota")) : null;
  if (dati?.ventaglio) ven?.dati(dati.ventaglio);

  // ---------------------------------------------------------------- i dati di adesso, chiesti quando la sezione si avvicina
  const applica = (d: Dati) => {
    numero("alb-n-persone", d.persone);
    numero("alb-n-matrimoni", d.matrimoni);
    numero("alb-n-gen", d.generazioni);
    numero("alb-n-anno", d.anno);
    const cp = document.getElementById("alb-coppie");
    if (cp) cp.textContent = coppie(d.persone);
    famiglie(d.famiglie || []);
    if (d.ventaglio) ven?.dati(d.ventaglio);
    // se un numero stava già contando verso il valore vecchio, alla fine prende quello nuovo
    setTimeout(() => ["alb-n-persone", "alb-n-matrimoni", "alb-n-gen", "alb-n-anno", "alb-n-fam"].forEach((id) => {
      const el = document.getElementById(id);
      if (el?.dataset.done && el.dataset.count) el.textContent = el.dataset.count;
    }), 2600);
  };
  const ioDati = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    ioDati.disconnect();
    fetch("/api/albero/riepilogo")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Dati | null) => d && d.persone > 0 && Array.isArray(d.famiglie) && applica(d))
      .catch(() => {});
  }, { rootMargin: "900px 0px" });
  ioDati.observe(sez);
  void par;
}

// ==================================================================================================================
// «Come siamo parenti?»: un paese di archi in file, una per generazione. Due persone si accendono, la strada sale fino
// all'antenato in comune e scende all'altra; sotto compare il nome della parentela. Poi un'altra coppia.
// ==================================================================================================================
type P = { id: number; g: number; sangue: boolean; coniuge?: P; genitore?: P; figli: P[]; x: number; y: number; w: number; el?: SVGPathElement };
type Tipo = { k: string; su: number; giu: number; t: string; s: string };
const TIPI: Tipo[] = [
  { k: "fratelli", su: 1, giu: 1, t: "Fratelli", s: "Di sangue · stessi genitori · 2° grado" },
  { k: "cugini", su: 2, giu: 2, t: "Cugini", s: "Di sangue · nonni in comune · 4° grado" },
  { k: "cugini2", su: 3, giu: 3, t: "Cugini di secondo grado", s: "Di sangue · bisnonni in comune · 6° grado" },
  { k: "zio", su: 1, giu: 2, t: "Zio e nipote", s: "Di sangue · 3° grado" },
  { k: "cognati", su: 1, giu: 1, t: "Cognati", s: "Per matrimonio, non di sangue" },
  { k: "nonno", su: 2, giu: 0, t: "Nonno e nipote", s: "In linea diretta · 2° grado" },
  { k: "prozio", su: 1, giu: 3, t: "Prozio e pronipote", s: "Di sangue · 4° grado" },
];

function casuale(seme: number) {
  return () => ((seme = (seme * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function scenaParentela(box: HTMLElement) {
  const titolo = document.getElementById("alb-esito-t")!;
  const sotto = document.getElementById("alb-esito-s")!;
  const passi = Array.from(document.querySelectorAll<HTMLElement>("#alb-passi li"));
  const passo = (i: number) => passi.forEach((li, j) => li.classList.toggle("on", j === i));

  let svg: SVGSVGElement | null = null;
  let persone: P[] = [];
  let radice: P | null = null;
  let W = 0, H = 0, nw = 12, nh = 15, righe = 5, rowH = 60;
  let tl: gsap.core.Timeline | null = null;
  let quale = 2; // si parte dai cugini di secondo grado: è la parentela più bella da vedere
  let visto = false, inVista = false, costruito = false;
  const rnd = casuale(20261216);

  const larghezza = (p: P): number => {
    const unita = p.coniuge && p.sangue ? 2 : 1;
    const somma = p.figli.reduce((a, f) => a + larghezza(f), 0);
    p.w = Math.max(unita, somma);
    return p.w;
  };
  const altezza = (p: P): number => (p.figli.length ? 1 + Math.max(...p.figli.map(altezza)) : 0);

  function genera(slotMax: number) {
    let meglio: { radice: P; tutte: P[] } | null = null, mw = 0;
    for (let prova = 0; prova < 160; prova++) {
      const tutte: P[] = [];
      let n = 0;
      const nuova = (g: number, genitore?: P): P => {
        const p: P = { id: n++, g, sangue: true, genitore, figli: [], x: 0, y: 0, w: 1 };
        tutte.push(p);
        if (g < righe - 1 && (g === 0 || rnd() < 0.78)) {
          const c: P = { id: n++, g, sangue: false, figli: [], x: 0, y: 0, w: 1, coniuge: p };
          tutte.push(c);
          p.coniuge = c;
          const k = g === 0 ? (slotMax >= 16 ? 3 : 2) : g === 1 ? 1 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 2);
          for (let i = 0; i < k; i++) p.figli.push(nuova(g + 1, p));
        }
        return p;
      };
      const r = nuova(0);
      const w = larghezza(r);
      const rami = r.figli.filter((f) => altezza(f) >= righe - 2).length;
      if (w <= slotMax && rami >= 2 && w > mw) {
        meglio = { radice: r, tutte };
        mw = w;
        if (w >= slotMax - 1) break;
      }
    }
    return meglio;
  }

  function disponi(p: P, x0: number) {
    // i figli uno accanto all'altro, la coppia sopra di loro; x in posti (una persona = un posto)
    const somma = p.figli.reduce((a, f) => a + f.w, 0);
    let x = x0 + (p.w - somma) / 2;
    for (const f of p.figli) {
      disponi(f, x);
      x += f.w;
    }
    if (p.coniuge && p.sangue) {
      let j = p.figli.length ? (p.figli[0].x + p.figli[p.figli.length - 1].x) / 2 : x0 + 1;
      j = Math.min(Math.max(j, x0 + 1), x0 + p.w - 1);
      p.x = j - 0.5;
      p.coniuge.x = j + 0.5;
    } else p.x = x0 + p.w / 2;
  }

  const giuntura = (p: P) => (p.coniuge ? (p.x + p.coniuge.x) / 2 : p.x);
  const bus = (p: P) => p.y + rowH * 0.5;

  function costruisci() {
    W = box.clientWidth;
    H = box.clientHeight;
    if (!W || !H) return false;
    righe = W < 560 ? 4 : 5;
    const slotPx = W < 560 ? 29 : 33;
    const slotMax = Math.max(8, Math.floor((W - 16) / slotPx));
    let ris = genera(slotMax);
    if (!ris && righe > 4) (righe--, (ris = genera(slotMax)));
    if (!ris) return false;
    radice = ris.radice;
    persone = ris.tutte;
    const posti = radice.w;
    const slotW = (W - 16) / posti;
    nw = Math.max(9, Math.min(17, slotW * 0.5));
    nh = nw * 1.3;
    const pad = nh * 0.5 + 12;
    rowH = (H - 2 * pad) / (righe - 1);
    disponi(radice, 0);
    const ox = (W - posti * slotW) / 2;
    for (const p of persone) {
      p.x = ox + p.x * slotW;
      p.y = pad + p.g * rowH;
    }

    svg?.remove();
    svg = crea("svg", { class: "alb-svg", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, box) as SVGSVGElement;
    // le linee della famiglia, spente
    let d = "";
    for (const p of persone) {
      if (!p.sangue || !p.coniuge) continue;
      const c = p.coniuge;
      d += `M${r1(p.x + nw / 2)},${r1(p.y)}H${r1(c.x - nw / 2)}`;
      if (!p.figli.length) continue;
      const j = giuntura(p), b = bus(p);
      const xs = p.figli.map((f) => f.x).concat(j);
      d += `M${r1(j)},${r1(p.y)}V${r1(b)}M${r1(Math.min(...xs))},${r1(b)}H${r1(Math.max(...xs))}`;
      for (const f of p.figli) d += `M${r1(f.x)},${r1(b)}V${r1(f.y - nh / 2)}`;
    }
    const linee = crea("path", { class: "lk", d }, svg);
    crea("path", { class: "strada", d: "M0,0", opacity: 0 }, svg);
    for (const p of persone.slice().sort((a, b) => a.g - b.g || a.x - b.x)) {
      const r = nw / 2, t = p.y - nh / 2, b = p.y + nh / 2;
      p.el = crea("path", { class: "nd", d: `M${r1(p.x - r)},${r1(b)}V${r1(t + r)}A${r1(r)},${r1(r)} 0 0 1 ${r1(p.x + r)},${r1(t + r)}V${r1(b)}Z` }, svg) as SVGPathElement;
    }
    crea("circle", { class: "scintilla", r: 3.6, cx: -20, cy: -20, opacity: 0 }, svg);
    crea("path", { class: "anello", d: "M0,0", opacity: 0 }, svg);
    crea("path", { class: "anello", d: "M0,0", opacity: 0 }, svg);
    costruito = true;
    return linee;
  }

  // le persone di sangue che scendono da p, esattamente n generazioni sotto (n = 0: p stessa)
  const discendenti = (p: P, n: number): P[] => (n === 0 ? [p] : p.figli.flatMap((f) => discendenti(f, n - 1)));
  const pesca = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

  function scegli(t: Tipo): { a: P; b: P; capo: P } | null {
    const sangue = persone.filter((p) => p.sangue);
    if (t.k === "cognati") {
      const c = sangue.filter((p) => p.genitore && p.genitore.figli.some((f) => f !== p && f.coniuge));
      if (!c.length) return null;
      const a = pesca(c);
      const s = pesca(a.genitore!.figli.filter((f) => f !== a && f.coniuge));
      return { a, b: s.coniuge!, capo: a.genitore! };
    }
    if (t.giu === 0) {
      const c = sangue.filter((p) => p.g >= t.su);
      if (!c.length) return null;
      const a = pesca(c);
      let b = a;
      for (let i = 0; i < t.su; i++) b = b.genitore!;
      return { a, b, capo: b };
    }
    const coppie: { a: P; b: P; capo: P }[] = [];
    for (const capo of sangue) {
      if (capo.figli.length < 2) continue;
      for (const f1 of capo.figli) for (const f2 of capo.figli) {
        if (f1 === f2) continue;
        const A = discendenti(f1, t.su - 1), B = discendenti(f2, t.giu - 1);
        for (const a of A) for (const b of B) coppie.push({ a, b, capo });
      }
    }
    if (!coppie.length) return null;
    // meglio se la strada va da sinistra a destra e non è troppo corta da vedere
    const belle = coppie.filter((c) => c.a.x < c.b.x && Math.abs(c.a.x - c.b.x) > W * 0.22);
    return pesca(belle.length ? belle : coppie);
  }

  type Punto = { x: number; y: number; accendi?: P[]; cls?: string };
  // da una persona di sangue fino alla giuntura dei genitori, n generazioni sopra
  function sali(da: P, n: number): Punto[] {
    const pt: Punto[] = [{ x: da.x, y: da.y }];
    let cur = da;
    for (let i = 0; i < n; i++) {
      const g = cur.genitore!;
      const j = giuntura(g), b = bus(g);
      pt.push({ x: cur.x, y: b }, { x: j, y: b }, { x: j, y: g.y });
      if (i < n - 1) pt.push({ x: g.x, y: g.y, accendi: [g], cls: "acceso" });
      cur = g;
    }
    return pt;
  }

  function strada(t: Tipo, c: { a: P; b: P; capo: P }): Punto[] {
    const capoCoppia = [c.capo, c.capo.coniuge!].filter(Boolean);
    if (t.k === "cognati") {
      const s = c.b.coniuge!; // la sorella o il fratello, sposato con b
      const su = sali(c.a, 1);
      su[su.length - 1].accendi = capoCoppia;
      su[su.length - 1].cls = "acceso";
      const giu = sali(s, 1).reverse().slice(1);
      giu[giu.length - 1] = { ...giu[giu.length - 1], accendi: [s], cls: "acceso" };
      return [...su, ...giu, { x: c.b.x, y: c.b.y }];
    }
    if (t.giu === 0) {
      const su = sali(c.a, t.su);
      return [...su, { x: c.b.x, y: c.b.y }];
    }
    const su = sali(c.a, t.su);
    su[su.length - 1].accendi = capoCoppia;
    su[su.length - 1].cls = "capo";
    const giu = sali(c.b, t.giu).reverse().slice(1);
    return [...su, ...giu];
  }

  const spegni = () => persone.forEach((p) => p.el?.classList.remove("acceso", "capo", "punta"));

  function esempio(primo = false) {
    if (!svg) return;
    tl?.kill();
    spegni();
    let t: Tipo | null = null, c: ReturnType<typeof scegli> = null;
    for (let i = 0; i < TIPI.length && !c; i++) {
      t = TIPI[(quale + i) % TIPI.length];
      c = scegli(t);
      if (c) quale = (quale + i) % TIPI.length;
    }
    if (!t || !c) return;
    quale = (quale + 1) % TIPI.length;
    const pts = strada(t, c);
    const via = svg.querySelector<SVGPathElement>(".strada")!;
    const sc = svg.querySelector<SVGCircleElement>(".scintilla")!;
    const anelli = Array.from(svg.querySelectorAll<SVGPathElement>(".anello"));
    via.setAttribute("d", "M" + pts.map((p) => `${r1(p.x)},${r1(p.y)}`).join("L"));
    const L = via.getTotalLength();
    // dove si accende ogni persona: alla lunghezza della strada in cui ci passa
    const eventi: { l: number; p: P[]; cls: string }[] = [];
    let l = 0;
    pts.forEach((p, i) => {
      if (i) l += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      if (p.accendi) eventi.push({ l, p: p.accendi, cls: p.cls || "acceso" });
    });
    const arco = (p: P, k: number) => {
      const r = (nw / 2) * k, h = nh * k, t0 = p.y - h / 2, b = p.y + h / 2;
      return `M${r1(p.x - r)},${r1(b)}V${r1(t0 + r)}A${r1(r)},${r1(r)} 0 0 1 ${r1(p.x + r)},${r1(t0 + r)}V${r1(b)}Z`;
    };
    anelli[0].setAttribute("d", arco(c.a, 1));
    anelli[1].setAttribute("d", arco(c.b, 1));

    const durata = gsap.utils.clamp(1.4, 3.1, (L / Math.max(W, 1)) * 1.7);
    const fine = 0.8 + durata;
    titolo.textContent = t.t;
    sotto.textContent = t.s;

    let k = 0;
    const o = { d: 0 };
    tl = gsap.timeline({ onComplete: () => esempio() });
    tl.set(via, { attr: { opacity: 1 }, strokeDasharray: `${L} ${L}`, strokeDashoffset: L })
      .set([titolo, sotto], { opacity: 0, yPercent: reduce ? 0 : 30 })
      .call(() => passo(0))
      .call(() => (c!.a.el?.classList.add("punta"), c!.b.el?.classList.add("punta")), [], 0.05);
    anelli.forEach((a, i) => {
      const p = i ? c!.b : c!.a;
      tl!.fromTo(a, { attr: { opacity: 0.9 }, scale: 1 }, { attr: { opacity: 0 }, scale: reduce ? 1 : 2.1, svgOrigin: `${p.x} ${p.y}`, duration: 1.1, ease: "power2.out", repeat: 1 }, 0.05);
    });
    tl.call(() => passo(1), [], 0.75)
      .set(sc, { attr: { opacity: 1 } }, 0.8)
      .to(o, {
        d: L,
        duration: durata,
        ease: "power1.inOut",
        onUpdate: () => {
          via.style.strokeDashoffset = String(L - o.d);
          const q = via.getPointAtLength(o.d);
          sc.setAttribute("cx", r1(q.x).toString());
          sc.setAttribute("cy", r1(q.y).toString());
          while (k < eventi.length && eventi[k].l <= o.d + 0.5) {
            const e = eventi[k++];
            e.p.forEach((p) => p.el?.classList.add(e.cls));
          }
        },
      }, 0.8)
      .to(sc, { attr: { opacity: 0 }, duration: 0.4 }, fine)
      .call(() => passo(2), [], fine - 0.15)
      .to(titolo, { opacity: 1, yPercent: 0, duration: 0.7, ease: "power3.out" }, fine - 0.15)
      .to(sotto, { opacity: 1, yPercent: 0, duration: 0.7, ease: "power3.out" }, fine)
      .to(via, { attr: { opacity: 0 }, duration: 0.6, ease: "power1.in" }, fine + 3)
      .call(spegni, [], fine + 3.2)
      .to([titolo, sotto], { opacity: 0, duration: 0.45 }, fine + 3.05)
      .set({}, {}, fine + 3.7);
    if (!inVista) tl.pause();
    void primo;
  }

  function entra(linee: SVGPathElement) {
    const nodi = persone.slice().sort((a, b) => a.g - b.g || a.x - b.x).map((p) => p.el!);
    gsap.set(nodi, { opacity: 0 });
    gsap.fromTo(linee, { opacity: 0 }, { opacity: 1, duration: 1.8, ease: "power1.inOut" });
    gsap.to(nodi, { opacity: 1, duration: 0.5, stagger: { each: 1.3 / nodi.length }, ease: "power1.out", onComplete: () => esempio(true) });
  }

  let ultimoW = 0;
  const parti = () => {
    const linee = costruisci();
    if (!linee) return;
    ultimoW = W;
    if (!visto) {
      visto = true;
      entra(linee);
    } else esempio();
  };
  new IntersectionObserver(([e]) => {
    inVista = e.isIntersecting;
    if (inVista && !costruito) parti();
    else if (tl) inVista ? tl.resume() : tl.pause();
  }, { threshold: 0.2 }).observe(box);
  new ResizeObserver(() => {
    if (!costruito || Math.abs(box.clientWidth - ultimoW) < 40) return;
    tl?.kill();
    parti();
  }).observe(box);
  box.addEventListener("click", () => costruito && esempio());
  return {};
}

// ==================================================================================================================
// Antenati a ventaglio: il ventaglio vero del ramo più completo dell'albero. Si apre come un ventaglio di carta,
// poi gli spicchi si colorano generazione dopo generazione; poi si accendono a turno le famiglie che tornano di più
// e gli antenati che compaiono più volte.
// ==================================================================================================================
// i colori li dà la sezione (variabili --alb-f1…f6 in home.css): le sei famiglie più presenti, poi un colore per le altre
const colore = (f: number) => (!f ? "var(--alb-vuoto)" : f <= 6 ? `var(--alb-f${f})` : "var(--alb-altro)");
const bordo = (f: number) => (f ? "var(--alb-bg)" : "var(--alb-vuoto-b)");

function scenaVentaglio(box: HTMLElement, nota: HTMLElement | null) {
  let v: Ven | null = null, firma = "";
  let svg: SVGSVGElement | null = null;
  let spicchi: { el: SVGPathElement; g: number; k: number; f: number; rip: boolean; a0: number }[] = [];
  // ogni generazione sta in un gruppo con il suo taglio: il taglio gira da sinistra a destra e scopre gli spicchi,
  // che restano fermi al loro posto (niente pezzi che volano fuori dal semicerchio)
  let anelli: { gr: SVGGElement; taglio: SVGPathElement }[] = [];
  const uid = Math.random().toString(36).slice(2, 7);
  const RT = 104;
  const fetta = (t: number) =>
    t <= 0.001
      ? "M0,0Z"
      : `M0,0L${-RT},0A${RT},${RT} 0 0 1 ${(RT * Math.cos(-Math.PI + t)).toFixed(2)},${(RT * Math.sin(-Math.PI + t)).toFixed(2)}Z`;
  let aperto = false, inVista = false;
  let tl: gsap.core.Timeline | null = null;

  function scrivi(testo: string, subito = false) {
    if (!nota) return;
    const s = nota.querySelector("span") || nota.appendChild(document.createElement("span"));
    if (subito) return void (s.textContent = testo);
    const y = reduce ? 0 : 10;
    gsap.to(s, { opacity: 0, y: -y * 0.8, duration: 0.3, ease: "power1.in", onComplete: () => {
      s.textContent = testo;
      gsap.fromTo(s, { opacity: 0, y }, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out" });
    } });
  }
  const volte = (n: number, uno: string, piu: string) => (n === 1 ? uno : piu);

  function disegna() {
    if (!v) return;
    svg?.remove();
    svg = crea("svg", { viewBox: "-102 -102 204 106", preserveAspectRatio: "xMidYMax meet", "aria-hidden": "true" }, box) as SVGSVGElement;
    const R = 100, r0 = 13, w = (R - r0) / v.G;
    spicchi = [];
    anelli = [];
    const defs = crea("defs", {}, svg);
    for (let g = 1; g <= v.G; g++) {
      const n = 2 ** g, ra = r0 + (g - 1) * w, rb = ra + w, rip = new Set(v.r[g - 1] || []);
      const cp = crea("clipPath", { id: `alb-ven-${uid}-${g}` }, defs);
      const taglio = crea("path", { d: fetta(aperto ? Math.PI : 0) }, cp) as SVGPathElement;
      const gr = crea("g", aperto ? {} : { "clip-path": `url(#alb-ven-${uid}-${g})` }, svg) as SVGGElement;
      anelli.push({ gr, taglio });
      for (let k = 0; k < n; k++) {
        const a0 = -Math.PI + (k * Math.PI) / n, a1 = a0 + Math.PI / n;
        const P = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
        const d = `M${P(rb, a0)}A${r1(rb)},${r1(rb)} 0 0 1 ${P(rb, a1)}L${P(ra, a1)}A${r1(ra)},${r1(ra)} 0 0 0 ${P(ra, a0)}Z`;
        const f = v.s[g - 1]?.[k] || 0;
        const el = crea("path", { d }, gr) as SVGPathElement;
        el.style.fill = colore(f);
        el.style.fillOpacity = f ? "0" : "1";
        el.style.stroke = bordo(f);
        el.style.strokeWidth = f ? ".55" : ".35";
        spicchi.push({ el, g, k, f, rip: rip.has(k), a0 });
      }
    }
    // al centro la persona: un mezzo tondo chiaro con l'arco del sito
    const tondo = crea("path", { d: `M${-r0 + 1.5},0A${r0 - 1.5},${r0 - 1.5} 0 0 1 ${r0 - 1.5},0Z` }, svg);
    tondo.style.fill = "var(--alb-fg)";
    const arco = crea("path", { d: "M-2.6,-1.2V-6.2A2.6,2.6 0 0 1 2.6,-6.2V-1.2Z" }, svg);
    arco.style.fill = "var(--alb-bg)";
  }

  type Fase = { testo: string; scelti: ((s: (typeof spicchi)[number]) => boolean) | null; rip?: boolean };
  function fasi(): Fase[] {
    if (!v) return [];
    const f: Fase[] = [{ testo: `${v.trovati} antenati ritrovati in ${v.G} generazioni`, scelti: null }];
    if (v.c[0] > 2) f.push({ testo: `${v.c[0]} vengono dalla stessa famiglia`, scelti: (s) => s.f === 1 });
    if (v.c[1] > 2) f.push({ testo: `Altri ${v.c[1]} da un'altra famiglia`, scelti: (s) => s.f === 2 });
    if (v.ripetuti > 0)
      f.push({
        testo: `${v.ripetuti} ${volte(v.ripetuti, "antenato compare", "antenati compaiono")} più volte: i discendenti si sono sposati tra parenti`,
        scelti: (s) => s.rip,
        rip: true,
      });
    return f;
  }

  function giro() {
    tl?.kill();
    const ff = fasi();
    if (!ff.length) return;
    const els = spicchi.map((s) => s.el);
    tl = gsap.timeline({ repeat: -1 });
    ff.forEach((fase, i) => {
      const t0 = i * 4.2;
      tl!.call(() => scrivi(fase.testo), [], t0);
      tl!.to(els, {
        opacity: (j: number) => (!fase.scelti || fase.scelti(spicchi[j]) ? 1 : spicchi[j].f ? 0.16 : 0.5),
        duration: 0.7,
        ease: "power2.inOut",
      }, t0);
      tl!.call(() => spicchi.forEach((s) => {
        const acceso = !!fase.rip && s.rip;
        s.el.style.stroke = acceso ? "var(--alb-punta)" : bordo(s.f);
        s.el.style.strokeWidth = acceso ? "1.3" : s.f ? ".55" : ".35";
      }), [], t0);
    });
    tl.set({}, {}, ff.length * 4.2);
    if (!inVista) tl.pause();
  }

  function apri() {
    if (!v || !svg) return;
    aperto = true;
    const noti = spicchi.filter((s) => s.f).sort((a, b) => a.g - b.g || a.k - b.k);
    if (reduce) {
      // con «animazioni ridotte»: niente giro, gli anelli compaiono uno dopo l'altro, dal centro
      anelli.forEach((a) => a.gr.removeAttribute("clip-path"));
      gsap.fromTo(anelli.map((a) => a.gr), { opacity: 0 }, { opacity: 1, duration: 0.6, stagger: 0.12 });
    } else {
      // il ventaglio si apre: il taglio di ogni anello gira da sinistra a destra, prima quelli vicini al centro
      anelli.forEach((a, i) => {
        const o = { t: 0 };
        gsap.to(o, {
          t: Math.PI,
          duration: 1.5,
          delay: i * 0.09,
          ease: "power3.inOut",
          onUpdate: () => a.taglio.setAttribute("d", fetta(o.t)),
          onComplete: () => a.gr.removeAttribute("clip-path"),
        });
      });
    }
    gsap.to(noti.map((s) => s.el), {
      fillOpacity: 1,
      duration: 0.45,
      ease: "power1.out",
      delay: reduce ? 0.9 : 1.1,
      stagger: { each: Math.min(0.025, 1.6 / Math.max(noti.length, 1)) },
      onComplete: giro,
    });
  }

  new IntersectionObserver(([e]) => {
    inVista = e.isIntersecting;
    if (inVista && !aperto && svg) apri();
    else if (tl) inVista ? tl.resume() : tl.pause();
  }, { threshold: 0.3 }).observe(box);

  return {
    dati(nuovi: Ven) {
      const f = JSON.stringify(nuovi);
      if (f === firma) return;
      firma = f;
      v = nuovi;
      const eraAperto = aperto;
      tl?.kill();
      disegna();
      if (eraAperto) {
        spicchi.forEach((s) => (s.el.style.fillOpacity = "1"));
        giro();
      } else if (inVista) apri();
    },
  };
}

// si parte in fondo, quando tutte le costanti sopra esistono già
const sez = document.getElementById("albero");
if (sez) avvia(sez);
