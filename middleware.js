// Runs before every page request. Customer addresses get the customer's website;
// the Luswa Sites addresses carry on to the normal pages.
import { handle } from './server/tenant.js';

export const config = { runtime: 'nodejs', matcher: '/((?!assets/|shared/).*)' };

export default function middleware(request) {
  return handle(request);
}
