/**
 * Minimal, calm UI renderer for AutoMatch TH.
 */
window.UI = (function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTHB(num) {
    return new Intl.NumberFormat('th-TH').format(Math.round(Number(num) || 0));
  }

  function fallbackCarSvg(brand, model) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" width="400" height="220">
      <rect width="400" height="220" fill="#f4f4f2"/>
      <path d="M72 142 L95 102 Q105 88 128 86 L248 86 Q274 86 294 106 L328 134 Q336 140 336 150 L336 160 L64 160 L64 150 Z" fill="#d4d4d8"/>
      <circle cx="122" cy="160" r="22" fill="#3f3f46"/><circle cx="122" cy="160" r="10" fill="#a1a1aa"/>
      <circle cx="282" cy="160" r="22" fill="#3f3f46"/><circle cx="282" cy="160" r="10" fill="#a1a1aa"/>
      <text x="200" y="54" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="600" fill="#52525b">${esc(brand)} ${esc(model)}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      success: 'bg-zinc-900 border-zinc-800 text-white',
      error: 'bg-rose-900 border-rose-800 text-white',
      info: 'bg-white border-zinc-200 text-zinc-900',
    };
    const toast = document.createElement('div');
    toast.className = `pointer-events-auto rounded-xl border px-4 py-3 shadow-md text-xs sm:text-sm font-medium transition-all duration-300 ${colors[type] || colors.info}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-6px)';
      setTimeout(() => toast.remove(), 300);
    }, 3400);
  }

  function renderDemoUsers(demoUsers, onQuickLogin) {
    const list = document.getElementById('demo-users-list');
    if (!list) return;
    list.innerHTML = '';

    for (const u of demoUsers) {
      const p = u.preferences || {};
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'text-left p-2.5 rounded-xl bg-[#f7f7f5] hover:bg-zinc-100 border border-zinc-200/80 transition flex items-center justify-between gap-2 cursor-pointer group';
      btn.innerHTML = `
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="px-1.5 py-0.5 rounded bg-zinc-200/80 text-zinc-700 text-[10px] font-semibold">${esc(u.user_id)}</span>
            <span class="text-xs font-medium text-zinc-900 truncate">${esc(u.full_name)}</span>
          </div>
          <div class="text-[11px] text-zinc-500 truncate mt-0.5">
            ฿${formatTHB(p.monthly_income || 0)} · ${esc(p.preferred_body_type || '-')}
          </div>
        </div>
        <span class="text-xs text-zinc-400 group-hover:text-zinc-900 shrink-0">→</span>
      `;
      btn.addEventListener('click', () => onQuickLogin(u.user_id));
      list.appendChild(btn);
    }
  }

  function renderDashboardKPIs(bundle, evaluatedCars) {
    const { user, preferences } = bundle;
    const maxRec = window.MatchingEngine.calcMaxInstallment(
      preferences.monthly_income,
      preferences.existing_debt
    );
    const affordable = evaluatedCars.filter((c) => c.status.key !== 'over').length;

    document.getElementById('dash-user-badge').textContent = `${user.user_id} · ${user.full_name}`;
    document.getElementById('dash-pref-summary').textContent =
      `${preferences.preferred_body_type || 'ไม่จำกัด'} · ${preferences.fuel_preference || 'ไม่จำกัด'} · ${preferences.usage_style || '-'}`;
    document.getElementById('kpi-income-debt').textContent =
      `฿${formatTHB(preferences.monthly_income)} / ฿${formatTHB(preferences.existing_debt)}`;
    document.getElementById('kpi-max-installment').textContent =
      maxRec > 0 ? `฿${formatTHB(maxRec)} / ด.` : '฿0 (หนี้เต็มเพดาน)';
    document.getElementById('kpi-down-months').textContent =
      `ดาวน์ ฿${formatTHB(preferences.down_payment_budget)} · ${preferences.installment_months} ด.`;
    document.getElementById('kpi-affordable-count').textContent = `${affordable} รุ่น`;
    document.getElementById('kpi-total-cars').textContent = `จากทั้งหมด ${evaluatedCars.length} รุ่น`;

    document.querySelectorAll('.quick-months-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.months) === Number(preferences.installment_months));
    });
  }

  function renderCarCards(cars, state, handlers) {
    const grid = document.getElementById('cars-grid');
    const countText = document.getElementById('results-count-text');
    if (!grid) return;

    countText.textContent = `กำลังแสดง ${cars.length} รุ่น`;

    if (cars.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-zinc-200 p-10 text-center space-y-1.5">
          <h3 class="text-base font-semibold text-zinc-800">ไม่พบรถยนต์ที่ตรงกับตัวกรอง</h3>
          <p class="text-xs text-zinc-500">ลองล้างตัวกรองหรือปรับคำค้นหาใหม่อีกครั้ง</p>
        </div>
      `;
      return;
    }

    const savedCarIds = new Set(
      (state.savedMatches || [])
        .filter((m) => Number(m.installment_months) === Number(state.bundle.preferences.installment_months))
        .map((m) => m.car_id)
    );
    const compareIds = new Set(state.compareIds || []);

    grid.innerHTML = '';
    for (const car of cars) {
      const isSaved = savedCarIds.has(car.car_id);
      const isCompared = compareIds.has(car.car_id);
      const fallbackSrc = fallbackCarSvg(car.brand, car.model_name);

      const card = document.createElement('article');
      card.className = 'car-card bg-white rounded-2xl border border-zinc-200 overflow-hidden flex flex-col';

      card.innerHTML = `
        <div class="car-image-stage relative h-44 px-5 pt-5 pb-3 flex items-center justify-center overflow-hidden">
          <img src="${esc(car.image_url || fallbackSrc)}" alt="${esc(car.brand)} ${esc(car.model_name)}"
            loading="lazy"
            class="max-h-32 w-auto object-contain" />
          <div class="absolute top-3 left-3 flex items-center gap-1.5">
            <span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-zinc-800 border border-zinc-200/80">${esc(car.brand)}</span>
            <span class="px-2 py-0.5 rounded-md text-[11px] text-zinc-500 bg-white/80 border border-zinc-200/60">${esc(car.seats)} ที่นั่ง</span>
          </div>
          <div class="absolute top-3 right-3 bg-white/95 text-zinc-900 px-2.5 py-1 rounded-lg border border-zinc-200/80 text-xs font-semibold">
            Match ${car.matchScore}%
          </div>
        </div>

        <div class="p-5 flex-1 flex flex-col justify-between gap-4">
          <div class="space-y-3">
            <div>
              <h3 class="font-semibold text-base text-zinc-900 leading-snug">${esc(car.brand)} ${esc(car.model_name)}</h3>
              <p class="text-xs text-zinc-500 mt-0.5">${esc(car.sub_model)}</p>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600">
              <span class="px-2 py-0.5 rounded-md bg-[#f7f7f5] border border-zinc-200/70">${esc(car.body_type)}</span>
              <span class="px-2 py-0.5 rounded-md bg-[#f7f7f5] border border-zinc-200/70">${esc(car.fuel_type)}</span>
            </div>

            <!-- Financial Status Pill -->
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${car.status.badgeClass}">
              <span class="w-1.5 h-1.5 rounded-full ${car.status.dotClass}"></span>
              <span>${esc(car.status.label)}</span>
            </div>

            <!-- Clean Price & Installment Row -->
            <div class="pt-3 border-t border-zinc-100 grid grid-cols-2 gap-3">
              <div>
                <div class="text-[11px] text-zinc-400">ราคารถ</div>
                <div class="text-sm font-semibold text-zinc-900">฿${formatTHB(car.price)}</div>
                <div class="text-[11px] text-zinc-400">ดาวน์ ฿${formatTHB(car.finance.downPaymentUsed)}</div>
              </div>
              <div class="text-right">
                <div class="text-[11px] text-zinc-400">ค่างวด / เดือน (${car.finance.months} ด.)</div>
                <div class="text-base font-semibold text-zinc-900">฿${formatTHB(car.finance.monthlyInstallment)}</div>
                <div class="text-[11px] text-zinc-400">${car.status.carRatioPct}% ของเงินเดือน</div>
              </div>
            </div>

            <p class="text-xs text-zinc-500 leading-relaxed line-clamp-2" title="${esc(car.highlights)}">
              ${esc(car.highlights)}
            </p>
          </div>

          <!-- Actions -->
          <div class="space-y-2 pt-3 border-t border-zinc-100">
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-action="save" data-car-id="${esc(car.car_id)}"
                class="py-2 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  isSaved
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-900'
                }">
                ${isSaved ? '✓ บันทึกแล้ว' : 'บันทึกผลจับคู่'}
              </button>
              <button type="button" data-action="compare" data-car-id="${esc(car.car_id)}"
                class="py-2 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  isCompared
                    ? 'bg-zinc-100 text-zinc-900 border-zinc-400'
                    : 'bg-white hover:bg-zinc-50 text-zinc-700 border-zinc-200'
                }">
                ${isCompared ? '✓ เปรียบเทียบอยู่' : '+ เปรียบเทียบ'}
              </button>
            </div>
            <button type="button" data-action="quote" data-car-id="${esc(car.car_id)}"
              class="w-full py-2 px-3 rounded-xl text-xs font-medium bg-[#f7f7f5] hover:bg-zinc-100 text-zinc-700 border border-zinc-200/80 transition cursor-pointer">
              ขอใบเสนอราคา / นัดทดลองขับ
            </button>
          </div>
        </div>
      `;

      const img = card.querySelector('img');
      img.addEventListener('error', () => {
        if (img.src !== fallbackSrc) img.src = fallbackSrc;
      });

      card.querySelector('[data-action="save"]').addEventListener('click', () => handlers.onSave(car));
      card.querySelector('[data-action="compare"]').addEventListener('click', () => handlers.onToggleCompare(car));
      card.querySelector('[data-action="quote"]').addEventListener('click', () => handlers.onOpenQuote(car));

      grid.appendChild(card);
    }
  }

  function renderCompareBar(selectedCars, onRemove, onClear, onOpen) {
    const bar = document.getElementById('compare-bar');
    const countEl = document.getElementById('compare-count');
    const pillsEl = document.getElementById('compare-pills');
    if (!bar) return;

    if (!selectedCars.length) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    countEl.textContent = String(selectedCars.length);
    pillsEl.innerHTML = '';

    for (const car of selectedCars) {
      const pill = document.createElement('span');
      pill.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 border border-zinc-200 text-xs text-zinc-800';
      pill.innerHTML = `
        <span>${esc(car.brand)} ${esc(car.model_name)}</span>
        <button type="button" class="text-zinc-400 hover:text-zinc-900 cursor-pointer">✕</button>
      `;
      pill.querySelector('button').addEventListener('click', () => onRemove(car.car_id));
      pillsEl.appendChild(pill);
    }

    document.getElementById('btn-clear-compare').onclick = onClear;
    document.getElementById('btn-open-compare').onclick = onOpen;
  }

  function openCompareModal(selectedCars) {
    const modal = document.getElementById('compare-modal');
    const body = document.getElementById('compare-modal-body');
    if (!modal || !body) return;

    const cols = selectedCars.length;
    const rows = [
      {
        label: 'รถยนต์',
        render: (c) => `
          <div class="space-y-2 text-center">
            <img src="${esc(c.image_url || fallbackCarSvg(c.brand, c.model_name))}"
              onerror="this.src='${fallbackCarSvg(c.brand, c.model_name)}'"
              class="h-24 mx-auto object-contain" />
            <div class="font-semibold text-zinc-900">${esc(c.brand)} ${esc(c.model_name)}</div>
            <div class="text-xs text-zinc-500">${esc(c.sub_model)}</div>
          </div>
        `,
      },
      {
        label: 'คะแนนจับคู่ (Match Score)',
        render: (c) => `<span class="inline-block px-3 py-1 rounded-lg bg-zinc-100 text-zinc-900 font-semibold text-sm">${c.matchScore}%</span>`,
      },
      {
        label: 'สถานะการเงิน',
        render: (c) => `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${c.status.badgeClass}"><span class="w-1.5 h-1.5 rounded-full ${c.status.dotClass}"></span>${esc(c.status.label)}</span>`,
      },
      {
        label: 'ราคารถยนต์',
        render: (c) => `<span class="font-semibold text-zinc-900">฿${formatTHB(c.price)}</span>`,
      },
      {
        label: 'งบเงินดาวน์ที่ใช้คำนวณ',
        render: (c) => `฿${formatTHB(c.finance.downPaymentUsed)}`,
      },
      {
        label: 'ค่างวดต่อเดือน',
        render: (c) => `<span class="font-semibold text-base text-zinc-900">฿${formatTHB(c.finance.monthlyInstallment)} / ด.</span> <span class="text-[11px] text-zinc-500">(${c.finance.months} งวด)</span>`,
      },
      {
        label: 'ดอกเบี้ยรวมโดยประมาณ (2.75%/ปี)',
        render: (c) => `฿${formatTHB(c.finance.totalInterest)}`,
      },
      {
        label: 'ยอดชำระรวมตลอดสัญญา',
        render: (c) => `฿${formatTHB(c.finance.totalPayable)}`,
      },
      {
        label: 'ประเภทตัวถัง / ที่นั่ง',
        render: (c) => `${esc(c.body_type)} (${esc(c.seats)} ที่นั่ง)`,
      },
      {
        label: 'ระบบเชื้อเพลิง',
        render: (c) => esc(c.fuel_type),
      },
      {
        label: 'จุดเด่นรุ่นรถ',
        render: (c) => `<p class="text-xs text-zinc-600 text-left leading-relaxed">${esc(c.highlights)}</p>`,
      },
    ];

    body.innerHTML = `
      <table class="w-full border-collapse text-xs sm:text-sm min-w-[600px]">
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr class="border-b border-zinc-100">
              <th class="text-left py-3 px-3 bg-[#f7f7f5] font-medium text-zinc-700 w-44 align-top">${esc(r.label)}</th>
              ${selectedCars
                .map(
                  (c) => `<td class="py-3 px-3 text-center align-top" style="width:${Math.floor(75 / cols)}%">${r.render(c)}</td>`
                )
                .join('')}
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;

    modal.classList.remove('hidden');
  }

  function openQuoteModal(car, user) {
    const modal = document.getElementById('quote-modal');
    const subtitle = document.getElementById('quote-car-subtitle');
    const summaryBox = document.getElementById('quote-summary-box');
    const confirmBox = document.getElementById('quote-confirmation');
    const submitBtn = document.getElementById('quote-submit-btn');

    subtitle.textContent = `${car.brand} ${car.model_name} · ${car.sub_model}`;
    summaryBox.innerHTML = `
      <div class="flex justify-between"><span>ราคารถยนต์</span><strong>฿${formatTHB(car.price)}</strong></div>
      <div class="flex justify-between"><span>งบดาวน์ที่ใช้คำนวณ</span><strong>฿${formatTHB(car.finance.downPaymentUsed)}</strong></div>
      <div class="flex justify-between"><span>ค่างวด (${car.finance.months} เดือน)</span><strong class="text-zinc-900">฿${formatTHB(car.finance.monthlyInstallment)} / เดือน</strong></div>
      <div class="flex justify-between"><span>สถานะ</span><span>${esc(car.status.shortLabel)} (Match ${car.matchScore}%)</span></div>
    `;

    document.getElementById('quote-name').value = user.full_name || '';
    document.getElementById('quote-phone').value = user.phone || '';
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    document.getElementById('quote-date').value = tomorrow;

    confirmBox.classList.add('hidden');
    confirmBox.innerHTML = '';
    submitBtn.classList.remove('hidden');
    modal.dataset.carId = car.car_id;
    modal.classList.remove('hidden');
  }

  function renderSavedMatches(matches, preferences, onDelete) {
    const container = document.getElementById('saved-matches-container');
    const navCount = document.getElementById('nav-saved-count');
    const mobCount = document.getElementById('mobile-saved-count');
    const headerCount = document.getElementById('saved-header-count');

    const countStr = String(matches.length);
    if (navCount) navCount.textContent = countStr;
    if (mobCount) mobCount.textContent = countStr;
    if (headerCount) headerCount.textContent = countStr;

    if (!container) return;
    if (matches.length === 0) {
      container.innerHTML = `
        <div class="bg-white rounded-2xl border border-zinc-200 p-10 text-center space-y-1.5">
          <h3 class="text-base font-semibold text-zinc-800">ยังไม่มีรายการรถยนต์ที่บันทึกไว้</h3>
          <p class="text-xs text-zinc-500">ไปที่แท็บ "จับคู่รถยนต์" แล้วกด "บันทึกผลจับคู่" เพื่อเก็บข้อมูลลงตาราง saved_matches</p>
        </div>
      `;
      return;
    }

    container.innerHTML = '';
    for (const m of matches) {
      const status = window.MatchingEngine.getFinancialStatus(
        Number(m.calculated_installment),
        preferences.monthly_income,
        preferences.existing_debt
      );
      const fallbackSrc = fallbackCarSvg(m.brand || 'Car', m.model_name || m.car_id);

      const row = document.createElement('div');
      row.className = 'bg-white rounded-2xl border border-zinc-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4';
      row.innerHTML = `
        <div class="flex items-center gap-4 min-w-0">
          <img src="${esc(m.image_url || fallbackSrc)}" alt="${esc(m.model_name || '')}"
            class="w-24 h-16 object-contain rounded-xl bg-[#f4f4f2] p-1.5 border border-zinc-200/60 shrink-0" />
          <div class="min-w-0 space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded bg-zinc-100 text-zinc-600 text-[10px] font-medium">${esc(m.match_id)}</span>
              <h3 class="font-semibold text-zinc-900 text-sm sm:text-base">${esc(m.brand || '')} ${esc(m.model_name || m.car_id)}</h3>
              <span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 text-zinc-700">Match ${esc(m.match_score)}%</span>
            </div>
            <p class="text-xs text-zinc-500">${esc(m.sub_model || '')} · ${esc(m.body_type || '')} · ${esc(m.fuel_type || '')}</p>
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-medium ${status.badgeClass}">
              <span class="w-1.5 h-1.5 rounded-full ${status.dotClass}"></span>
              ${esc(status.shortLabel)}
            </span>
          </div>
        </div>

        <div class="flex items-center justify-between md:justify-end gap-5 pt-3 md:pt-0 border-t md:border-t-0 border-zinc-100 shrink-0">
          <div class="grid grid-cols-3 gap-4 text-right">
            <div>
              <div class="text-[10px] text-zinc-400">ราคารถ</div>
              <div class="text-xs sm:text-sm font-medium text-zinc-800">฿${formatTHB(m.price || 0)}</div>
            </div>
            <div>
              <div class="text-[10px] text-zinc-400">เงินดาวน์</div>
              <div class="text-xs sm:text-sm font-medium text-zinc-800">฿${formatTHB(m.calculated_down_payment)}</div>
            </div>
            <div>
              <div class="text-[10px] text-zinc-400">ค่างวด (${esc(m.installment_months)} ด.)</div>
              <div class="text-sm sm:text-base font-semibold text-zinc-900">฿${formatTHB(m.calculated_installment)}</div>
            </div>
          </div>
          <button type="button" class="px-3 py-1.5 rounded-xl text-xs font-medium text-zinc-600 hover:text-rose-700 hover:bg-rose-50 border border-zinc-200 transition cursor-pointer">
            ลบ
          </button>
        </div>
      `;

      const img = row.querySelector('img');
      img.addEventListener('error', () => {
        if (img.src !== fallbackSrc) img.src = fallbackSrc;
      });
      row.querySelector('button').addEventListener('click', () => onDelete(m.match_id));
      container.appendChild(row);
    }
  }

  return {
    formatTHB,
    showToast,
    renderDemoUsers,
    renderDashboardKPIs,
    renderCarCards,
    renderCompareBar,
    openCompareModal,
    openQuoteModal,
    renderSavedMatches,
  };
})();
