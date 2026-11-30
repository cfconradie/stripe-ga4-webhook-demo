import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPurchase, clientIdFor } from '../src/mapping.js';

const ev = (type, object, id = 'evt_1') => ({ id, type, data: { object } });

test('one-off Checkout payment becomes a GA4 purchase in major units', () => {
  const p = toPurchase(ev('checkout.session.completed', { id: 'cs_1', mode: 'payment', payment_status: 'paid', amount_total: 4900, currency: 'usd', metadata: { ga_client_id: '123.456' } }));
  assert.equal(p.client_id, '123.456');
  assert.equal(p.events[0].name, 'purchase');
  assert.equal(p.events[0].params.value, 49);
  assert.equal(p.events[0].params.currency, 'USD');
  assert.equal(p.events[0].params.transaction_id, 'cs_1');
});

test('unpaid Checkout session is skipped', () => {
  assert.equal(toPurchase(ev('checkout.session.completed', { mode: 'payment', payment_status: 'unpaid' })), null);
});

test('subscription Checkout is skipped so the first invoice counts it once', () => {
  assert.equal(toPurchase(ev('checkout.session.completed', { mode: 'subscription', payment_status: 'paid', amount_total: 1000 })), null);
});

test('first subscription invoice counts, renewals do not', () => {
  assert.ok(toPurchase(ev('invoice.paid', { id: 'in_1', billing_reason: 'subscription_create', amount_paid: 1500, currency: 'eur' })));
  assert.equal(toPurchase(ev('invoice.paid', { id: 'in_2', billing_reason: 'subscription_cycle', amount_paid: 1500, currency: 'eur' })), null);
});

test('client_id falls back to a stable id from the Stripe customer', () => {
  assert.equal(clientIdFor({ customer: 'cus_A' }), clientIdFor({ customer: 'cus_A' }));
  assert.match(clientIdFor({ customer: 'cus_A' }), /^stripe\./);
});
