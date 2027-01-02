# Luswa Sites

A website builder and hosting platform. Main domain: webbuilder.luswaclinton.online

## Status

Phase 8: publishing and customer addresses (luswaclinton.online). Portfolios can be built from a CV. Phase 9: customer dashboard at /dashboard. Phase 10: admin at /admin (admins are added only from the SQL Editor).

## Structure

- `public/` – files served to visitors
- `supabase/migrations/` – SQL to run in the Supabase SQL Editor, in number order
- `public/assets/vendor/pdfjs/` – PDF.js 5.4.530 (Apache 2.0), reads CVs in the browser
- `vercel.json` – Vercel settings and security headers

Never commit passwords or secret keys.

## Payments (M-Pesa)

Set these in Vercel (Settings, Environment Variables), never in the code:
`SUPABASE_SERVICE_ROLE_KEY`, `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`,
`MPESA_PASSKEY`, `MPESA_CALLBACK_SECRET` (a long random word).
For a live Till also: `MPESA_ENV=live`, `MPESA_TYPE=CustomerBuyGoodsOnline`, `MPESA_PARTY_B` (Till number).
Without `MPESA_ENV=live` the Safaricom test system is used and only the administrator can pay.
