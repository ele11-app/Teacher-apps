// Where ILAW accounts live: the admin's Supabase project (Project Settings -> API).
// Both values are public by design: what each teacher may see and do is decided by the
// database's own rules (apps/ilaw-planner/supabase/setup.sql), not by keeping these secret.
// While they are empty, ILAW works as before, without accounts.
const PROJECT_URL = 'https://wacbuxfjcqatubxdkxie.supabase.co';
const PUBLIC_KEY = 'sb_publishable_2vE9jSFA6lTvG5Zg4Td4xg_G3oNxikW';

// Tests build the app against a stand-in server (VITE_ACCOUNT_URL / VITE_ACCOUNT_KEY).
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};

export const ACCOUNT_URL: string = (env.VITE_ACCOUNT_URL || PROJECT_URL).replace(/\/+$/, '');
export const ACCOUNT_KEY: string = env.VITE_ACCOUNT_KEY || PUBLIC_KEY;
