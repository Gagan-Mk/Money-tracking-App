import webpush from 'web-push';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { projectedStock, feedDaysLeft, feedReorderDate, feedConfigured } from '../js/farm.js';

// "Today" in India (IST = UTC+5:30), so dates line up with the farm's day no
// matter what time (UTC) the scheduler fires.
function istToday() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}
function fmtDMY(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}
function dueLabel(dateStr, today) {
  const n = Math.round((new Date(dateStr) - new Date(today)) / 86400000);
  if (n === 0) return 'due today';
  if (n === 1) return 'due tomorrow';
  if (n === -1) return 'overdue by 1 day';
  if (n < 0) return `overdue by ${-n} days`;
  return `due in ${n} days`;
}

// Cron endpoint (called by the GitHub Actions scheduler). Auth is a shared
// secret, not a user session. ?slot=morning sends feed + reminders; ?slot=night
// sends reminders only.
export default async function handler(req, res) {
  const token = req.headers['x-notify-token'] || (req.query && req.query.token);
  if (!process.env.NOTIFY_TOKEN || token !== process.env.NOTIFY_TOKEN) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return res.status(500).json({ error: 'VAPID keys not configured' });
  }
  webpush.setVapidDetails(
    'mailto:admin@ruchivana.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );

  const slot = req.query && req.query.slot === 'night' ? 'night' : 'morning';
  const today = istToday();
  const notes = [];

  // Reminders (both slots): the soonest-due reminders that aren't done yet.
  const { data: reminders } = await supabaseAdmin
    .from('reminders')
    .select('id, due_date, title, done')
    .eq('done', false)
    .order('due_date', { ascending: true })
    .limit(5);
  const pend = (reminders || []).filter((r) => r.due_date);
  if (pend.length === 1) {
    notes.push({
      title: '📋 Reminder',
      body: `${pend[0].title} — ${dueLabel(pend[0].due_date, today)}`,
      url: '/reminders.html',
      tag: 'rv-reminders',
    });
  } else if (pend.length > 1) {
    notes.push({
      title: `📋 Reminders (${pend.length})`,
      body: pend.map((r) => `• ${r.title} — ${dueLabel(r.due_date, today)}`).join('\n'),
      url: '/reminders.html',
      tag: 'rv-reminders',
    });
  }

  // Feed (morning only).
  if (slot === 'morning') {
    const { data: feedRows } = await supabaseAdmin
      .from('feed_state')
      .select('id, stock_kg, as_of, daily_rate_kg, reorder_kg')
      .limit(1);
    const fs = (feedRows || [])[0] || null;
    if (feedConfigured(fs)) {
      const kg = Math.round(projectedStock(fs, today));
      const days = feedDaysLeft(fs, today);
      const reorder = feedReorderDate(fs, today);
      let body = `${kg} kg left`;
      if (days != null) body += ` · lasts ~${Math.floor(days)} days`;
      if (reorder) body += ` · reorder by ${fmtDMY(reorder)}`;
      notes.push({ title: '🌾 Feed', body, url: '/flock.html', tag: 'rv-feed' });
    }
  }

  if (notes.length === 0) {
    return res.status(200).json({ ok: true, slot, sent: 0, note: 'nothing to send' });
  }

  const { data: subs } = await supabaseAdmin
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth');
  const subscriptions = subs || [];

  let sent = 0;
  let removed = 0;
  for (const s of subscriptions) {
    const sub = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
    for (const n of notes) {
      try {
        await webpush.sendNotification(sub, JSON.stringify(n));
        sent += 1;
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          await supabaseAdmin.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
          removed += 1;
          break; // endpoint is gone — skip the rest for this subscription
        }
      }
    }
  }

  return res.status(200).json({
    ok: true,
    slot,
    notifications: notes.length,
    subscriptions: subscriptions.length,
    sent,
    removed,
  });
}
