import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { getSessionFromReq } from '../lib/session.js';

// Stores (or removes) a browser's Web Push subscription for the signed-in person.
export default async function handler(req, res) {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Unauthorized' });
  const body = req.body || {};

  if (req.method === 'POST') {
    const sub = body.subscription || {};
    const endpoint = sub.endpoint;
    const p256dh = sub.keys && sub.keys.p256dh;
    const auth = sub.keys && sub.keys.auth;
    if (!endpoint || !p256dh || !auth) {
      return res.status(400).json({ error: 'Invalid subscription' });
    }
    const { error } = await supabaseAdmin.from('push_subscriptions').upsert(
      {
        endpoint,
        p256dh,
        auth,
        person_id: session.personId,
        user_agent: (req.headers['user-agent'] || '').slice(0, 300),
      },
      { onConflict: 'endpoint' }
    );
    if (error) return res.status(500).json({ error: error.message });
    return res.status(201).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const endpoint = body.endpoint;
    if (!endpoint) return res.status(400).json({ error: 'endpoint required' });
    const { error } = await supabaseAdmin
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', endpoint);
    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
