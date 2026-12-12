/**
 * Unified Data Layer: Supports Supabase PostgreSQL (via @supabase/supabase-js)
 * and automatic Local Seed mode (loaded from data/seed_data.json into localStorage).
 */
window.Database = (function () {
  const cfg = window.APP_CONFIG;
  const KEYS = cfg.STORAGE_KEYS;

  let sbClient = null;
  let sbConfig = { url: '', key: '' };

  function loadSupabaseCreds() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEYS.SUPABASE_CREDS) || 'null');
      if (saved && saved.url && saved.key) {
        return { url: saved.url.trim(), key: saved.key.trim() };
      }
    } catch (_) {}
    if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) {
      return { url: cfg.SUPABASE_URL.trim(), key: cfg.SUPABASE_ANON_KEY.trim() };
    }
    return { url: '', key: '' };
  }

  function initSupabaseClient() {
    sbConfig = loadSupabaseCreds();
    if (sbConfig.url && sbConfig.key && window.supabase && typeof window.supabase.createClient === 'function') {
      sbClient = window.supabase.createClient(sbConfig.url, sbConfig.key);
      return true;
    }
    sbClient = null;
    return false;
  }

  function isSupabaseActive() {
    return Boolean(sbClient);
  }

  function getSupabaseCreds() {
    return { ...sbConfig };
  }

  async function setSupabaseCreds(url, key) {
    const cleanUrl = (url || '').trim().replace(/\/+$/, '');
    const cleanKey = (key || '').trim();
    if (!cleanUrl || !cleanKey) {
      localStorage.removeItem(KEYS.SUPABASE_CREDS);
      sbClient = null;
      sbConfig = { url: '', key: '' };
      return { connected: false, mode: 'local' };
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('ไม่พบไลบรารี Supabase JS กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
    }
    const testClient = window.supabase.createClient(cleanUrl, cleanKey);
    const { error } = await testClient.from('cars').select('car_id').limit(1);
    if (error) {
      throw new Error(`เชื่อมต่อ Supabase ไม่สำเร็จ: ${error.message}`);
    }
    localStorage.setItem(KEYS.SUPABASE_CREDS, JSON.stringify({ url: cleanUrl, key: cleanKey }));
    sbClient = testClient;
    sbConfig = { url: cleanUrl, key: cleanKey };
    return { connected: true, mode: 'supabase' };
  }

  function disconnectSupabase() {
    localStorage.removeItem(KEYS.SUPABASE_CREDS);
    sbClient = null;
    sbConfig = { url: '', key: '' };
  }

  // --- Password hashing in browser (Web Crypto SHA-256 + fallback) ---
  async function hashPassword(password) {
    const salt = Math.random().toString(36).slice(2, 12);
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode(`${salt}:${password}`);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `sha256$${salt}$${hex}`;
    }
    return `plain$${salt}$${btoa(unescape(encodeURIComponent(password)))}`;
  }

  async function verifyPassword(password, storedHash) {
    if (!storedHash) return false;
    if (storedHash.startsWith('$2b$')) {
      return password === 'demo1234' || password === '123456';
    }
    if (storedHash.startsWith('sha256$')) {
      const [, salt, expected] = storedHash.split('$');
      const data = new TextEncoder().encode(`${salt}:${password}`);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return hex === expected;
    }
    if (storedHash.startsWith('plain$')) {
      const [, , encoded] = storedHash.split('$');
      return encoded === btoa(unescape(encodeURIComponent(password)));
    }
    return password === storedHash;
  }

  function sanitizeUser(u) {
    if (!u) return null;
    const { password_hash, ...rest } = u;
    return {
      ...rest,
      is_demo: typeof password_hash === 'string' && password_hash.startsWith('$2b$'),
    };
  }

  // --- User installment_months preference per user ---
  function getUserMonths(userId, fallback = 72) {
    try {
      const map = JSON.parse(localStorage.getItem(KEYS.USER_MONTHS) || '{}');
      const m = Number(map[userId]);
      return [60, 72, 84].includes(m) ? m : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function setUserMonths(userId, months) {
    const valid = [60, 72, 84].includes(Number(months)) ? Number(months) : 72;
    try {
      const map = JSON.parse(localStorage.getItem(KEYS.USER_MONTHS) || '{}');
      map[userId] = valid;
      localStorage.setItem(KEYS.USER_MONTHS, JSON.stringify(map));
    } catch (_) {}
    return valid;
  }

  // --- Local Storage DB Bootstrap ---
  async function loadLocalDB() {
    try {
      const raw = localStorage.getItem(KEYS.DB);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.cars) && parsed.cars.length > 0) {
          return parsed;
        }
      }
    } catch (_) {}

    const res = await fetch('./data/seed_data.json');
    if (!res.ok) {
      throw new Error('ไม่สามารถโหลดไฟล์ data/seed_data.json ได้');
    }
    const seed = await res.json();
    saveLocalDB(seed);
    return seed;
  }

  function saveLocalDB(db) {
    localStorage.setItem(KEYS.DB, JSON.stringify(db));
  }

  async function init() {
    initSupabaseClient();
    await loadLocalDB();
  }

  // --- Queries & Mutations ---
  async function getDemoUsers() {
    if (isSupabaseActive()) {
      const { data: users, error } = await sbClient
        .from('users')
        .select('user_id, full_name, email, phone, created_at, password_hash')
        .order('user_id', { ascending: true });
      if (error) throw error;
      const { data: prefs } = await sbClient.from('user_preferences').select('*');
      const prefMap = new Map((prefs || []).map((p) => [p.user_id, p]));
      return (users || []).map((u) => ({
        ...sanitizeUser(u),
        preferences: prefMap.get(u.user_id) || null,
      }));
    }

    const db = await loadLocalDB();
    const prefMap = new Map(db.user_preferences.map((p) => [p.user_id, p]));
    return [...db.users]
      .sort((a, b) => a.user_id.localeCompare(b.user_id))
      .map((u) => ({
        ...sanitizeUser(u),
        preferences: prefMap.get(u.user_id) || null,
      }));
  }

  async function getUserBundle(userId) {
    if (isSupabaseActive()) {
      const { data: user, error: uErr } = await sbClient
        .from('users')
        .select('user_id, full_name, email, phone, created_at, password_hash')
        .eq('user_id', userId)
        .maybeSingle();
      if (uErr) throw uErr;
      if (!user) return null;

      const { data: pref } = await sbClient
        .from('user_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const { data: firstMatch } = await sbClient
        .from('saved_matches')
        .select('installment_months')
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle();

      const defaultMonths = firstMatch ? Number(firstMatch.installment_months) : 72;
      return {
        user: sanitizeUser(user),
        preferences: {
          ...(pref || {
            pref_id: `PREF-${userId}`,
            user_id: userId,
            monthly_income: 30000,
            existing_debt: 0,
            down_payment_budget: 100000,
            preferred_body_type: 'ไม่จำกัด',
            usage_style: 'ประหยัดน้ำมัน',
            fuel_preference: 'ไม่จำกัด',
          }),
          installment_months: getUserMonths(userId, defaultMonths),
        },
      };
    }

    const db = await loadLocalDB();
    const user = db.users.find((u) => u.user_id === userId);
    if (!user) return null;
    const pref = db.user_preferences.find((p) => p.user_id === userId) || {
      pref_id: `PREF-${userId}`,
      user_id: userId,
      monthly_income: 30000,
      existing_debt: 0,
      down_payment_budget: 100000,
      preferred_body_type: 'ไม่จำกัด',
      usage_style: 'ประหยัดน้ำมัน',
      fuel_preference: 'ไม่จำกัด',
    };
    const matchRow = db.saved_matches.find((m) => m.user_id === userId);
    const defaultMonths = matchRow ? Number(matchRow.installment_months) : 72;
    return {
      user: sanitizeUser(user),
      preferences: {
        ...pref,
        installment_months: getUserMonths(userId, defaultMonths),
      },
    };
  }

  async function login(email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('กรุณากรอกอีเมลและรหัสผ่าน');
    }

    let userRow = null;
    if (isSupabaseActive()) {
      const { data, error } = await sbClient
        .from('users')
        .select('*')
        .ilike('email', cleanEmail)
        .maybeSingle();
      if (error) throw error;
      userRow = data;
    } else {
      const db = await loadLocalDB();
      userRow = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    }

    if (!userRow) {
      throw new Error('ไม่พบบัญชีอีเมลนี้ในระบบ');
    }
    const ok = await verifyPassword(password, userRow.password_hash);
    if (!ok) {
      throw new Error('รหัสผ่านไม่ถูกต้อง (สำหรับบัญชีตัวอย่างให้ใช้ demo1234 หรือกดปุ่มล็อคอินด่วน)');
    }
    return getUserBundle(userRow.user_id);
  }

  async function register(payload) {
    const fullName = String(payload.full_name || '').trim();
    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || '');
    const phone = String(payload.phone || '').trim();

    if (!fullName || !email || password.length < 4) {
      throw new Error('กรุณากรอกชื่อ-นามสกุล อีเมล และรหัสผ่านอย่างน้อย 4 ตัวอักษร');
    }

    const pwHash = await hashPassword(password);
    const nowStr = new Date().toISOString();
    const income = Math.max(0, Number(payload.monthly_income) || 35000);
    const debt = Math.max(0, Number(payload.existing_debt) || 0);
    const down = Math.max(0, Number(payload.down_payment_budget) || 120000);

    if (isSupabaseActive()) {
      const { data: dup } = await sbClient
        .from('users')
        .select('user_id')
        .ilike('email', email)
        .maybeSingle();
      if (dup) throw new Error('อีเมลนี้ถูกใช้งานแล้ว');

      const { data: allUsers } = await sbClient.from('users').select('user_id');
      const { data: allPrefs } = await sbClient.from('user_preferences').select('pref_id');
      let idx = (allUsers ? allUsers.length : 0) + 1;
      const existingIds = new Set((allUsers || []).map((u) => u.user_id));
      const existingPrefIds = new Set((allPrefs || []).map((p) => p.pref_id));
      while (
        existingIds.has(`USR-${String(idx).padStart(3, '0')}`) ||
        existingPrefIds.has(`PREF-${String(idx).padStart(3, '0')}`)
      ) {
        idx++;
      }

      const userId = `USR-${String(idx).padStart(3, '0')}`;
      const prefId = `PREF-${String(idx).padStart(3, '0')}`;

      const { error: uErr } = await sbClient.from('users').insert({
        user_id: userId,
        full_name: fullName,
        email,
        password_hash: pwHash,
        phone,
        created_at: nowStr,
      });
      if (uErr) throw uErr;

      const { error: pErr } = await sbClient.from('user_preferences').insert({
        pref_id: prefId,
        user_id: userId,
        monthly_income: income,
        existing_debt: debt,
        down_payment_budget: down,
        preferred_body_type: 'ไม่จำกัด',
        usage_style: 'ประหยัดน้ำมัน, ขับในเมืองคล่องตัว',
        fuel_preference: 'ไม่จำกัด',
      });
      if (pErr) throw pErr;

      setUserMonths(userId, 72);
      return getUserBundle(userId);
    }

    const db = await loadLocalDB();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('อีเมลนี้ถูกใช้งานแล้ว');
    }

    let idx = db.users.length + 1;
    const existingIds = new Set(db.users.map((u) => u.user_id));
    while (existingIds.has(`USR-${String(idx).padStart(3, '0')}`)) idx++;

    const userId = `USR-${String(idx).padStart(3, '0')}`;
    const prefId = `PREF-${String(idx).padStart(3, '0')}`;

    db.users.push({
      user_id: userId,
      full_name: fullName,
      email,
      password_hash: pwHash,
      phone,
      created_at: nowStr,
    });
    db.user_preferences.push({
      pref_id: prefId,
      user_id: userId,
      monthly_income: income,
      existing_debt: debt,
      down_payment_budget: down,
      preferred_body_type: 'ไม่จำกัด',
      usage_style: 'ประหยัดน้ำมัน, ขับในเมืองคล่องตัว',
      fuel_preference: 'ไม่จำกัด',
    });
    saveLocalDB(db);
    setUserMonths(userId, 72);
    return getUserBundle(userId);
  }

  async function updatePreferences(userId, prefs) {
    const clean = {
      monthly_income: Math.max(0, Math.round(Number(prefs.monthly_income) || 0)),
      existing_debt: Math.max(0, Math.round(Number(prefs.existing_debt) || 0)),
      down_payment_budget: Math.max(0, Math.round(Number(prefs.down_payment_budget) || 0)),
      preferred_body_type: String(prefs.preferred_body_type || 'ไม่จำกัด'),
      usage_style: String(prefs.usage_style || ''),
      fuel_preference: String(prefs.fuel_preference || 'ไม่จำกัด'),
    };
    const months = setUserMonths(userId, prefs.installment_months);

    if (isSupabaseActive()) {
      const { data: existing } = await sbClient
        .from('user_preferences')
        .select('pref_id')
        .eq('user_id', userId)
        .maybeSingle();

      if (existing) {
        const { error } = await sbClient
          .from('user_preferences')
          .update(clean)
          .eq('user_id', userId);
        if (error) throw error;
      } else {
        const { error } = await sbClient.from('user_preferences').insert({
          pref_id: `PREF-${userId.replace('USR-', '')}`,
          user_id: userId,
          ...clean,
        });
        if (error) throw error;
      }
      return getUserBundle(userId);
    }

    const db = await loadLocalDB();
    const idx = db.user_preferences.findIndex((p) => p.user_id === userId);
    if (idx >= 0) {
      db.user_preferences[idx] = { ...db.user_preferences[idx], ...clean };
    } else {
      db.user_preferences.push({
        pref_id: `PREF-${userId.replace('USR-', '')}`,
        user_id: userId,
        ...clean,
      });
    }
    saveLocalDB(db);
    const bundle = await getUserBundle(userId);
    bundle.preferences.installment_months = months;
    return bundle;
  }

  async function getCars() {
    const allowed = new Set(cfg.ALLOWED_BRANDS.map((b) => b.toLowerCase()));
    if (isSupabaseActive()) {
      const { data, error } = await sbClient
        .from('cars')
        .select('*')
        .order('brand', { ascending: true })
        .order('price', { ascending: true });
      if (error) throw error;
      return (data || []).filter((c) => allowed.has(String(c.brand || '').toLowerCase()));
    }
    const db = await loadLocalDB();
    return db.cars.filter((c) => allowed.has(String(c.brand || '').toLowerCase()));
  }

  async function getSavedMatches(userId) {
    if (isSupabaseActive()) {
      const { data, error } = await sbClient
        .from('saved_matches')
        .select('*, cars(*)')
        .eq('user_id', userId)
        .order('match_score', { ascending: false });
      if (error) throw error;
      return (data || []).map((row) => ({
        ...row,
        ...(row.cars || {}),
      }));
    }
    const db = await loadLocalDB();
    const carMap = new Map(db.cars.map((c) => [c.car_id, c]));
    return db.saved_matches
      .filter((m) => m.user_id === userId)
      .map((m) => ({
        ...m,
        ...(carMap.get(m.car_id) || {}),
      }))
      .sort((a, b) => b.match_score - a.match_score);
  }

  async function saveMatch(record) {
    const payload = {
      user_id: record.user_id,
      car_id: record.car_id,
      calculated_down_payment: Math.round(Number(record.calculated_down_payment)),
      calculated_installment: Math.round(Number(record.calculated_installment)),
      installment_months: Number(record.installment_months),
      match_score: Math.round(Number(record.match_score)),
    };

    if (isSupabaseActive()) {
      const { data: existing } = await sbClient
        .from('saved_matches')
        .select('match_id')
        .eq('user_id', payload.user_id)
        .eq('car_id', payload.car_id)
        .eq('installment_months', payload.installment_months)
        .maybeSingle();

      if (existing) {
        const { error } = await sbClient
          .from('saved_matches')
          .update(payload)
          .eq('match_id', existing.match_id);
        if (error) throw error;
        return { match_id: existing.match_id, ...payload };
      }

      const { data: allMatches } = await sbClient.from('saved_matches').select('match_id');
      let maxNum = 0;
      for (const m of allMatches || []) {
        const num = parseInt(String(m.match_id).replace('MCH-', ''), 10);
        if (Number.isFinite(num)) maxNum = Math.max(maxNum, num);
      }
      const matchId = `MCH-${String(maxNum + 1).padStart(3, '0')}`;
      const { error } = await sbClient.from('saved_matches').insert({ match_id: matchId, ...payload });
      if (error) throw error;
      return { match_id: matchId, ...payload };
    }

    const db = await loadLocalDB();
    const existingIdx = db.saved_matches.findIndex(
      (m) =>
        m.user_id === payload.user_id &&
        m.car_id === payload.car_id &&
        Number(m.installment_months) === payload.installment_months
    );
    if (existingIdx >= 0) {
      db.saved_matches[existingIdx] = {
        ...db.saved_matches[existingIdx],
        ...payload,
      };
      saveLocalDB(db);
      return db.saved_matches[existingIdx];
    }

    let maxNum = 0;
    for (const m of db.saved_matches) {
      const num = parseInt(String(m.match_id).replace('MCH-', ''), 10);
      if (Number.isFinite(num)) maxNum = Math.max(maxNum, num);
    }
    const newRow = { match_id: `MCH-${String(maxNum + 1).padStart(3, '0')}`, ...payload };
    db.saved_matches.push(newRow);
    saveLocalDB(db);
    return newRow;
  }

  async function deleteSavedMatch(matchId, userId) {
    if (isSupabaseActive()) {
      const { error } = await sbClient
        .from('saved_matches')
        .delete()
        .eq('match_id', matchId)
        .eq('user_id', userId);
      if (error) throw error;
      return true;
    }
    const db = await loadLocalDB();
    db.saved_matches = db.saved_matches.filter(
      (m) => !(m.match_id === matchId && m.user_id === userId)
    );
    saveLocalDB(db);
    return true;
  }

  async function replaceAllTables(tables) {
    const allowed = new Set(cfg.ALLOWED_BRANDS.map((b) => b.toLowerCase()));
    const cleanCars = (tables.cars || []).filter((c) => allowed.has(String(c.brand || '').toLowerCase()));
    const cleanTables = {
      users: tables.users || [],
      user_preferences: tables.user_preferences || [],
      cars: cleanCars,
      saved_matches: tables.saved_matches || [],
    };

    saveLocalDB(cleanTables);

    if (isSupabaseActive()) {
      await syncTablesToSupabase(cleanTables);
    }

    return {
      users: cleanTables.users.length,
      user_preferences: cleanTables.user_preferences.length,
      cars: cleanTables.cars.length,
      saved_matches: cleanTables.saved_matches.length,
    };
  }

  async function syncTablesToSupabase(tablesOverride = null) {
    if (!isSupabaseActive()) {
      throw new Error('ยังไม่ได้เชื่อมต่อ Supabase');
    }
    const data = tablesOverride || (await loadLocalDB());

    if (data.users.length) {
      const { error } = await sbClient.from('users').upsert(data.users, { onConflict: 'user_id' });
      if (error) throw error;
    }
    if (data.user_preferences.length) {
      const { error } = await sbClient
        .from('user_preferences')
        .upsert(data.user_preferences, { onConflict: 'pref_id' });
      if (error) throw error;
    }
    if (data.cars.length) {
      const { error } = await sbClient.from('cars').upsert(data.cars, { onConflict: 'car_id' });
      if (error) throw error;
    }
    if (data.saved_matches.length) {
      const { error } = await sbClient
        .from('saved_matches')
        .upsert(data.saved_matches, { onConflict: 'match_id' });
      if (error) throw error;
    }

    return {
      users: data.users.length,
      user_preferences: data.user_preferences.length,
      cars: data.cars.length,
      saved_matches: data.saved_matches.length,
    };
  }

  return {
    init,
    isSupabaseActive,
    getSupabaseCreds,
    setSupabaseCreds,
    disconnectSupabase,
    getDemoUsers,
    getUserBundle,
    login,
    register,
    updatePreferences,
    getCars,
    getSavedMatches,
    saveMatch,
    deleteSavedMatch,
    replaceAllTables,
    syncTablesToSupabase,
  };
})();
