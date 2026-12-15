// Menu mobile, partage et chargement différé des intégrations sociales (les animations sont dans motion.ts).
import { site } from '../data/site';
import { rememberSource, tagMessage } from './source';

// Provenance (lien de bio TikTok…) : retenue, puis signalée dans les messages WhatsApp adressés à la boutique.
rememberSource();
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>(`a[href^="https://wa.me/${site.whatsapp.number}"]`);
  if (!a) return;
  const [base] = a.href.split('?');
  const text = new URL(a.href).searchParams.get('text') || '';
  const tagged = tagMessage(text);
  if (tagged !== text) a.href = `${base}?text=${encodeURIComponent(tagged)}`;
}, true);
const menu = document.querySelector<HTMLElement>('[data-menu]');
const opener = document.querySelector<HTMLElement>('[data-menu-open]');
function setMenu(open: boolean) {
  if (!menu) return;
  menu.hidden = !open;
  opener?.setAttribute('aria-expanded', String(open));
  document.body.style.overflow = open ? 'hidden' : '';
}
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-menu-open]')) setMenu(true);
  if (t.closest('[data-menu-close]')) setMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu && !menu.hidden) setMenu(false);
});

// Copier un lien
document.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
  if (!btn) return;
  const text = btn.dataset.copy || location.href;
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.innerHTML;
    btn.textContent = 'Lien copié ✓';
    setTimeout(() => (btn.innerHTML = old), 1600);
  } catch {
    prompt('Copiez ce lien :', text);
  }
});

// Partage natif (mobile) si disponible
document.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-native-share]');
  if (!btn) return;
  if (navigator.share) {
    e.preventDefault();
    try {
      await navigator.share({ title: btn.dataset.title || document.title, url: btn.dataset.url || location.href });
    } catch { /* annulé */ }
  }
});

// Intégrations (TikTok, Facebook, carte) chargées uniquement à la demande : pas de traceurs tiers avant le clic.
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-embed]');
  if (!btn) return;
  const host = btn.closest<HTMLElement>('[data-embed-host]');
  const tpl = host?.querySelector<HTMLTemplateElement>('template');
  if (!host || !tpl) return;
  host.innerHTML = '';
  host.appendChild(tpl.content.cloneNode(true));
  const src = btn.dataset.embed;
  if (src && src.startsWith('https://')) {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    document.body.appendChild(s);
  }
});

/* ---------- Bandeau du haut : promotion publiée depuis l'espace publication ---------- */
(() => {
  const msg = document.querySelector<HTMLElement>('[data-topbar-msg]');
  if (!msg) return;
  type Banner = { id: string; title: string; badge: string | null } | null;
  const KEY = 'tmtc-banner';
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  const apply = (b: Banner) => {
    if (!b) return;
    msg.classList.add('topbar__msg--promo');
    msg.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-sparkle"/></svg><a href="/actualites/#p-${encodeURIComponent(b.id)}">${b.badge ? `<b>${esc(b.badge)}</b>` : ''}<span>${esc(b.title)}</span></a>`;
  };
  // Mémorisé 3 minutes pendant la visite : pas de nouvelle requête à chaque page.
  try {
    const cached = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (cached && Date.now() - cached.t < 180000) return apply(cached.b);
  } catch { /* stockage indisponible */ }
  fetch('/api/bandeau')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (!d) return;
      try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), b: d.banner })); } catch { /* idem */ }
      apply(d.banner);
    })
    .catch(() => { /* bandeau par défaut */ });
})();
