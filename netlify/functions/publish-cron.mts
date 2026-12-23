// Tâche planifiée : termine les publications sur les réseaux quand l'espace publication a été
// fermé en cours de route (traitement d'une vidéo par Instagram, mise en ligne, etc.).
// Les envois de fichiers restent faits depuis l'espace publication (limite de 30 s ici).
import type { Config } from '@netlify/functions';
import { advance, allJobs, isActive } from '../shared/publish.mts';

export default async () => {
  const started = Date.now();
  const active = (await allJobs()).filter(isActive);
  for (const job of active) {
    const left = 24000 - (Date.now() - started);
    if (left < 4000) break;
    // Une publication suivie depuis l'espace publication (mise à jour récente) est laissée à celui-ci.
    if (Date.now() - Date.parse(job.updatedAt) < 45000) continue;
    try {
      await advance(job.postId, Math.min(left - 2000, 15000), false);
    } catch (err) {
      console.error('publish-cron', job.postId, (err as Error).message);
    }
  }
};

export const config: Config = {
  schedule: '*/5 * * * *',
};
