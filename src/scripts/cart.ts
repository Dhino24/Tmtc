/**
 * Panier côté navigateur (localStorage). Aucune donnée n'est envoyée à un serveur :
 * la commande est transmise à TMTC par WhatsApp depuis la page /panier/.
 */
export interface CartItem {
  slug: string;
  name: string;
  price: number;
  image: string;
  qty: number;
}

const KEY = 'tmtc-cart-v1';
const EVT = 'tmtc:cart';

export const fmt = (n: number) =>
  n > 0 ? `${new Intl.NumberFormat('fr-FR').format(n).replace(/ | /g, '.')} FCFA` : 'Prix sur demande';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function getCart(): CartItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((i) => i && i.slug && i.qty > 0) : [];
  } catch {
    return [];
  }
}

function save(items: CartItem[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(EVT, { detail: items }));
}

export function addItem(item: Omit<CartItem, 'qty'>, qty = 1) {
  const items = getCart();
  const found = items.find((i) => i.slug === item.slug);
  if (found) found.qty = Math.min(99, found.qty + qty);
  else items.push({ ...item, qty: Math.min(99, qty) });
  save(items);
}

export function setQty(slug: string, qty: number) {
  const items = getCart()
    .map((i) => (i.slug === slug ? { ...i, qty: Math.max(0, Math.min(99, qty)) } : i))
    .filter((i) => i.qty > 0);
  save(items);
}

export const clearCart = () => save([]);
export const subtotal = (items = getCart()) => items.reduce((s, i) => s + i.price * i.qty, 0);
export const count = (items = getCart()) => items.reduce((s, i) => s + i.qty, 0);
export const onCartChange = (fn: (items: CartItem[]) => void) =>
  window.addEventListener(EVT, (e) => fn((e as CustomEvent<CartItem[]>).detail));

export function lineHtml(i: CartItem) {
  return `
  <div class="cart-line" data-slug="${esc(i.slug)}">
    <a class="cart-line__img" href="/produit/${esc(i.slug)}/"><img src="${esc(i.image)}" alt="" width="72" height="72" loading="lazy" /></a>
    <div class="cart-line__info">
      <a class="cart-line__name" href="/produit/${esc(i.slug)}/">${esc(i.name)}</a>
      <span class="cart-line__price">${fmt(i.price)}</span>
      <div class="qty" role="group" aria-label="Quantité">
        <button type="button" data-qty="-1" aria-label="Retirer un">−</button>
        <span aria-live="polite">${i.qty}</span>
        <button type="button" data-qty="1" aria-label="Ajouter un">+</button>
      </div>
    </div>
    <div class="cart-line__end">
      <strong>${fmt(i.price * i.qty)}</strong>
      <button type="button" class="cart-line__remove" data-remove aria-label="Supprimer ${esc(i.name)}">Retirer</button>
    </div>
  </div>`;
}

/** Délégation : boutons +/−/retirer dans n'importe quelle liste de panier. */
export function bindLineControls(root: HTMLElement) {
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const line = t.closest<HTMLElement>('.cart-line');
    if (!line) return;
    const slug = line.dataset.slug!;
    const item = getCart().find((i) => i.slug === slug);
    if (!item) return;
    const dq = t.closest<HTMLElement>('[data-qty]');
    if (dq) setQty(slug, item.qty + Number(dq.dataset.qty));
    if (t.closest('[data-remove]')) setQty(slug, 0);
  });
}

// ---------------------------------------------------------------- UI globale
function renderBadge(items: CartItem[]) {
  const n = count(items);
  document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
    el.textContent = String(n);
    el.hidden = n === 0;
  });
}

function renderDrawer(items: CartItem[]) {
  const body = document.querySelector<HTMLElement>('[data-cart-items]');
  const foot = document.querySelector<HTMLElement>('[data-cart-foot]');
  const sub = document.querySelector<HTMLElement>('[data-cart-subtotal]');
  if (!body || !foot) return;
  if (!items.length) {
    body.innerHTML = `<div class="cart-empty"><p><strong>Votre panier est vide.</strong></p><p>Parfums, thiouraye, huiles… découvrez nos 988 produits.</p><a class="btn btn--primary" href="/boutique/">Voir la boutique</a></div>`;
    foot.hidden = true;
  } else {
    body.innerHTML = items.map(lineHtml).join('');
    foot.hidden = false;
  }
  if (sub) sub.textContent = fmt(subtotal(items));
}

let toastTimer: number | undefined;
function toast(html: string) {
  const el = document.querySelector<HTMLElement>('[data-toast]');
  if (!el) return;
  el.innerHTML = html;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 3200);
}

let lastFocus: HTMLElement | null = null;
export function openDrawer() {
  const d = document.querySelector<HTMLElement>('[data-cart-drawer]');
  if (!d) return;
  lastFocus = document.activeElement as HTMLElement;
  d.hidden = false;
  document.body.style.overflow = 'hidden';
  d.querySelector<HTMLElement>('.drawer__close')?.focus();
}
function closeDrawer() {
  const d = document.querySelector<HTMLElement>('[data-cart-drawer]');
  if (!d || d.hidden) return;
  d.hidden = true;
  document.body.style.overflow = '';
  lastFocus?.focus();
}

function initCartUi() {
  const items = getCart();
  renderBadge(items);
  renderDrawer(items);
  onCartChange((it) => {
    renderBadge(it);
    renderDrawer(it);
  });
  // synchronisation entre onglets
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      const it = getCart();
      renderBadge(it);
      renderDrawer(it);
    }
  });

  const body = document.querySelector<HTMLElement>('[data-cart-items]');
  if (body) bindLineControls(body);

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-cart-open]')) openDrawer();
    if (t.closest('[data-cart-close]')) closeDrawer();

    const add = t.closest<HTMLElement>('[data-add-to-cart]');
    if (add) {
      e.preventDefault();
      const qtyInput = add.dataset.qtyFrom ? document.querySelector<HTMLInputElement>(add.dataset.qtyFrom) : null;
      const qty = Math.max(1, Number(qtyInput?.value || 1));
      addItem(
        { slug: add.dataset.slug!, name: add.dataset.name!, price: Number(add.dataset.price || 0), image: add.dataset.image || '' },
        qty,
      );
      add.classList.add('is-added');
      setTimeout(() => add.classList.remove('is-added'), 1200);
      toast(`✓ ${esc(add.dataset.name!)} ajouté au panier · <a href="/panier/">Commander</a>`);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
  });
}

initCartUi();
