// Publications de l'espace publication (/admin/) : types et libellés communs
// à l'administration et aux pages publiques. Le stockage est dans netlify/shared/core.mts.

export type Kind = 'nouveaute' | 'promo' | 'video' | 'annonce';
export interface Media {
  id: string;
  type: 'image' | 'video';
  mime: string;
  size: number;
  w?: number;
  h?: number;
  dur?: number;
  poster?: string;
}
/** Produit lié : miniature t et grande photo i, servies par le relais /media/. */
export interface ProductRef { s: string; n: string; fp?: string; t?: string; i?: string }
export interface Post {
  id: string;
  kind: Kind;
  title: string;
  text: string;
  media: Media[];
  link?: string;
  products: ProductRef[];
  badge?: string;
  until?: string;
  home: boolean;
  banner: boolean;
  createdAt: string;
  /** Champs réservés à l'administration. */
  hidden?: boolean;
  shared?: Partial<Record<'tiktok' | 'instagram' | 'facebook' | 'whatsapp', string>>;
  updatedAt?: string;
}

export const KINDS: Record<Kind, { label: string; emoji: string; tag: string; hint: string }> = {
  nouveaute: { label: 'Nouveauté', emoji: '✨', tag: '#nouveauté', hint: 'Arrivage : Khamrah Qahwa est là' },
  promo: { label: 'Promotion', emoji: '🔥', tag: '#promo', hint: '-20 % sur tous les Lattafa ce week-end' },
  video: { label: 'Vidéo', emoji: '🎬', tag: '#parfumtok', hint: 'Découvrez notre nouveau coffret en vidéo' },
  annonce: { label: 'Annonce', emoji: '📣', tag: '#info', hint: 'Boutique ouverte dimanche pour la Tabaski' },
};

export const mediaUrl = (id: string) => `/medias/${id}`;

/** « 31 décembre » (dates des promotions : jour seul, sans fuseau). */
export const dateFr = (iso: string, opts: Intl.DateTimeFormatOptions = {}) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC', ...opts });

/** Image qui représente la publication : 1re photo, aperçu de la vidéo, ou photo du produit lié. */
export function coverOf(p: Post): string {
  for (const m of p.media) {
    if (m.type === 'image') return mediaUrl(m.id);
    if (m.poster) return mediaUrl(m.poster);
  }
  return p.products.find((x) => x.t)?.t ?? '';
}

export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const slugify = (s: string) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tmtc';
