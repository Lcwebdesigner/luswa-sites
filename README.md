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
