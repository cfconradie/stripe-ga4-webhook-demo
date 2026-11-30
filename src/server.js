import express from 'express';
import Stripe from 'stripe';
import { toPurchase } from './mapping.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const streams = (process.env.GA4_STREAMS || '')
  .split(',').map(s => s.trim()).filter(Boolean)
  .map(s => { const [id, secret] = s.split(':'); return { id, secret }; });
const debug = process.env.GA4_DEBUG === '1';

// Stripe retries webhooks, so the same event can arrive more than once. Remember what was sent.
// In production use a database table or Redis with a unique key on the event id; a Set is enough for a demo.
const seen = new Set();

const app = express();

// The raw body is required: Stripe signs the exact bytes it sent.
app.post('/stripe/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.warn('rejected: bad signature', err.message);
    return res.status(400).send('bad signature');
  }

  if (seen.has(event.id)) return res.json({ ok: true, duplicate: true });

  const purchase = toPurchase(event);
  if (!purchase) return res.json({ ok: true, skipped: event.type });

  try {
    await Promise.all(streams.map(s => sendToGa4(s, purchase)));
    seen.add(event.id);
    console.log('sent purchase', purchase.events[0].params.transaction_id, 'to', streams.length, 'stream(s)');
    res.json({ ok: true });
  } catch (err) {
    console.error('GA4 send failed', err.message);
    res.status(500).send('retry later'); // a 5xx makes Stripe retry, and the dedupe above keeps it single
  }
});

async function sendToGa4({ id, secret }, body) {
  const host = debug ? 'https://www.google-analytics.com/debug/mp/collect' : 'https://www.google-analytics.com/mp/collect';
  const url = `${host}?measurement_id=${encodeURIComponent(id)}&api_secret=${encodeURIComponent(secret)}`;
  const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) });
  if (debug) console.log('GA4 validation', id, await r.text());
  if (!r.ok) throw new Error(`GA4 ${id} ${r.status}`);
}

app.get('/health', (_req, res) => res.json({ ok: true, streams: streams.length, debug }));

app.listen(process.env.PORT || 3000, () => console.log('listening'));
