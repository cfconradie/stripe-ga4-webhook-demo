# Stripe to GA4: count every payment once

Browser tags miss purchases when a customer pays on Stripe's page and never comes back, closes the tab
or blocks scripts, so GA4 and Stripe disagree. This small service fixes it at the source: it listens to
Stripe's own signed webhooks and sends each real payment to GA4 through the Measurement Protocol.

What it does:
- Verifies the Stripe signature on every webhook (raw body, signing secret).
- Counts one-off Checkout payments when they are paid.
- Counts a subscription once, on its first invoice, and leaves renewals out so revenue is not doubled.
- Attaches the purchase to the visitor's GA4 session when you pass their `_ga` client id into the Checkout
  Session metadata (`ga_client_id`); otherwise it still counts, as a new user.
- Sends to one or more GA4 streams.
- Ignores Stripe's retries of an event it already sent, and returns a 5xx on a GA4 failure so Stripe retries.
- `GA4_DEBUG=1` sends to GA4's validation endpoint and logs the result, so you can check events before
  going live.

## Run it
```
cp .env.example .env   # fill in test-mode keys and a GA4 measurement id + API secret
npm install
npm test               # the event mapping, no Stripe or Google needed
npm start
stripe listen --forward-to localhost:3000/stripe/webhook
stripe trigger checkout.session.completed
```

## Production notes
- Swap the in-memory dedupe set for a table or Redis key on the Stripe event id.
- Pass `ga_client_id` from the `_ga` cookie when you create the Checkout Session, or purchases will not join
  the visit that led to them.
- Keep the API secret and Stripe keys in your host's environment, never in the repo.

A demo of the pattern, written fresh for this repo. MIT licence.
