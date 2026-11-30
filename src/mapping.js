// Pure functions: Stripe event in, GA4 Measurement Protocol payload out (or null to skip).
// Kept free of I/O so they can be tested without Stripe or Google.

// GA4 needs a client_id to attach the purchase to a visit. Best source: the visitor's _ga cookie,
// passed into Stripe as metadata when the Checkout Session is created. Fallback: a stable id derived
// from the Stripe customer, so the purchase still counts (as a new user) rather than being lost.
export function clientIdFor(obj) {
  const fromMeta = obj?.metadata?.ga_client_id;
  if (fromMeta) return fromMeta;
  const customer = obj?.customer || obj?.customer_details?.email || 'anonymous';
  return `stripe.${hash(String(customer))}`;
}

// Which events count as a purchase:
// - checkout.session.completed with payment_status "paid" (one-off payments and first subscription payment
//   when you sell through Checkout)
// - invoice.paid only when it is the FIRST invoice of a subscription, so renewals do not count revenue twice.
export function toPurchase(event) {
  const obj = event?.data?.object;
  if (!obj) return null;

  if (event.type === 'checkout.session.completed') {
    if (obj.payment_status !== 'paid') return null;
    if (obj.mode === 'subscription') return null; // counted once via the first invoice instead
    return payload(event.id, clientIdFor(obj), obj.amount_total, obj.currency, obj.id, obj.metadata);
  }

  if (event.type === 'invoice.paid') {
    if (obj.billing_reason !== 'subscription_create') return null; // skip renewals
    return payload(event.id, clientIdFor(obj), obj.amount_paid, obj.currency, obj.id, obj.metadata);
  }

  return null;
}

function payload(eventId, clientId, amountMinor, currency, transactionId, metadata = {}) {
  return {
    client_id: clientId,
    events: [{
      name: 'purchase',
      params: {
        transaction_id: transactionId, // GA4 also de-duplicates on this
        value: Number(amountMinor || 0) / 100,
        currency: String(currency || 'usd').toUpperCase(),
        stripe_event_id: eventId,
        ...(metadata?.item_name ? { items: [{ item_name: metadata.item_name }] } : {}),
      },
    }],
  };
}

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}
