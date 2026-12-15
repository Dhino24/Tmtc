// Publications de l'espace publication affichées sur le site :
// page /actualites/ (toutes) et section « À la une » de l'accueil (celles mises en avant).
import { whatsappLink } from '../data/site';
import { KINDS, coverOf, dateFr, mediaUrl, type Post } from '../lib/posts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const icon = (name: string, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const NET_OF_LINK: [RegExp, string, string][] = [
  [/tiktok\.com/i, 'tiktok', 'Voir sur TikTok'],
  [/instagram\.com/i, 'instagram', 'Voir sur Instagram'],
  [/facebook\.com|fb\.watch/i, 'facebook', 'Voir sur Facebook'],
  [/youtu/i, 'youtube', 'Voir sur YouTube'],
];

let feed: Promise<Post[]> | null = null;
const loadFeed = () => (feed ??= fetch('/api/feed').then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d) => d.posts as Post[]));

function mediaBlock(p: Post, eager: boolean) {
  const video = p.media.find((m) => m.type === 'video');
  const images = p.media.filter((m) => m.type === 'image');
  const badge = p.badge ? `<span class="news__badge">${esc(p.badge)}</span>` : '';
  if (video) {
    const ratio = video.w && video.h ? `style="aspect-ratio:${video.w}/${video.h}"` : '';
    return `<div class="news__media news__media--video">${badge}<video src="${mediaUrl(video.id)}" ${video.poster ? `poster="${mediaUrl(video.poster)}"` : ''} controls playsinline preload="none" ${ratio}></video></div>`;
  }
  if (images.length) {
    const slides = images.map((m, i) => `<img src="${mediaUrl(m.id)}" alt="${i === 0 ? esc(p.title) : ''}" ${m.w && m.h ? `width="${m.w}" height="${m.h}"` : ''} loading="${eager && i === 0 ? 'eager' : 'lazy'}" decoding="async" />`).join('');
    return `<div class="news__media">${badge}<div class="news__slides" tabindex="0" aria-label="Photos">${slides}</div>${images.length > 1 ? `<span class="news__count">${icon('star', 12)} ${images.length} photos · faites glisser</span>` : ''}</div>`;
  }
  const cover = coverOf(p);
  if (cover) return `<div class="news__media news__media--product">${badge}<img src="${esc(cover)}" alt="" loading="lazy" /></div>`;
  return '';
}

function article(p: Post, i: number) {
  const k = KINDS[p.kind];
  const media = mediaBlock(p, i < 2);
  const link = p.link ? NET_OF_LINK.find(([re]) => re.test(p.link!)) : null;
  const names = p.products.map((x) => x.n).join(', ');
  // Une annonce sans produit n'appelle pas une commande : simple prise de contact.
  const order = p.kind !== 'annonce' || p.products.length > 0;
  const wa = whatsappLink(order
    ? `Bonjour TMTC, je suis intéressé(e) par « ${p.title} »${names ? ` : ${names}` : ''}.`
    : `Bonjour TMTC, j’ai vu votre annonce « ${p.title} ».`);
  return `<article class="news${media ? '' : ' news--text'}" id="p-${p.id}">
    ${media}
    <div class="news__body">
      <p class="news__kicker"><span>${k.label}</span> · <time datetime="${p.createdAt}">${dateFr(p.createdAt, { year: 'numeric' })}</time></p>
      <h2 class="news__title">${esc(p.title)}</h2>
      ${p.text ? `<p class="news__text">${esc(p.text)}</p>` : ''}
      ${p.until ? `<p class="news__until">${icon('clock', 15)} Jusqu’au ${dateFr(p.until)}</p>` : ''}
      ${p.products.length ? `<ul class="news__products" role="list">${p.products.map((x) => `<li><a href="/produit/${encodeURIComponent(x.s)}/">${x.t ? `<img src="${esc(x.t)}" alt="" loading="lazy" width="56" height="56" />` : ''}<span><strong>${esc(x.n)}</strong>${x.fp ? `<small>${esc(x.fp)}</small>` : ''}</span></a></li>`).join('')}</ul>` : ''}
      <div class="news__actions">
        <a class="btn btn--whatsapp" href="${esc(wa)}" target="_blank" rel="noopener">${icon('whatsapp', 18)} ${order ? 'Commander sur WhatsApp' : 'Nous écrire sur WhatsApp'}</a>
        ${link ? `<a class="btn btn--ghost" href="${esc(p.link!)}" target="_blank" rel="noopener">${icon(link[1], 16)} ${link[2]}</a>` : ''}
        <button type="button" class="news__share" data-share-post="${p.id}" aria-label="Partager « ${esc(p.title)} »">${icon('share', 18)}</button>
      </div>
    </div>
  </article>`;
}

/* ---------- Page Actualités ---------- */
const list = document.querySelector<HTMLElement>('[data-news]');
if (list) {
  loadFeed()
    .then((posts) => {
      if (!posts.length) {
        list.innerHTML = '';
        document.querySelector<HTMLElement>('[data-news-empty]')!.hidden = false;
        return;
      }
      list.innerHTML = posts.map(article).join('');
      const target = location.hash && document.getElementById(location.hash.slice(1));
      if (target) {
        target.classList.add('news--focus');
        requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
      }
    })
    .catch(() => {
      list.innerHTML = '<p class="news-loading">Les actualités n’ont pas pu être chargées. Réessayez dans un instant.</p>';
    });

  list.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-share-post]');
    if (!btn) return;
    const url = `${location.origin}/actualites/#p-${btn.dataset.sharePost}`;
    const title = btn.closest('.news')?.querySelector('.news__title')?.textContent ?? 'TMTC';
    if (navigator.share) {
      try { await navigator.share({ title, url }); } catch { /* annulé */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      btn.dataset.copied = 'Lien copié';
      setTimeout(() => delete btn.dataset.copied, 2000);
    } catch { /* rien */ }
  });
}

/* ---------- Accueil : À la une ---------- */
const home = document.querySelector<HTMLElement>('[data-news-home]');
if (home) {
  loadFeed()
    .then((posts) => {
      const featured = posts.filter((p) => p.home).slice(0, 8);
      if (!featured.length) return;
      home.querySelector('[data-news-rail]')!.innerHTML = featured.map((p) => {
        const cover = coverOf(p);
        const isVideo = p.media.some((m) => m.type === 'video');
        return `<a class="feat" href="/actualites/#p-${p.id}">
          <span class="feat__img">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" decoding="async" />` : `<span class="feat__ph"><strong>TMTC</strong><small>${KINDS[p.kind].label}</small></span>`}
            ${p.badge ? `<span class="news__badge">${esc(p.badge)}</span>` : ''}${isVideo ? `<span class="feat__play">${icon('play', 20)}</span>` : ''}</span>
          <span class="feat__kicker">${KINDS[p.kind].label}${p.until ? ` · jusqu’au ${dateFr(p.until)}` : ''}</span>
          <span class="feat__title">${esc(p.title)}</span>
        </a>`;
      }).join('');
      home.hidden = false;
    })
    .catch(() => { /* section laissée masquée */ });
}
