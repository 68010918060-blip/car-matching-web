/**
 * Financial calculations and intelligent car matching score engine.
 */
window.MatchingEngine = (function () {
  const ANNUAL_RATE = (window.APP_CONFIG && window.APP_CONFIG.INTEREST_RATE_ANNUAL) || 0.0275;

  function toNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  /**
   * Recommended max monthly installment: (monthly_income * 0.40) - existing_debt
   */
  function calcMaxInstallment(monthlyIncome, existingDebt) {
    const income = Math.max(0, toNum(monthlyIncome, 0));
    const debt = Math.max(0, toNum(existingDebt, 0));
    return Math.round(income * 0.4 - debt);
  }

  /**
   * Monthly car installment formula:
   * ((price - down_payment_budget) * (1 + (0.0275 * (installment_months / 12)))) / installment_months
   */
  function calcCarInstallment(price, downPaymentBudget, installmentMonths) {
    const carPrice = Math.max(0, toNum(price, 0));
    const down = Math.max(0, Math.min(carPrice, toNum(downPaymentBudget, 0)));
    const months = [60, 72, 84].includes(Number(installmentMonths)) ? Number(installmentMonths) : 72;
    const principal = Math.max(0, carPrice - down);
    const interestFactor = 1 + ANNUAL_RATE * (months / 12);
    const totalLoanPayable = principal * interestFactor;
    const monthly = Math.round(totalLoanPayable / months);
    const totalInterest = Math.round(totalLoanPayable - principal);

    return {
      principal,
      downPaymentUsed: down,
      months,
      monthlyInstallment: monthly,
      totalInterest,
      totalPayable: Math.round(down + totalLoanPayable),
    };
  }

  /**
   * Financial status badge based on salary ratio and recommended budget:
   * 🟢 ผ่อนสบาย (<= 30% ของเงินเดือน)
   * 🟡 ผ่อนพอดีตัว (31% - 40%)
   * 🔴 เกินงบแนะนำ (> 40%)
   */
  function getFinancialStatus(monthlyInstallment, monthlyIncome, existingDebt) {
    const income = Math.max(1, toNum(monthlyIncome, 1));
    const debt = Math.max(0, toNum(existingDebt, 0));
    const maxRec = calcMaxInstallment(income, debt);
    const totalDebtRatio = (monthlyInstallment + debt) / income;
    const carOnlyRatio = monthlyInstallment / income;

    if (monthlyInstallment > maxRec || totalDebtRatio > 0.40001) {
      return {
        key: 'over',
        emoji: '🔴',
        label: 'เกินงบแนะนำ (> 40%)',
        shortLabel: 'เกินงบแนะนำ',
        badgeClass: 'bg-rose-50/80 text-rose-700 border-rose-200/80',
        dotClass: 'bg-rose-500',
        carRatioPct: Number((carOnlyRatio * 100).toFixed(1)),
        totalRatioPct: Number((totalDebtRatio * 100).toFixed(1)),
        maxRecommended: maxRec,
      };
    }

    if (totalDebtRatio <= 0.30001) {
      return {
        key: 'comfortable',
        emoji: '🟢',
        label: 'ผ่อนสบาย (<= 30% ของเงินเดือน)',
        shortLabel: 'ผ่อนสบาย',
        badgeClass: 'bg-emerald-50/80 text-emerald-800 border-emerald-200/80',
        dotClass: 'bg-emerald-500',
        carRatioPct: Number((carOnlyRatio * 100).toFixed(1)),
        totalRatioPct: Number((totalDebtRatio * 100).toFixed(1)),
        maxRecommended: maxRec,
      };
    }

    return {
      key: 'moderate',
      emoji: '🟡',
      label: 'ผ่อนพอดีตัว (31% - 40%)',
      shortLabel: 'ผ่อนพอดีตัว',
      badgeClass: 'bg-amber-50/80 text-amber-800 border-amber-200/80',
      dotClass: 'bg-amber-500',
      carRatioPct: Number((carOnlyRatio * 100).toFixed(1)),
      totalRatioPct: Number((totalDebtRatio * 100).toFixed(1)),
      maxRecommended: maxRec,
    };
  }

  function normalizeFuelCategory(fuelStr) {
    const s = String(fuelStr || '').toLowerCase();
    if (!s || s.includes('ไม่จำกัด')) return 'any';
    if (s.includes('ไฮบริด') || s.includes('hev')) return 'hybrid';
    if (s.includes('ดีเซล')) return 'diesel';
    if (s.includes('เบนซิน')) return 'petrol';
    return s;
  }

  function scoreBodyType(carBody, prefBody) {
    if (!prefBody || prefBody === 'ไม่จำกัด') return 25;
    if (carBody === prefBody) return 25;

    const pairs = [
      ['Eco Car / Sedan', 'Sedan'],
      ['Eco Car / Sedan', 'Eco Car / Hatchback'],
      ['Sedan', 'Eco Car / Hatchback'],
      ['SUV / Crossover', 'SUV / PPV 7 ที่นั่ง'],
      ['SUV / Crossover', 'MPV 7 ที่นั่ง'],
      ['MPV 7 ที่นั่ง', 'SUV / PPV 7 ที่นั่ง'],
    ];
    for (const [a, b] of pairs) {
      if ((carBody === a && prefBody === b) || (carBody === b && prefBody === a)) {
        return 16;
      }
    }
    return 6;
  }

  function scoreFuelType(carFuel, prefFuel) {
    const prefNorm = normalizeFuelCategory(prefFuel);
    if (prefNorm === 'any') return 20;
    const carNorm = normalizeFuelCategory(carFuel);
    if (carNorm === prefNorm) return 20;
    return 6;
  }

  function scoreUsageStyle(car, usageStyle) {
    const text = String(usageStyle || '').trim();
    if (!text) return 12;

    const tokens = text
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!tokens.length) return 12;

    const hay = `${car.brand} ${car.model_name} ${car.sub_model} ${car.body_type} ${car.fuel_type} ${car.highlights}`.toLowerCase();
    let total = 0;

    for (const token of tokens) {
      let matched = false;
      if (token.includes('ประหยัด')) {
        matched =
          hay.includes('ประหยัด') ||
          hay.includes('eco car') ||
          hay.includes('ไฮบริด') ||
          hay.includes('hev') ||
          hay.includes('ดีเซล');
      } else if (token.includes('ในเมือง') || token.includes('คล่องตัว')) {
        matched =
          hay.includes('คล่องตัว') ||
          hay.includes('ในเมือง') ||
          hay.includes('จอดง่าย') ||
          hay.includes('eco car') ||
          hay.includes('hatchback') ||
          hay.includes('cx-3') ||
          hay.includes('yaris cross');
      } else if (token.includes('ขับสนุก') || token.includes('ช่วงล่าง')) {
        matched =
          car.brand === 'Mazda' ||
          hay.includes('ช่วงล่าง') ||
          hay.includes('สปอร์ต') ||
          hay.includes('turbo') ||
          hay.includes('gr sport') ||
          hay.includes('rs') ||
          hay.includes('ขับสนุก') ||
          hay.includes('แรงบิด') ||
          hay.includes('เกาะถนน');
      } else if (token.includes('ครอบครัว') || token.includes('บรรทุก')) {
        matched =
          Number(car.seats) >= 7 ||
          hay.includes('ครอบครัว') ||
          hay.includes('บรรทุก') ||
          hay.includes('mpv') ||
          hay.includes('suv') ||
          hay.includes('กระบะ') ||
          hay.includes('กว้างขวาง') ||
          hay.includes('พับเบาะ');
      } else {
        matched = hay.includes(token.toLowerCase());
      }
      total += matched ? 15 : 6;
    }

    return Math.round(total / tokens.length);
  }

  function scoreFinancialFit(monthlyInstallment, monthlyIncome, existingDebt) {
    const income = Math.max(1, toNum(monthlyIncome, 1));
    const debt = Math.max(0, toNum(existingDebt, 0));
    const maxRec = calcMaxInstallment(income, debt);
    const totalRatio = (monthlyInstallment + debt) / income;

    if (monthlyInstallment <= maxRec && totalRatio <= 0.40001) {
      if (totalRatio <= 0.25) return 40;
      if (totalRatio <= 0.30) return 38;
      if (totalRatio <= 0.35) return 35;
      return 32;
    }

    const overAmount = Math.max(0, monthlyInstallment - Math.max(0, maxRec));
    const penaltyRatio = Math.min(1, overAmount / Math.max(1, income * 0.35));
    return Math.max(5, Math.round(25 - penaltyRatio * 20));
  }

  /**
   * Evaluate and rank all cars against user preferences.
   */
  function evaluateCars(cars, preferences) {
    const income = toNum(preferences.monthly_income, 30000);
    const debt = toNum(preferences.existing_debt, 0);
    const downBudget = toNum(preferences.down_payment_budget, 100000);
    const months = [60, 72, 84].includes(Number(preferences.installment_months))
      ? Number(preferences.installment_months)
      : 72;

    const evaluated = cars.map((car) => {
      const finance = calcCarInstallment(car.price, downBudget, months);
      const status = getFinancialStatus(finance.monthlyInstallment, income, debt);

      const sFinance = scoreFinancialFit(finance.monthlyInstallment, income, debt);
      const sBody = scoreBodyType(car.body_type, preferences.preferred_body_type);
      const sFuel = scoreFuelType(car.fuel_type, preferences.fuel_preference);
      const sStyle = scoreUsageStyle(car, preferences.usage_style);

      const rawScore = sFinance + sBody + sFuel + sStyle;
      const matchScore = Math.max(15, Math.min(99, Math.round(rawScore)));

      return {
        ...car,
        finance,
        status,
        matchScore,
        scoreBreakdown: {
          finance: sFinance,
          body: sBody,
          fuel: sFuel,
          style: sStyle,
        },
      };
    });

    evaluated.sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return a.finance.monthlyInstallment - b.finance.monthlyInstallment;
    });

    return evaluated;
  }

  return {
    calcMaxInstallment,
    calcCarInstallment,
    getFinancialStatus,
    evaluateCars,
  };
})();
