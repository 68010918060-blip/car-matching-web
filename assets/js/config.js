/**
 * Runtime configuration for AutoMatch TH.
 * To permanently connect your Vercel deployment to Supabase, fill in
 * SUPABASE_URL and SUPABASE_ANON_KEY below (or configure them via the UI settings modal).
 */
window.APP_CONFIG = {
  SUPABASE_URL: 'https://bcxguhvyltmxfbbxhppg.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_UIVIK5tC8uat8j_8d5F0Pg_RodAY9S9',
  ALLOWED_BRANDS: ['Toyota', 'Honda', 'Mazda'],
  INTEREST_RATE_ANNUAL: 0.0275,
  DEFAULT_INSTALLMENT_MONTHS: 72,
  STORAGE_KEYS: {
    DB: 'automatch_local_db_v1',
    SESSION: 'automatch_session_v1',
    SUPABASE_CREDS: 'automatch_supabase_creds_v1',
    USER_MONTHS: 'automatch_user_months_v1',
    QUOTES: 'automatch_quotes_v1',
  },
};
