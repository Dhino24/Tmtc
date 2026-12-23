// Retour de Facebook (Meta) et de TikTok après l'autorisation donnée par le gérant des comptes.
// Adresses à déclarer dans les applications Meta et TikTok :
//   https://<site>/api/social/meta/callback   et   https://<site>/api/social/tiktok/callback
import type { Config, Context } from '@netlify/functions';
import { handleCallback } from '../shared/social.mts';

export default async (req: Request, context: Context) => {
  const net = context.params.net;
  if (net !== 'meta' && net !== 'tiktok') return new Response('Introuvable', { status: 404 });
  return handleCallback(req, net);
};

export const config: Config = {
  path: '/api/social/:net/callback',
  method: ['GET'],
};
