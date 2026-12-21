import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { getSessionFromReq } from '../lib/session.js';

function todayStr() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

function projectedStock(fs, today) {
  const stock = Number(fs?.stock_kg) || 0;
  const rate = Number(fs?.daily_rate_kg) || 0;
  if (!fs?.as_of || rate <= 0) return Math.max(0, stock);
  const elapsed = Math.max(0, (new Date(today) - new Date(fs.as_of)) / 86400000);
  return Math.max(0, stock - rate * elapsed);
}

async function readState() {
  const { data } = await supabaseAdmin
    .from('feed_state')
    .select('id, stock_kg, as_of, daily_rate_kg, reorder_kg')
    .eq('id', 1)
    .single();
  return data || { id: 1, stock_kg: 0, as_of: null, daily_rate_kg: 0, reorder_kg: 0 };
}

async function writeState(patch) {
  const { data, error } = await supabaseAdmin
    .from('feed_state')
    .upsert({ id: 1, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'id' })
    .select('id, stock_kg, as_of, daily_rate_kg, reorder_kg')
    .single();
  if (error) throw error;
  return data;
}

export default async function handler(req, res) {
  const session = await getSessionFromReq(req);
  if (!session) return res.status(401).json({ error: 'Unauthorized' });

  const body = req.body || {};
  const today = todayStr();

  try {
    if (req.method === 'POST') {
      // Feed purchase: logs a Poultry Feed expense AND tops up the stock.
      const kg = Number(body.kg);
      const cost = Number(body.cost);
      if (!kg || kg <= 0) return res.status(400).json({ error: 'Enter the feed quantity (kg).' });
      if (!cost || cost <= 0) return res.status(400).json({ error: 'Enter the feed cost.' });
      if (!body.paid_by) return res.status(400).json({ error: 'Who paid for the feed?' });

      const { data: expense, error: eErr } = await supabaseAdmin
        .from('expenses')
        .insert({
          name: body.note ? String(body.note).trim() : `Feed — ${kg} kg`,
          amount: cost,
          paid_by: body.paid_by,
          settled: false,
          from_loan: !!body.from_loan,
          category: 'Poultry Feed',
          feed_kg: kg,
          expense_date: body.expense_date || today,
          created_by: session.personId,
        })
        .select()
        .single();
      if (eErr) return res.status(500).json({ error: eErr.message });

      const fs = await readState();
      const feedState = await writeState({
        stock_kg: projectedStock(fs, today) + kg,
        as_of: today,
        daily_rate_kg: fs.daily_rate_kg,
        reorder_kg: fs.reorder_kg,
      });
      return res.status(201).json({ expense, feedState });
    }

    if (req.method === 'PATCH') {
      // Settings: daily rate, reorder level, manual stock correction.
      const fs = await readState();
      const patch = { stock_kg: projectedStock(fs, today), as_of: today, daily_rate_kg: fs.daily_rate_kg, reorder_kg: fs.reorder_kg };
      if (body.daily_rate_kg !== undefined) patch.daily_rate_kg = Number(body.daily_rate_kg) || 0;
      if (body.reorder_kg !== undefined) patch.reorder_kg = Number(body.reorder_kg) || 0;
      if (body.stock_kg !== undefined && body.stock_kg !== '') patch.stock_kg = Number(body.stock_kg) || 0;
      const feedState = await writeState(patch);
      return res.status(200).json({ feedState });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Feed update failed' });
  }
}
