/**
 * Les photos produits restent hébergées par WordPress (tmtc.sn/wp-content/uploads/). Le relais Netlify /media/*
 * (écrit par scripts/write-redirects.mjs) les sert depuis le domaine du site : le studio TikTok peut ainsi
 * les dessiner sur un canvas et les exporter, ce que tmtc.sn n'autorise pas depuis une autre adresse.
 */
const UPLOADS = /^https:\/\/[^/]+\/wp-content\/uploads\//;
export const mediaPath = (src: string) => src.replace(UPLOADS, '/media/');
