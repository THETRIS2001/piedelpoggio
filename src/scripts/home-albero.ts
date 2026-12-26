// L'albero genealogico nella pagina iniziale: i numeri di adesso, l'animazione di «Come siamo parenti?», il ventaglio
// degli antenati che si apre, le famiglie. Nelle animazioni nessun nome: le persone sono archi, le famiglie colori.

import { scenaParentela, scenaVentaglio, type Ven } from "./albero-scene";

type Fam = { n: string; c: number; k: string };
type Dati = { v?: number; persone: number; matrimoni: number; generazioni: number; anno: number | null; annoStimato?: boolean; famiglie: Fam[]; ventaglio: Ven | null };

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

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
  const par = parEl
    ? scenaParentela(parEl, document.getElementById("alb-esito-t")!, document.getElementById("alb-esito-s")!, Array.from(document.querySelectorAll<HTMLElement>("#alb-passi li")))
    : null;
  const ven = venEl ? scenaVentaglio(venEl, document.getElementById("alb-ven-nota")) : null;
  if (dati?.ventaglio) ven?.dati(dati.ventaglio);

  // ---------------------------------------------------------------- i dati di adesso, chiesti quando la sezione si avvicina
  const applica = (d: Dati) => {
    numero("alb-n-persone", d.persone);
    numero("alb-n-matrimoni", d.matrimoni);
    numero("alb-n-gen", d.generazioni);
    numero("alb-n-anno", d.anno);
    const circa = document.getElementById("alb-circa");
    if (circa) circa.hidden = !d.annoStimato;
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

// si parte in fondo, quando tutte le costanti sopra esistono già
const sez = document.getElementById("albero");
if (sez) avvia(sez);
