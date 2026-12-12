/**
 * Main application state and event wiring for AutoMatch TH.
 */
(function () {
  const SESSION_KEY = window.APP_CONFIG.STORAGE_KEYS.SESSION;

  const state = {
    bundle: null, // { user, preferences }
    cars: [],
    evaluatedCars: [],
    savedMatches: [],
    compareIds: [],
    activeTab: 'dashboard',
    filters: {
      brand: 'ALL',
      body: 'ALL',
      status: 'ALL',
      search: '',
      sort: 'score_desc',
    },
  };

  function updateConnectionBadge() {
    const dot = document.getElementById('db-status-dot');
    const label = document.getElementById('db-status-label');
    if (window.Database.isSupabaseActive()) {
      dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
      label.textContent = 'Supabase Connected';
    } else {
      dot.className = 'w-2 h-2 rounded-full bg-amber-400';
      label.textContent = 'Local Seed';
    }
  }

  function saveSessionUserId(userId) {
    if (userId) {
      localStorage.setItem(SESSION_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  function getSessionUserId() {
    return localStorage.getItem(SESSION_KEY);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    ['dashboard', 'profile', 'saved'].forEach((t) => {
      const section = document.getElementById(`tab-${t}`);
      if (section) section.classList.toggle('hidden', t !== tabName);
    });
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    const compareBar = document.getElementById('compare-bar');
    if (compareBar) {
      compareBar.classList.toggle('hidden', tabName !== 'dashboard' || state.compareIds.length === 0);
    }
    if (tabName === 'profile' && state.bundle) {
      populateProfileForm();
    }
  }

  function populateProfileForm() {
    const p = state.bundle.preferences;
    document.getElementById('pref-income').value = p.monthly_income;
    document.getElementById('pref-debt').value = p.existing_debt;
    document.getElementById('pref-down').value = p.down_payment_budget;
    document.getElementById('pref-months').value = String(p.installment_months || 72);
    document.getElementById('pref-body').value = p.preferred_body_type || 'ไม่จำกัด';
    document.getElementById('pref-fuel').value = p.fuel_preference || 'ไม่จำกัด';
    document.getElementById('pref-usage').value = p.usage_style || '';
    syncStyleChipsFromInput();
    updateProfileLiveMax();
  }

  function syncStyleChipsFromInput() {
    const val = document.getElementById('pref-usage').value || '';
    document.querySelectorAll('.style-chip').forEach((chip) => {
      chip.classList.toggle('active', val.includes(chip.dataset.style));
    });
  }

  function updateProfileLiveMax() {
    const income = Number(document.getElementById('pref-income').value || 0);
    const debt = Number(document.getElementById('pref-debt').value || 0);
    const maxRec = window.MatchingEngine.calcMaxInstallment(income, debt);
    document.getElementById('profile-live-max').textContent =
      maxRec > 0 ? `฿${window.UI.formatTHB(maxRec)} / เดือน` : '฿0 / เดือน';
  }

  function applyFiltersAndRenderCars() {
    if (!state.bundle) return;
    const { brand, body, status, search, sort } = state.filters;
    const q = search.trim().toLowerCase();

    let list = [...state.evaluatedCars];
    if (brand !== 'ALL') {
      list = list.filter((c) => c.brand === brand);
    }
    if (body !== 'ALL') {
      list = list.filter((c) => c.body_type === body);
    }
    if (status !== 'ALL') {
      list = list.filter((c) => c.status.key === status);
    }
    if (q) {
      list = list.filter((c) =>
        `${c.brand} ${c.model_name} ${c.sub_model} ${c.body_type} ${c.highlights}`
          .toLowerCase()
          .includes(q)
      );
    }

    if (sort === 'installment_asc') {
      list.sort((a, b) => a.finance.monthlyInstallment - b.finance.monthlyInstallment);
    } else if (sort === 'price_asc') {
      list.sort((a, b) => a.price - b.price);
    } else if (sort === 'price_desc') {
      list.sort((a, b) => b.price - a.price);
    } else {
      list.sort((a, b) => b.matchScore - a.matchScore || a.finance.monthlyInstallment - b.finance.monthlyInstallment);
    }

    window.UI.renderCarCards(list, state, {
      onSave: handleSaveMatch,
      onToggleCompare: handleToggleCompare,
      onOpenQuote: (car) => window.UI.openQuoteModal(car, state.bundle.user),
    });

    const selectedCars = state.compareIds
      .map((id) => state.evaluatedCars.find((c) => c.car_id === id))
      .filter(Boolean);
    window.UI.renderCompareBar(
      selectedCars,
      (id) => {
        state.compareIds = state.compareIds.filter((x) => x !== id);
        applyFiltersAndRenderCars();
      },
      () => {
        state.compareIds = [];
        applyFiltersAndRenderCars();
      },
      () => window.UI.openCompareModal(selectedCars)
    );
  }

  function recomputeAndRenderAll() {
    if (!state.bundle) return;
    state.evaluatedCars = window.MatchingEngine.evaluateCars(state.cars, state.bundle.preferences);
    window.UI.renderDashboardKPIs(state.bundle, state.evaluatedCars);
    applyFiltersAndRenderCars();
    window.UI.renderSavedMatches(state.savedMatches, state.bundle.preferences, handleDeleteSavedMatch);
  }

  async function enterWorkspace(bundle) {
    state.bundle = bundle;
    saveSessionUserId(bundle.user.user_id);

    document.getElementById('auth-section').classList.add('hidden');
    document.getElementById('app-section').classList.remove('hidden');
    document.getElementById('desktop-nav-wrap').classList.remove('hidden');
    document.getElementById('mobile-nav-wrap').classList.remove('hidden');
    document.getElementById('user-header-area').classList.remove('hidden');
    document.getElementById('user-header-area').classList.add('flex');

    document.getElementById('header-user-name').textContent = bundle.user.full_name;
    document.getElementById('header-user-id').textContent = bundle.user.user_id;

    state.cars = await window.Database.getCars();
    state.savedMatches = await window.Database.getSavedMatches(bundle.user.user_id);
    recomputeAndRenderAll();
    switchTab(state.activeTab || 'dashboard');
  }

  function leaveWorkspace() {
    state.bundle = null;
    state.compareIds = [];
    saveSessionUserId(null);

    document.getElementById('auth-section').classList.remove('hidden');
    document.getElementById('app-section').classList.add('hidden');
    document.getElementById('desktop-nav-wrap').classList.add('hidden');
    document.getElementById('mobile-nav-wrap').classList.add('hidden');
    document.getElementById('user-header-area').classList.add('hidden');
    document.getElementById('user-header-area').classList.remove('flex');
    document.getElementById('compare-bar').classList.add('hidden');
  }

  async function handleQuickLogin(userId) {
    try {
      const bundle = await window.Database.getUserBundle(userId);
      if (!bundle) {
        window.UI.showToast(`ไม่พบบัญชี ${userId}`, 'error');
        return;
      }
      await enterWorkspace(bundle);
      window.UI.showToast(`เข้าสู่ระบบด้วย ${bundle.user.user_id} (${bundle.user.full_name})`, 'success');
    } catch (err) {
      window.UI.showToast(err.message, 'error');
    }
  }

  async function handleSaveMatch(car) {
    try {
      await window.Database.saveMatch({
        user_id: state.bundle.user.user_id,
        car_id: car.car_id,
        calculated_down_payment: car.finance.downPaymentUsed,
        calculated_installment: car.finance.monthlyInstallment,
        installment_months: car.finance.months,
        match_score: car.matchScore,
      });
      state.savedMatches = await window.Database.getSavedMatches(state.bundle.user.user_id);
      recomputeAndRenderAll();
      window.UI.showToast(`บันทึก ${car.brand} ${car.model_name} ลงรายการที่บันทึกแล้ว`, 'success');
    } catch (err) {
      window.UI.showToast(err.message, 'error');
    }
  }

  async function handleDeleteSavedMatch(matchId) {
    try {
      await window.Database.deleteSavedMatch(matchId, state.bundle.user.user_id);
      state.savedMatches = await window.Database.getSavedMatches(state.bundle.user.user_id);
      recomputeAndRenderAll();
      window.UI.showToast(`ลบรายการ ${matchId} เรียบร้อย`, 'info');
    } catch (err) {
      window.UI.showToast(err.message, 'error');
    }
  }

  function handleToggleCompare(car) {
    if (state.compareIds.includes(car.car_id)) {
      state.compareIds = state.compareIds.filter((id) => id !== car.car_id);
    } else {
      if (state.compareIds.length >= 3) {
        window.UI.showToast('เปรียบเทียบรถได้สูงสุด 3 คันพร้อมกัน', 'error');
        return;
      }
      state.compareIds.push(car.car_id);
    }
    applyFiltersAndRenderCars();
  }

  async function refreshDemoUsers() {
    try {
      const demos = await window.Database.getDemoUsers();
      window.UI.renderDemoUsers(demos, handleQuickLogin);
    } catch (err) {
      window.UI.showToast(`โหลดบัญชีตัวอย่างไม่สำเร็จ: ${err.message}`, 'error');
    }
  }

  function bindEvents() {
    // Auth mode tabs
    const loginTab = document.getElementById('auth-tab-login');
    const regTab = document.getElementById('auth-tab-register');
    const loginForm = document.getElementById('login-form');
    const regForm = document.getElementById('register-form');

    loginTab.addEventListener('click', () => {
      loginTab.classList.add('active');
      regTab.classList.remove('active');
      loginForm.classList.remove('hidden');
      regForm.classList.add('hidden');
    });

    regTab.addEventListener('click', () => {
      regTab.classList.add('active');
      loginTab.classList.remove('active');
      regForm.classList.remove('hidden');
      loginForm.classList.add('hidden');
    });

    document.getElementById('btn-quick-usr001').addEventListener('click', () => handleQuickLogin('USR-001'));

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('login-error');
      errEl.classList.add('hidden');
      try {
        const email = document.getElementById('login-email').value;
        const pw = document.getElementById('login-password').value;
        const bundle = await window.Database.login(email, pw);
        await enterWorkspace(bundle);
        window.UI.showToast(`ยินดีต้อนรับ ${bundle.user.full_name}`, 'success');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });

    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('register-error');
      errEl.classList.add('hidden');
      try {
        const bundle = await window.Database.register({
          full_name: document.getElementById('reg-name').value,
          phone: document.getElementById('reg-phone').value,
          email: document.getElementById('reg-email').value,
          password: document.getElementById('reg-password').value,
          monthly_income: document.getElementById('reg-income').value,
          existing_debt: document.getElementById('reg-debt').value,
          down_payment_budget: document.getElementById('reg-down').value,
        });
        await refreshDemoUsers();
        await enterWorkspace(bundle);
        window.UI.showToast(`สมัครสมาชิกสำเร็จ (${bundle.user.user_id})`, 'success');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });

    document.getElementById('btn-logout').addEventListener('click', () => {
      leaveWorkspace();
      window.UI.showToast('ออกจากระบบแล้ว', 'info');
    });

    // Navigation tabs
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.getElementById('btn-goto-profile').addEventListener('click', () => switchTab('profile'));
    document.getElementById('btn-cancel-profile').addEventListener('click', () => switchTab('dashboard'));

    // Quick installment months switcher
    document.querySelectorAll('.quick-months-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!state.bundle) return;
        const newMonths = Number(btn.dataset.months);
        const updated = await window.Database.updatePreferences(state.bundle.user.user_id, {
          ...state.bundle.preferences,
          installment_months: newMonths,
        });
        state.bundle = updated;
        recomputeAndRenderAll();
        window.UI.showToast(`คำนวณค่างวดใหม่ที่ ${newMonths} เดือนแล้ว`, 'info');
      });
    });

    // Dashboard Filters
    document.querySelectorAll('.brand-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.brand-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        state.filters.brand = pill.dataset.brand;
        applyFiltersAndRenderCars();
      });
    });

    document.getElementById('filter-search').addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      applyFiltersAndRenderCars();
    });
    document.getElementById('filter-body').addEventListener('change', (e) => {
      state.filters.body = e.target.value;
      applyFiltersAndRenderCars();
    });
    document.getElementById('filter-status').addEventListener('change', (e) => {
      state.filters.status = e.target.value;
      applyFiltersAndRenderCars();
    });
    document.getElementById('filter-sort').addEventListener('change', (e) => {
      state.filters.sort = e.target.value;
      applyFiltersAndRenderCars();
    });

    // Profile form & usage chips
    document.getElementById('pref-income').addEventListener('input', updateProfileLiveMax);
    document.getElementById('pref-debt').addEventListener('input', updateProfileLiveMax);
    document.getElementById('pref-usage').addEventListener('input', syncStyleChipsFromInput);

    document.querySelectorAll('.style-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const input = document.getElementById('pref-usage');
        const current = input.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const label = chip.dataset.style;
        const idx = current.indexOf(label);
        if (idx >= 0) {
          current.splice(idx, 1);
        } else {
          current.push(label);
        }
        input.value = current.join(', ');
        syncStyleChipsFromInput();
      });
    });

    document.getElementById('preferences-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const updated = await window.Database.updatePreferences(state.bundle.user.user_id, {
          monthly_income: document.getElementById('pref-income').value,
          existing_debt: document.getElementById('pref-debt').value,
          down_payment_budget: document.getElementById('pref-down').value,
          installment_months: document.getElementById('pref-months').value,
          preferred_body_type: document.getElementById('pref-body').value,
          fuel_preference: document.getElementById('pref-fuel').value,
          usage_style: document.getElementById('pref-usage').value,
        });
        state.bundle = updated;
        recomputeAndRenderAll();
        switchTab('dashboard');
        window.UI.showToast('อัปเดตโปรไฟล์และคำนวณการจับคู่ใหม่เรียบร้อย', 'success');
      } catch (err) {
        window.UI.showToast(err.message, 'error');
      }
    });

    // Export saved matches to Excel
    document.getElementById('btn-export-xlsx').addEventListener('click', () => {
      try {
        const fileName = window.ExcelHelper.exportSavedMatches(
          state.savedMatches,
          state.bundle ? state.bundle.user : null
        );
        window.UI.showToast(`ส่งออกไฟล์ ${fileName} เรียบร้อย`, 'success');
      } catch (err) {
        window.UI.showToast(err.message, 'error');
      }
    });

    // Import .xlsx file
    const fileInput = document.getElementById('xlsx-file-input');
    document.getElementById('btn-import-xlsx').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        const tables = window.ExcelHelper.parseWorkbookBuffer(buf);
        const counts = await window.Database.replaceAllTables(tables);
        await refreshDemoUsers();

        if (state.bundle) {
          const refreshed = await window.Database.getUserBundle(state.bundle.user.user_id);
          if (refreshed) {
            await enterWorkspace(refreshed);
          } else {
            leaveWorkspace();
          }
        }
        window.UI.showToast(
          `นำเข้า Excel สำเร็จ (รถ ${counts.cars} รุ่น, สมาชิก ${counts.users} คน)`,
          'success'
        );
      } catch (err) {
        window.UI.showToast(err.message, 'error');
      } finally {
        fileInput.value = '';
      }
    });

    // Quote modal submit
    document.getElementById('quote-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const modal = document.getElementById('quote-modal');
      const car = state.evaluatedCars.find((c) => c.car_id === modal.dataset.carId);
      const reqType = document.getElementById('quote-type').value;
      const reqDate = document.getElementById('quote-date').value;
      const reqName = document.getElementById('quote-name').value;
      const reqPhone = document.getElementById('quote-phone').value;
      const reqBranch = document.getElementById('quote-branch').value;
      const refNo = `QT-${Date.now().toString().slice(-6)}`;

      try {
        const quotes = JSON.parse(localStorage.getItem(window.APP_CONFIG.STORAGE_KEYS.QUOTES) || '[]');
        quotes.push({
          refNo,
          car_id: car ? car.car_id : '',
          reqType,
          reqDate,
          reqName,
          reqPhone,
          reqBranch,
          createdAt: new Date().toISOString(),
        });
        localStorage.setItem(window.APP_CONFIG.STORAGE_KEYS.QUOTES, JSON.stringify(quotes));
      } catch (_) {}

      const confirmBox = document.getElementById('quote-confirmation');
      confirmBox.innerHTML = `
        <div class="font-bold text-emerald-800">✓ ส่งคำขอเรียบร้อย (เลขที่อ้างอิง ${refNo})</div>
        <div>รุ่นรถ: ${car ? `${car.brand} ${car.model_name} ${car.sub_model}` : ''}</div>
        <div>ประเภท: ${reqType} • วันที่สะดวก: ${reqDate}</div>
        <div>โชว์รูม: ${reqBranch} • ติดต่อ: ${reqName} (${reqPhone})</div>
      `;
      confirmBox.classList.remove('hidden');
      document.getElementById('quote-submit-btn').classList.add('hidden');
      window.UI.showToast(`บันทึกคำขอ ${refNo} สำเร็จ`, 'success');
    });

    // Supabase settings modal
    document.getElementById('btn-supabase-settings').addEventListener('click', () => {
      const creds = window.Database.getSupabaseCreds();
      document.getElementById('sb-url-input').value = creds.url || '';
      document.getElementById('sb-key-input').value = creds.key || '';
      document.getElementById('sb-test-result').classList.add('hidden');
      document.getElementById('supabase-modal').classList.remove('hidden');
    });

    document.getElementById('supabase-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const resBox = document.getElementById('sb-test-result');
      resBox.classList.remove('hidden');
      resBox.className = 'text-xs rounded-xl p-3 bg-slate-100 text-slate-700';
      resBox.textContent = 'กำลังทดสอบการเชื่อมต่อ Supabase...';

      try {
        const url = document.getElementById('sb-url-input').value;
        const key = document.getElementById('sb-key-input').value;
        await window.Database.setSupabaseCreds(url, key);
        updateConnectionBadge();
        resBox.className = 'text-xs rounded-xl p-3 bg-emerald-50 text-emerald-800 border border-emerald-200';
        resBox.textContent = '✓ เชื่อมต่อ Supabase สำเร็จแล้ว! ข้อมูลทั้งหมดจะดึงและบันทึกตรงสู่ Supabase';
        await refreshDemoUsers();
        if (state.bundle) {
          const refreshed = await window.Database.getUserBundle(state.bundle.user.user_id);
          if (refreshed) await enterWorkspace(refreshed);
        }
      } catch (err) {
        resBox.className = 'text-xs rounded-xl p-3 bg-rose-50 text-rose-700 border border-rose-200';
        resBox.textContent = err.message;
      }
    });

    document.getElementById('btn-sb-disconnect').addEventListener('click', async () => {
      window.Database.disconnectSupabase();
      updateConnectionBadge();
      document.getElementById('sb-url-input').value = '';
      document.getElementById('sb-key-input').value = '';
      const resBox = document.getElementById('sb-test-result');
      resBox.className = 'text-xs rounded-xl p-3 bg-amber-50 text-amber-800 border border-amber-200';
      resBox.textContent = 'สลับกลับมาใช้โหมด Local Seed เรียบร้อยแล้ว';
      resBox.classList.remove('hidden');
      await refreshDemoUsers();
      if (state.bundle) {
        const refreshed = await window.Database.getUserBundle(state.bundle.user.user_id);
        if (refreshed) await enterWorkspace(refreshed);
      }
    });

    document.getElementById('btn-sb-seed').addEventListener('click', async () => {
      const resBox = document.getElementById('sb-test-result');
      resBox.classList.remove('hidden');
      try {
        const counts = await window.Database.syncTablesToSupabase();
        resBox.className = 'text-xs rounded-xl p-3 bg-emerald-50 text-emerald-800 border border-emerald-200';
        resBox.textContent = `✓ อัปโหลดข้อมูลขึ้น Supabase สำเร็จ: รถ ${counts.cars} รุ่น, สมาชิก ${counts.users} คน, โปรไฟล์ ${counts.user_preferences}, รายการบันทึก ${counts.saved_matches}`;
        await refreshDemoUsers();
      } catch (err) {
        resBox.className = 'text-xs rounded-xl p-3 bg-rose-50 text-rose-700 border border-rose-200';
        resBox.textContent = err.message;
      }
    });

    // Modal close buttons
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeModal).classList.add('hidden');
      });
    });
  }

  async function bootstrap() {
    try {
      await window.Database.init();
      updateConnectionBadge();
      bindEvents();
      await refreshDemoUsers();

      const savedUserId = getSessionUserId();
      if (savedUserId) {
        const bundle = await window.Database.getUserBundle(savedUserId);
        if (bundle) {
          await enterWorkspace(bundle);
        }
      }
    } catch (err) {
      window.UI.showToast(`เกิดข้อผิดพลาดในการเริ่มต้นระบบ: ${err.message}`, 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
