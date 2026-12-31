import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// Read any error from an email link before the client clears the address bar.
export const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description');

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
