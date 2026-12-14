// Recherche, filtres, tri et pagination « afficher plus » de la boutique, côté navigateur.
interface P { s: string; n: string; p: number; r: number; i: string; c: string[]; o: number; m?: string; k?: string }
interface Index { cats: Record<string, { n: string; p: number }>; products: P[] }

let indexPromise: Promise<Index> | null = null;
const loadIndex = () => (indexPromise ??= fetch('/data/products.json').then((r) => r.json()));

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (n: number) => (n > 0 ? `${new Intl.NumberFormat('fr-FR').format(n).replace(/ | /g, '.')} FCFA` : 'Prix sur demande');

function card(p: P, cats: Index['cats']) {
  const catSlug = p.c.find((c) => cats[c]?.p) || p.c[0];
  const cat = catSlug && cats[catSlug] ? cats[catSlug].n : '';
  const url = `/produit/${p.s}/`;
  const action = p.p > 0
    ? `<button class="pcard__add" type="button" aria-label="Ajouter ${esc(p.n)} au panier" data-add-to-cart data-slug="${esc(p.s)}" data-name="${esc(p.n)}" data-price="${p.p}" data-image="${esc(p.i)}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Ajouter au panier</span></button>`
    : `<a class="pcard__add" href="${url}" aria-label="Demander le prix de ${esc(p.n)}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20.5 12a8.5 8.5 0 0 1-12.3 7.6L3.5 21l1.3-4.5A8.5 8.5 0 1 1 20.5 12z"/></svg><span>Prix sur demande</span></a>`;
  return `<article class="pcard">
    <div class="pcard__visual">
      <a class="pcard__media" href="${url}" tabindex="-1" aria-hidden="true">${p.i ? `<img src="${esc(p.i)}" alt="" width="450" height="450" loading="lazy" decoding="async" />` : ''}${p.r ? '<span class="badge badge--sale pcard__badge">Promo</span>' : ''}</a>
      ${action}
    </div>
    <div class="pcard__body">
      ${cat ? `<span class="pcard__cat">${esc(cat)}</span>` : ''}
      <h3 class="pcard__name"><a href="${url}">${esc(p.n)}</a></h3>
      ${p.m ? `<span class="pcard__meta">${esc(p.m)}</span>` : ''}
      <p class="pcard__price">${p.r ? `<del>${fmt(p.r)}</del>` : ''}<span>${fmt(p.p)}</span></p>
    </div>
  </article>`;
}

export function initBrowser(root: HTMLElement) {
  const scope: string[] = JSON.parse(root.dataset.scope || '[]');
  const pageSize = Number(root.dataset.pageSize || 24);
  const grid = root.querySelector<HTMLElement>('[data-grid]')!;
  const q = root.querySelector<HTMLInputElement>('[data-q]')!;
  const price = root.querySelector<HTMLSelectElement>('[data-price]')!;
  const sort = root.querySelector<HTMLSelectElement>('[data-sort]')!;
  const more = root.querySelector<HTMLButtonElement>('[data-more]')!;
  const countEl = root.querySelector<HTMLElement>('[data-count]')!;
  const progress = root.querySelector<HTMLElement>('[data-progress]')!;
  const empty = root.querySelector<HTMLElement>('[data-empty]')!;
  const emptyWa = root.querySelector<HTMLAnchorElement>('[data-empty-wa]');
  const chips = [...root.querySelectorAll<HTMLButtonElement>('[data-chip]')];

  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') || '',
    cat: params.get('cat') || '',
    prix: params.get('prix') || '',
    tri: params.get('tri') || 'recent',
    shown: pageSize,
  };
  q.value = state.q;
  price.value = state.prix;
  sort.value = ['recent', 'prix-asc', 'prix-desc', 'nom'].includes(state.tri) ? state.tri : 'recent';
  const setChip = () => chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.chip === state.cat)));
  if (state.cat && !chips.some((c) => c.dataset.chip === state.cat)) state.cat = '';
  setChip();

  let data: Index | null = null;
  let results: P[] = [];

  function compute() {
    if (!data) return;
    const tokens = norm(state.q).split(/\s+/).filter(Boolean);
    const [min, max] = state.prix ? state.prix.split('-').map((v) => (v === '' ? NaN : Number(v))) : [NaN, NaN];
    results = data.products.filter((p) => {
      if (scope.length && !p.c.some((c) => scope.includes(c))) return false;
      if (state.cat && !p.c.includes(state.cat)) return false;
      if (!Number.isNaN(min) && p.p < min) return false;
      if (!Number.isNaN(max) && p.p >= max) return false;
      if (tokens.length) {
        const hay = norm(p.n + ' ' + p.c.map((c) => data!.cats[c]?.n || c).join(' ') + ' ' + (p.k || ''));
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    if (state.prix) results = results.filter((p) => p.p > 0);
    const byName = (a: P, b: P) => a.n.localeCompare(b.n, 'fr');
    if (state.tri === 'prix-asc') results.sort((a, b) => (a.p || Infinity) - (b.p || Infinity));
    else if (state.tri === 'prix-desc') results.sort((a, b) => b.p - a.p);
    else if (state.tri === 'nom') results.sort(byName);
  }

  // Animation d'arrivée des cartes : toutes après un filtre, seulement les nouvelles après « Voir plus ».
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastResults: P[] | null = null;
  let lastShown = 0;
  function render() {
    if (!data) return;
    const slice = results.slice(0, state.shown);
    const before = grid.children.length;
    grid.innerHTML = slice.map((p) => card(p, data!.cats)).join('');
    if (!calm) {
      // Premier rendu : les cartes du HTML statique déjà vues ne rejouent pas leur entrée.
      const from = results === lastResults ? lastShown : lastResults === null ? before : 0;
      [...grid.children].slice(from).forEach((c, i) => {
        (c as HTMLElement).classList.add('pcard--in');
        (c as HTMLElement).style.animationDelay = `${Math.min(i, 11) * 45}ms`;
      });
    }
    lastResults = results;
    lastShown = slice.length;
    const n = results.length;
    countEl.innerHTML = `<strong>${n}</strong> produit${n > 1 ? 's' : ''}${state.q ? ` pour « ${esc(state.q)} »` : ''}`;
    progress.textContent = n ? `${slice.length} sur ${n} produits` : '';
    more.hidden = slice.length >= n;
    empty.hidden = n > 0;
    if (emptyWa) emptyWa.href = `https://wa.me/221774258787?text=${encodeURIComponent(`Bonjour TMTC, avez-vous : ${state.q || 'ce produit'} ?`)}`;
  }

  function syncUrl() {
    const u = new URL(location.href);
    for (const [k, v] of Object.entries({ q: state.q, cat: state.cat, prix: state.prix, tri: state.tri === 'recent' ? '' : state.tri })) {
      if (v) u.searchParams.set(k, v);
      else u.searchParams.delete(k);
    }
    history.replaceState(null, '', u);
  }

  async function update(resetPage = true) {
    data ??= await loadIndex();
    if (resetPage) state.shown = pageSize;
    compute();
    render();
    syncUrl();
  }

  let t: number | undefined;
  q.addEventListener('input', () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      state.q = q.value.trim();
      update();
    }, 180);
  });
  price.addEventListener('change', () => { state.prix = price.value; update(); });
  sort.addEventListener('change', () => { state.tri = sort.value; update(); });
  chips.forEach((c) => c.addEventListener('click', () => { state.cat = c.dataset.chip || ''; setChip(); update(); }));
  more.addEventListener('click', async () => {
    state.shown += pageSize;
    data ??= await loadIndex();
    if (!results.length) compute();
    render();
  });

  // Rendu initial côté navigateur uniquement si l'URL contient des filtres ; sinon on garde le HTML statique.
  if (state.q || state.cat || state.prix || state.tri !== 'recent') update();
  else loadIndex().then((d) => { data = d; compute(); });
}
