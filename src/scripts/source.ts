// Provenance des visites : un lien « ?utm_source=tiktok » (bio TikTok, Instagram…) est retenu 30 jours
// sur l'appareil, et les messages WhatsApp envoyés à la boutique l'indiquent (« Vu sur TikTok »).
const KEY = 'tmtc-source';
const TTL = 30 * 24 * 3600 * 1000;
const NAMES: Record<string, string> = { tiktok: 'TikTok', instagram: 'Instagram', ig: 'Instagram', facebook: 'Facebook', fb: 'Facebook' };

export function rememberSource() {
  const raw = new URLSearchParams(location.search).get('utm_source')?.trim().toLowerCase();
  const name = raw ? NAMES[raw] : undefined;
  if (!name) return;
  try { localStorage.setItem(KEY, JSON.stringify({ name, at: Date.now() })); } catch { /* navigation privée */ }
}

export function visitSource(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && Date.now() - v.at < TTL ? v.name : null;
  } catch {
    return null;
  }
}

/** Ajoute la mention de provenance à un message (une seule fois). */
export function tagMessage(text: string) {
  const src = visitSource();
  const tag = `(Vu sur ${src})`;
  return !src || text.endsWith(tag) ? text : `${text ? `${text}\n\n` : ''}${tag}`;
}
