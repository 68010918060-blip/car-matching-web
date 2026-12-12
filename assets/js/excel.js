/**
 * Client-side Excel (.xlsx) import & export using SheetJS (with safe fallback).
 */
window.ExcelHelper = (function () {
  const ALLOWED_BRANDS = new Set(['toyota', 'honda', 'mazda']);

  function toInt(val, fallback = 0) {
    if (val === null || val === undefined || val === '') return fallback;
    const n = Number(String(val).replace(/,/g, '').trim());
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }

  function cleanStr(val, fallback = '') {
    if (val === null || val === undefined) return fallback;
    return String(val).trim();
  }

  function parseWorkbookBuffer(arrayBuffer) {
    if (!window.XLSX) {
      throw new Error('ไม่พบไลบรารี SheetJS (XLSX) กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
    }
    const wb = window.XLSX.read(arrayBuffer, { type: 'array' });
    const required = ['users', 'user_preferences', 'cars', 'saved_matches'];
    const tables = {
      users: [],
      user_preferences: [],
      cars: [],
      saved_matches: [],
    };

    for (const sheetName of required) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      const rawRows = window.XLSX.utils.sheet_to_json(ws, { defval: '' });

      for (const r of rawRows) {
        if (sheetName === 'users') {
          const uid = cleanStr(r.user_id);
          if (!uid || uid === 'user_id') continue;
          tables.users.push({
            user_id: uid,
            full_name: cleanStr(r.full_name),
            email: cleanStr(r.email),
            password_hash: cleanStr(r.password_hash),
            phone: cleanStr(r.phone),
            created_at: cleanStr(r.created_at),
          });
        } else if (sheetName === 'user_preferences') {
          const pid = cleanStr(r.pref_id);
          if (!pid || pid === 'pref_id') continue;
          tables.user_preferences.push({
            pref_id: pid,
            user_id: cleanStr(r.user_id),
            monthly_income: toInt(r.monthly_income, 30000),
            existing_debt: toInt(r.existing_debt, 0),
            down_payment_budget: toInt(r.down_payment_budget, 100000),
            preferred_body_type: cleanStr(r.preferred_body_type, 'ไม่จำกัด'),
            usage_style: cleanStr(r.usage_style),
            fuel_preference: cleanStr(r.fuel_preference, 'ไม่จำกัด'),
          });
        } else if (sheetName === 'cars') {
          const cid = cleanStr(r.car_id);
          const brand = cleanStr(r.brand);
          if (!cid || cid === 'car_id') continue;
          if (!ALLOWED_BRANDS.has(brand.toLowerCase())) continue;
          tables.cars.push({
            car_id: cid,
            brand,
            model_name: cleanStr(r.model_name),
            sub_model: cleanStr(r.sub_model),
            price: toInt(r.price, 0),
            body_type: cleanStr(r.body_type),
            fuel_type: cleanStr(r.fuel_type),
            seats: toInt(r.seats, 5),
            highlights: cleanStr(r.highlights),
            image_url: cleanStr(r.image_url),
          });
        } else if (sheetName === 'saved_matches') {
          const mid = cleanStr(r.match_id);
          if (!mid || mid === 'match_id') continue;
          tables.saved_matches.push({
            match_id: mid,
            user_id: cleanStr(r.user_id),
            car_id: cleanStr(r.car_id),
            calculated_down_payment: toInt(r.calculated_down_payment, 0),
            calculated_installment: toInt(r.calculated_installment, 0),
            installment_months: toInt(r.installment_months, 72),
            match_score: toInt(r.match_score, 0),
          });
        }
      }
    }

    if (tables.cars.length === 0) {
      throw new Error('ไม่พบข้อมูลรถยนต์ Toyota / Honda / Mazda ในแท็บ cars ของไฟล์ Excel นี้');
    }
    return tables;
  }

  function exportSavedMatches(matches, user) {
    if (!matches || matches.length === 0) {
      throw new Error('ยังไม่มีรายการที่บันทึกไว้สำหรับส่งออก');
    }

    const rows = matches.map((m) => ({
      match_id: m.match_id,
      user_id: m.user_id,
      full_name: user ? user.full_name : m.user_id,
      car_id: m.car_id,
      brand: m.brand || '',
      model_name: m.model_name || '',
      sub_model: m.sub_model || '',
      price: Number(m.price || 0),
      body_type: m.body_type || '',
      fuel_type: m.fuel_type || '',
      calculated_down_payment: Number(m.calculated_down_payment || 0),
      calculated_installment: Number(m.calculated_installment || 0),
      installment_months: Number(m.installment_months || 72),
      match_score: Number(m.match_score || 0),
    }));

    const fileBase = `saved_matches_${user ? user.user_id : 'export'}`;

    if (window.XLSX) {
      const ws = window.XLSX.utils.json_to_sheet(rows);
      const wb = window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(wb, ws, 'saved_matches');
      window.XLSX.writeFile(wb, `${fileBase}.xlsx`);
      return `${fileBase}.xlsx`;
    }

    // Fallback UTF-8 BOM CSV if XLSX CDN is unavailable
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        headers.map((h) => `"${String(r[h]).replace(/"/g, '""')}"`).join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    return `${fileBase}.csv`;
  }

  return {
    parseWorkbookBuffer,
    exportSavedMatches,
  };
})();
