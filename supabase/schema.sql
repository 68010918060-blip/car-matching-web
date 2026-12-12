-- Car Matching Platform Schema for Supabase (PostgreSQL)
-- Brands supported: Toyota, Honda, Mazda

-- 1. users table
CREATE TABLE IF NOT EXISTS public.users (
    user_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    phone TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. user_preferences table
CREATE TABLE IF NOT EXISTS public.user_preferences (
    pref_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE CASCADE,
    monthly_income INTEGER NOT NULL DEFAULT 30000 CHECK (monthly_income >= 0),
    existing_debt INTEGER NOT NULL DEFAULT 0 CHECK (existing_debt >= 0),
    down_payment_budget INTEGER NOT NULL DEFAULT 100000 CHECK (down_payment_budget >= 0),
    preferred_body_type TEXT NOT NULL DEFAULT 'ไม่จำกัด',
    usage_style TEXT NOT NULL DEFAULT '',
    fuel_preference TEXT NOT NULL DEFAULT 'ไม่จำกัด'
);

-- 3. cars table (Toyota, Honda, Mazda)
CREATE TABLE IF NOT EXISTS public.cars (
    car_id TEXT PRIMARY KEY,
    brand TEXT NOT NULL CHECK (brand IN ('Toyota', 'Honda', 'Mazda')),
    model_name TEXT NOT NULL,
    sub_model TEXT NOT NULL,
    price INTEGER NOT NULL CHECK (price > 0),
    body_type TEXT NOT NULL,
    fuel_type TEXT NOT NULL,
    seats INTEGER NOT NULL DEFAULT 5 CHECK (seats > 0),
    highlights TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT ''
);

-- 4. saved_matches table
CREATE TABLE IF NOT EXISTS public.saved_matches (
    match_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
    car_id TEXT NOT NULL REFERENCES public.cars(car_id) ON DELETE CASCADE,
    calculated_down_payment INTEGER NOT NULL CHECK (calculated_down_payment >= 0),
    calculated_installment INTEGER NOT NULL CHECK (calculated_installment >= 0),
    installment_months INTEGER NOT NULL DEFAULT 72 CHECK (installment_months IN (60, 72, 84)),
    match_score INTEGER NOT NULL DEFAULT 0 CHECK (match_score BETWEEN 0 AND 100)
);

-- Indexes for query performance on foreign keys & filters
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_user_preferences_user_id ON public.user_preferences (user_id);
CREATE INDEX IF NOT EXISTS idx_cars_brand_price ON public.cars (brand, price);
CREATE INDEX IF NOT EXISTS idx_saved_matches_user_id ON public.saved_matches (user_id);
CREATE INDEX IF NOT EXISTS idx_saved_matches_car_id ON public.saved_matches (car_id);

-- Expose tables to Supabase Data API (anon & authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.users,
    public.user_preferences,
    public.cars,
    public.saved_matches
TO anon, authenticated;

-- Enable Row Level Security (RLS) on all tables in public schema
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_matches ENABLE ROW LEVEL SECURITY;

-- Policies for static Vercel client access (using anon publishable key).
-- Note: For production multi-tenant hardening, migrate user sign-in to Supabase Auth
-- and scope policies to `(select auth.uid()) = user_id::uuid`.

DROP POLICY IF EXISTS "cars_public_select" ON public.cars;
CREATE POLICY "cars_public_select" ON public.cars
    FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "cars_public_write" ON public.cars;
CREATE POLICY "cars_public_write" ON public.cars
    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "users_app_access" ON public.users;
CREATE POLICY "users_app_access" ON public.users
    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "user_preferences_app_access" ON public.user_preferences;
CREATE POLICY "user_preferences_app_access" ON public.user_preferences
    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "saved_matches_app_access" ON public.saved_matches;
CREATE POLICY "saved_matches_app_access" ON public.saved_matches
    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
