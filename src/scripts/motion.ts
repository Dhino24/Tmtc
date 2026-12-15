// Mouvement : apparitions au défilement, parallaxe, en-tête, carrousels, bandeaux défilants,
// diaporama du hero, compteurs, loupe produit et transitions de page.
// Tout est désactivé si le visiteur a demandé moins d'animations (réglage « mouvement réduit »).
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
const main = document.querySelector('main');
const vh = () => window.innerHeight;
const inView = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.top < vh() && r.bottom > 0;
};
root.classList.add('motion-ready');

/* ---------- Apparitions au défilement ---------- */
// Éléments isolés (fondu vers le haut ou dévoilement d'image) et groupes dont les enfants arrivent en cascade.
// On ne masque que ce qui est encore sous la ligne de flottaison : rien ne disparaît sous les yeux du visiteur.
const SINGLE: [string, string][] = [
  ['.section-head > *, .section-head > div > *', 'up'],
  ['.feature__media', 'unveil'],
  ['.feature__body > *, .olfactive__head > *, .newsletter, .hub__head, .page-cta', 'up'],
  ['.prose > h2, .pdp__desc, [data-grid] > .pcard', 'up'],
];
const GROUPS = '.rail, .product-grid:not([data-grid]), .universes, .promos, .notes__list, .stats, .reassure__list, .olfactive__tiers, .footer__grid';

const revealIO = new IntersectionObserver(
  (entries) => {
    let n = 0;
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target as HTMLElement;
      if (!el.hasAttribute('data-stagger')) el.style.transitionDelay = `${Math.min(n++, 5) * 90}ms`;
      el.classList.add('is-in', 'is-visible');
      revealIO.unobserve(el);
    });
  },
  { rootMargin: '0px 0px -10% 0px' },
);

function prepareReveals(scope: ParentNode) {
  if (reduce) return;
  // Ancienne classe .reveal (déjà masquée par le CSS dès le premier affichage)
  scope.querySelectorAll<HTMLElement>('.reveal:not(.is-visible)').forEach((el) => revealIO.observe(el));
  SINGLE.forEach(([sel, kind]) => {
    scope.querySelectorAll<HTMLElement>(sel).forEach((el) => {
      if (el.closest('[data-reveal], .reveal, [data-stagger]') || inView(el)) return;
      el.dataset.reveal = kind;
      revealIO.observe(el);
    });
  });
  scope.querySelectorAll<HTMLElement>(GROUPS).forEach((group) => {
    if (group.closest('[data-reveal], .reveal') || group.hasAttribute('data-stagger') || inView(group)) return;
    group.setAttribute('data-stagger', '');
    [...group.children].forEach((c, i) => (c as HTMLElement).style.setProperty('--i', String(Math.min(i, 7))));
    revealIO.observe(group);
  });
}
if (main) prepareReveals(main);
const footer = document.querySelector('footer');
if (footer) prepareReveals(footer);

/* ---------- Compteurs (chiffres clés) ---------- */
function countUp(el: HTMLElement) {
  const target = Number(el.dataset.count);
  const t0 = performance.now();
  const dur = 1600;
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - k, 4);
    el.textContent = Math.round(target * eased).toLocaleString('fr-FR');
    if (k < 1) requestAnimationFrame(step);
    else el.textContent = el.dataset.final!;
  };
  requestAnimationFrame(step);
}
if (!reduce) {
  const countIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      countUp(en.target as HTMLElement);
      countIO.unobserve(en.target);
    });
  }, { threshold: 0.6 });
  document.querySelectorAll<HTMLElement>('.stats strong, .kpis strong, [data-count-up]').forEach((el) => {
    const raw = el.textContent?.trim() || '';
    const n = Number(raw.replace(/[\s .]/g, ''));
    // Les années (2028…) et les valeurs non numériques restent telles quelles.
    if (!/^\d[\d\s .]*$/.test(raw) || !n || (n >= 1900 && n <= 2100) || inView(el)) return;
    el.dataset.count = String(n);
    el.dataset.final = raw;
    el.style.minWidth = `${el.getBoundingClientRect().width}px`;
    el.textContent = '0';
    countIO.observe(el);
  });
}

/* ---------- Défilement : en-tête, barre de progression, parallaxe ---------- */
const header = document.querySelector<HTMLElement>('[data-header]');
const bar = document.createElement('div');
bar.className = 'scroll-progress';
bar.setAttribute('aria-hidden', 'true');
document.body.appendChild(bar);

type Para = { el: HTMLElement; ref: HTMLElement; amount: number; unit: 'px' | '%'; visible: boolean };
const paras: Para[] = [];
const paraIO = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    const p = paras.find((x) => x.ref === en.target);
    if (p) p.visible = en.isIntersecting;
  });
  requestTick();
}, { rootMargin: '20% 0px 20% 0px' });
function addParallax(el: HTMLElement | null, amount: number, unit: 'px' | '%' = 'px', ref?: HTMLElement | null) {
  if (!el || reduce) return;
  const r = ref || el.parentElement || el;
  if (unit === '%') el.classList.add('para-img');
  paras.push({ el, ref: r, amount, unit, visible: false });
  paraIO.observe(r);
}
document.querySelectorAll<HTMLElement>('.hero__arches .arch').forEach((a, i) => addParallax(a.querySelector('.arch__frame'), [56, 18, 40][i] ?? 30, 'px', a));
document.querySelectorAll<HTMLElement>('.feature__media img, .ucard img, .promo img').forEach((img) => addParallax(img, 5, '%'));
document.querySelectorAll<HTMLElement>('[data-parallax]').forEach((el) => addParallax(el, Number(el.dataset.parallax) || 30));
const pageHero = document.querySelector<HTMLElement>('.page-hero');
const seal = document.querySelector<HTMLElement>('.story__seal img, .founder__seal img');

let lastY = scrollY;
let velocity = 0;
let ticking = false;
let hidden = false;
function requestTick() {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(onFrame);
  }
}
function onScrollFrame() {
  const y = scrollY;
  const dy = y - lastY;
  velocity = Math.max(-60, Math.min(60, dy));
  lastY = y;

  const max = document.documentElement.scrollHeight - vh();
  bar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;

  if (header) {
    header.classList.toggle('is-scrolled', y > 24);
    const menuOpen = document.body.style.overflow === 'hidden';
    if (!menuOpen && y > 420 && dy > 6 && !hidden) { hidden = true; header.classList.add('is-hidden'); }
    else if ((dy < -6 || y < 200) && hidden) { hidden = false; header.classList.remove('is-hidden'); }
  }

  if (reduce) return;
  const h = vh();
  for (const p of paras) {
    if (!p.visible) continue;
    const r = p.ref.getBoundingClientRect();
    const k = Math.max(-1, Math.min(1, (r.top + r.height / 2 - h / 2) / (h / 2 + r.height / 2)));
    p.el.style.translate = `0 ${(k * p.amount).toFixed(2)}${p.unit}`;
  }
  if (pageHero && y < pageHero.offsetHeight * 1.5) pageHero.style.setProperty('--py', `${(y * 0.25).toFixed(1)}px`);
  if (seal && inView(seal)) seal.style.rotate = `${(y * 0.06).toFixed(1)}deg`;
}

/* ---------- Bandeaux défilants (vitesse accélérée par le défilement) ---------- */
type Marquee = { el: HTMLElement; track: HTMLElement; x: number; speed: number; dir: number; boost: number; hover: number; visible: boolean };
const marquees: Marquee[] = [];
const mqIO = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    const m = marquees.find((x) => x.el === en.target);
    if (m) m.visible = en.isIntersecting;
  });
  requestTick();
});
document.querySelectorAll<HTMLElement>('[data-marquee]').forEach((el) => {
  const track = el.querySelector<HTMLElement>('[data-marquee-track]');
  if (!track || reduce) return;
  const m: Marquee = { el, track, x: 0, speed: Number(el.dataset.speed) || 40, dir: el.dataset.marquee === 'right' ? -1 : 1, boost: 0, hover: 1, visible: false };
  if (m.dir < 0) m.x = track.scrollWidth / 2;
  if (canHover && el.hasAttribute('data-pause-hover')) {
    el.addEventListener('pointerenter', () => (m.hover = 0));
    el.addEventListener('pointerleave', () => (m.hover = 1));
  }
  el.classList.add('is-js');
  marquees.push(m);
  mqIO.observe(el);
});

let lastT = performance.now();
function onFrame(t: number) {
  ticking = false;
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  onScrollFrame();
  let running = false;
  for (const m of marquees) {
    if (!m.visible) continue;
    running = true;
    m.boost += (Math.abs(velocity) * 6 - m.boost) * 0.08;
    const half = m.track.scrollWidth / 2;
    m.x += m.dir * (m.speed + m.boost) * dt * m.hover;
    if (half > 0) m.x = ((m.x % half) + half) % half;
    m.track.style.transform = `translate3d(${-m.x.toFixed(1)}px,0,0)`;
  }
  velocity *= 0.9;
  if (running && !document.hidden) requestTick();
}
addEventListener('scroll', requestTick, { passive: true });
addEventListener('resize', requestTick, { passive: true });
document.addEventListener('visibilitychange', () => { lastT = performance.now(); requestTick(); });
requestTick();

/* ---------- Carrousels produits : flèches, progression et défilement automatique ---------- */
const svg = (d: string) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
document.querySelectorAll<HTMLElement>('.rail').forEach((rail, idx) => {
  if (rail.children.length < 2) return;
  const ctrl = document.createElement('div');
  ctrl.className = 'rail-ctrl';
  ctrl.innerHTML = `
    <span class="rail-ctrl__bar" aria-hidden="true"><i></i></span>
    <button type="button" class="rail-ctrl__btn" data-dir="-1" aria-label="Produits précédents">${svg('M15 6l-6 6 6 6')}</button>
    <button type="button" class="rail-ctrl__btn" data-dir="1" aria-label="Produits suivants">${svg('M9 6l6 6-6 6')}</button>
    <button type="button" class="rail-ctrl__btn rail-ctrl__play" aria-pressed="false" aria-label="Mettre en pause le défilement automatique">${svg('M9 6v12M15 6v12')}</button>`;
  rail.after(ctrl);
  rail.classList.add('has-ctrl');
  rail.setAttribute('tabindex', '0');
  rail.setAttribute('aria-label', 'Carrousel de produits : faites défiler horizontalement');
  const fill = ctrl.querySelector<HTMLElement>('.rail-ctrl__bar i')!;
  const [prev, next] = ctrl.querySelectorAll<HTMLButtonElement>('[data-dir]');
  const play = ctrl.querySelector<HTMLButtonElement>('.rail-ctrl__play')!;

  const maxScroll = () => rail.scrollWidth - rail.clientWidth;
  const update = () => {
    const m = maxScroll();
    const k = m > 0 ? rail.scrollLeft / m : 1;
    const vis = rail.clientWidth / rail.scrollWidth;
    fill.style.width = `${Math.max(8, vis * 100)}%`;
    fill.style.left = `${k * (100 - Math.max(8, vis * 100))}%`;
    prev.disabled = rail.scrollLeft <= 2;
    next.disabled = rail.scrollLeft >= m - 2;
    ctrl.hidden = m <= 2;
  };
  const stepTo = (dir: number) => {
    const cards = [...rail.children] as HTMLElement[];
    const x = rail.scrollLeft;
    const target = dir > 0 ? cards.find((c) => c.offsetLeft > x + 4) : [...cards].reverse().find((c) => c.offsetLeft < x - 4);
    rail.scrollTo({ left: target ? target.offsetLeft : dir > 0 ? maxScroll() : 0, behavior: reduce ? 'auto' : 'smooth' });
  };
  let paused = false;
  let holdUntil = 0;
  let visible = false;
  let hovering = false;
  function hold(ms = 7000) { holdUntil = performance.now() + ms; }
  const page = (dir: number) => rail.scrollBy({ left: dir * rail.clientWidth * 0.85, behavior: reduce ? 'auto' : 'smooth' });
  prev.addEventListener('click', () => { page(-1); hold(); });
  next.addEventListener('click', () => { page(1); hold(); });
  rail.addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update, { passive: true });
  update();

  // Défilement automatique : pause au survol, au focus, au toucher, hors écran, onglet caché, ou par le bouton.
  if (reduce) { play.hidden = true; return; }
  rail.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hovering = true; });
  rail.addEventListener('pointerleave', () => (hovering = false));
  rail.addEventListener('pointerdown', () => hold(9000), { passive: true });
  rail.addEventListener('wheel', () => hold(), { passive: true });
  rail.addEventListener('focusin', () => hold(12000));
  play.addEventListener('click', () => {
    paused = !paused;
    play.setAttribute('aria-pressed', String(paused));
    play.setAttribute('aria-label', paused ? 'Reprendre le défilement automatique' : 'Mettre en pause le défilement automatique');
    play.innerHTML = paused ? svg('M8 5l11 7-11 7z') : svg('M9 6v12M15 6v12');
  });
  new IntersectionObserver(([en]) => (visible = en.isIntersecting), { threshold: 0.4 }).observe(rail);
  setInterval(() => {
    if (paused || hovering || !visible || document.hidden || performance.now() < holdUntil) return;
    if (rail.scrollLeft >= maxScroll() - 4) rail.scrollTo({ left: 0, behavior: 'smooth' });
    else stepTo(1);
  }, 3800 + idx * 450);
});

/* ---------- Hero : chaque arche fait défiler trois parfums ---------- */
type Slide = { src: string; pos: string; name: string; price: string; href: string; alt: string };
const arches = [...document.querySelectorAll<HTMLAnchorElement>('[data-slides]')];
function startHeroSlides() {
  if (reduce || !arches.length) return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  let heroVisible = true;
  const hero = arches[0].closest('section');
  if (hero) new IntersectionObserver(([en]) => (heroVisible = en.isIntersecting)).observe(hero);
  arches.forEach((arch, i) => {
    const slides: Slide[] = JSON.parse(arch.dataset.slides || '[]');
    if (slides.length < 2) return;
    const frame = arch.querySelector<HTMLElement>('.arch__frame')!;
    const cap = arch.querySelector<HTMLElement>('.arch__cap')!;
    const imgs: HTMLImageElement[] = [frame.querySelector('img')!];
    imgs[0].classList.add('is-on');
    slides.slice(1).forEach((s) => {
      const img = new Image();
      img.src = s.src;
      img.alt = '';
      img.decoding = 'async';
      img.width = 800;
      img.height = 768;
      img.style.objectPosition = s.pos;
      // Reprend l'attribut de style local d'Astro pour que les règles de l'arche s'appliquent.
      for (const a of [...imgs[0].attributes]) if (a.name.startsWith('data-astro-cid')) img.setAttribute(a.name, a.value);
      frame.insertBefore(img, frame.firstChild);
      imgs.push(img);
    });
    let cur = 0;
    const show = (k: number) => {
      const s = slides[k];
      imgs[cur].classList.remove('is-on');
      imgs[cur].alt = '';
      imgs[k].classList.add('is-on');
      imgs[k].alt = s.alt;
      cap.classList.add('is-swapping');
      setTimeout(() => {
        cap.querySelector('b')!.textContent = s.name;
        cap.querySelector('small')!.textContent = s.price;
        arch.href = s.href;
        cap.classList.remove('is-swapping');
      }, 380);
      cur = k;
    };
    setTimeout(() => {
      setInterval(() => {
        if (!heroVisible || document.hidden) return;
        const k = (cur + 1) % slides.length;
        if (imgs[k].complete && imgs[k].naturalWidth) show(k);
      }, 6000);
    }, 2600 + i * 1500);
  });
}
if (document.readyState === 'complete') startHeroSlides();
else addEventListener('load', startHeroSlides, { once: true });

/* ---------- Fiche produit : loupe qui suit le curseur ---------- */
const zoomBox = document.querySelector<HTMLElement>('.gallery__main');
const zoomImg = zoomBox?.querySelector<HTMLImageElement>('[data-gallery-main]');
if (zoomBox && zoomImg && canHover) {
  zoomBox.classList.add('is-zoomable');
  zoomBox.addEventListener('pointerenter', () => {
    const hi = zoomImg.dataset.zoom;
    if (hi && zoomImg.src !== hi) {
      const pre = new Image();
      pre.onload = () => { if (zoomBox.matches(':hover')) zoomImg.src = hi; };
      pre.src = hi;
    }
    zoomBox.classList.add('is-zooming');
  });
  zoomBox.addEventListener('pointermove', (e) => {
    const r = zoomBox.getBoundingClientRect();
    zoomImg.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
  });
  zoomBox.addEventListener('pointerleave', () => zoomBox.classList.remove('is-zooming'));
}

/* ---------- Transition de page : la photo du produit cliqué glisse jusqu'à sa fiche ---------- */
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('.pcard a[href], .arch[href]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const holder = a.closest('.pcard, .arch');
  const img = holder?.querySelector<HTMLImageElement>('.pcard__media img, .arch__frame img.is-on, .arch__frame img');
  document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]').forEach((el) => { if (el !== img) el.style.removeProperty('view-transition-name'); });
  if (!img) return;
  // Sur une fiche, la grande photo porte déjà ce nom : on le lui retire (un nom doit être unique).
  document.querySelectorAll<HTMLElement>('[data-gallery-main]').forEach((el) => el.style.setProperty('view-transition-name', 'none'));
  img.style.setProperty('view-transition-name', 'product-photo');
});
// En revenant en arrière (cache de page), on remet les noms dans leur état d'origine.
addEventListener('pageshow', () => document.querySelectorAll<HTMLElement>('.pcard img, .arch img, [data-gallery-main]').forEach((el) => el.style.removeProperty('view-transition-name')));

// Une transition de page interrompue (navigation rapide, retour arrière) rejette ses promesses :
// on les absorbe pour ne pas polluer la console.
for (const type of ['pageswap', 'pagereveal']) {
  addEventListener(type, (e) => {
    const vt = (e as Event & { viewTransition?: ViewTransition | null }).viewTransition;
    vt?.ready.catch(() => {});
    vt?.finished.catch(() => {});
    vt?.updateCallbackDone.catch(() => {});
  });
}
