/**
 * Fiche olfactive tirée des descriptions WooCommerce : notes de tête, de cœur et de fond,
 * contenance et concentration. Rien n'est inventé : un champ absent du texte reste vide.
 */

export interface FragranceProfile {
  top?: string;
  heart?: string;
  base?: string;
  volume?: string;
  concentration?: string;
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&rsquo;|&#8217;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

/** Texte brut, avec un saut de ligne à la fin de chaque bloc (paragraphe, puce, titre). */
export function toLines(html: string) {
  return decode(
    html
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|h[1-6]|ul|ol)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Lignes de citation collées depuis un moteur de recherche : « makeup.fr +3 », « eBay UK +2 ». */
const citation = /^[\p{L}\d][\p{L}\d .,'’&-]{1,40}\s\+\s?\d{1,2}$/u;

/** Retire les citations parasites et les paragraphes vides. */
export function cleanDescription(html: string) {
  return html
    .replace(/<p>\s*([^<]{1,60})\s*<\/p>/g, (m, t) => (citation.test(t.trim()) ? '' : m))
    .replace(/<p>\s*<\/p>/g, '')
    .replace(/(<\/p>\s*){2,}/g, '</p>')
    .trim();
}

const marker = /notes?\s+(?:de\s+)?(t[êe]te|c(?:œ|oe)ur|fond)\s*(?:\([^)]*\))?\s*[:：–—-]\s*/gi;

function tidy(v: string) {
  let s = v.replace(/\s+/g, ' ').replace(/\s+([,.;])/g, '$1').replace(/[\s.;,]+$/, '').trim();
  if (s.length > 150) {
    const cut = s.slice(0, 150);
    s = cut.slice(0, Math.max(cut.lastIndexOf(','), cut.lastIndexOf(' '))).replace(/[\s,;]+$/, '') + '…';
  }
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : undefined;
}

const volumeRe = /(\d{1,4}(?:[.,]\d+)?)\s?ml\b/gi;
const concentrations: [RegExp, string][] = [
  [/extrait\s+de\s+parfum/i, 'Extrait de parfum'],
  [/eau\s+de\s+parfum/i, 'Eau de parfum'],
  [/eau\s+de\s+toilette/i, 'Eau de toilette'],
  [/eau\s+de\s+cologne/i, 'Eau de cologne'],
  [/huile\s+de\s+parfum/i, 'Huile de parfum'],
];

export function fragranceProfile(p: { name: string; description: string; shortDescription: string }): FragranceProfile {
  const lines = [...toLines(p.shortDescription), ...toLines(p.description)];
  const out: FragranceProfile = {};

  // Notes : la valeur court du repère jusqu'au repère suivant ou à la fin de la ligne.
  for (const line of lines) {
    const found = [...line.matchAll(marker)];
    found.forEach((m, i) => {
      const end = i + 1 < found.length ? found[i + 1].index! : line.length;
      const value = tidy(line.slice(m.index! + m[0].length, end));
      const key = /^t/i.test(m[1]) ? 'top' : /^c/i.test(m[1]) ? 'heart' : 'base';
      if (value && !out[key]) out[key] = value;
    });
  }

  // Contenance : d'abord le nom, sinon une valeur unique dans la description.
  const fromName = [...p.name.matchAll(volumeRe)].map((m) => m[1]);
  const fromText = [...new Set([...lines.join(' ').matchAll(volumeRe)].map((m) => m[1].replace(',', '.')))];
  const vol = fromName[0] ?? (fromText.length === 1 ? fromText[0] : undefined);
  if (vol) out.volume = `${vol.replace('.', ',')} ml`;

  // Concentration : dans le nom ou le début de la description seulement.
  const head = `${p.name} ${lines.join(' ').slice(0, 400)}`;
  out.concentration = concentrations.find(([re]) => re.test(head))?.[1];
  return out;
}
