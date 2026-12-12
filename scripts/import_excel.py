"""Convert Car_Matching_Full_Database_v2.xlsx (4 tabs) to JSON seed and Supabase SQL seed.

Zero external dependencies: uses Python standard library (zipfile + xml.etree.ElementTree).
"""

from __future__ import annotations

import argparse
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_XLSX = ROOT_DIR / "Car_Matching_Full_Database_v2.xlsx"
DEFAULT_JSON = ROOT_DIR / "data" / "seed_data.json"
DEFAULT_SQL = ROOT_DIR / "supabase" / "seed.sql"

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
TARGET_SHEETS = ("users", "user_preferences", "cars", "saved_matches")
ALLOWED_BRANDS = {"toyota", "honda", "mazda"}


def _col_to_index(col_letters: str) -> int:
    idx = 0
    for ch in col_letters.upper():
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def _to_int(value: object, default: int = 0) -> int:
    if value is None or value == "":
        return default
    try:
        return int(round(float(str(value).replace(",", "").strip())))
    except (ValueError, TypeError):
        return default


def _cell_value(cell: ET.Element, shared_strings: list[str]) -> str | None:
    cell_type = cell.attrib.get("t")
    val_el = cell.find(f"{{{MAIN_NS}}}v")
    inline_el = cell.find(f"{{{MAIN_NS}}}is")
    if cell_type == "s" and val_el is not None and val_el.text is not None:
        idx = int(val_el.text)
        return shared_strings[idx] if 0 <= idx < len(shared_strings) else ""
    if cell_type == "inlineStr" and inline_el is not None:
        return "".join(t.text or "" for t in inline_el.iter(f"{{{MAIN_NS}}}t"))
    if val_el is not None:
        return val_el.text
    return None


def _normalize_record(sheet_name: str, rec: dict) -> dict:
    if sheet_name == "users":
        return {
            "user_id": str(rec.get("user_id", "")),
            "full_name": str(rec.get("full_name", "")),
            "email": str(rec.get("email", "")),
            "password_hash": str(rec.get("password_hash", "")),
            "phone": str(rec.get("phone", "") or ""),
            "created_at": str(rec.get("created_at", "") or ""),
        }
    if sheet_name == "user_preferences":
        return {
            "pref_id": str(rec.get("pref_id", "")),
            "user_id": str(rec.get("user_id", "")),
            "monthly_income": _to_int(rec.get("monthly_income"), 30000),
            "existing_debt": _to_int(rec.get("existing_debt"), 0),
            "down_payment_budget": _to_int(rec.get("down_payment_budget"), 100000),
            "preferred_body_type": str(rec.get("preferred_body_type", "ไม่จำกัด") or "ไม่จำกัด"),
            "usage_style": str(rec.get("usage_style", "") or ""),
            "fuel_preference": str(rec.get("fuel_preference", "ไม่จำกัด") or "ไม่จำกัด"),
        }
    if sheet_name == "cars":
        return {
            "car_id": str(rec.get("car_id", "")),
            "brand": str(rec.get("brand", "")),
            "model_name": str(rec.get("model_name", "")),
            "sub_model": str(rec.get("sub_model", "")),
            "price": _to_int(rec.get("price"), 0),
            "body_type": str(rec.get("body_type", "")),
            "fuel_type": str(rec.get("fuel_type", "")),
            "seats": _to_int(rec.get("seats"), 5),
            "highlights": str(rec.get("highlights", "") or ""),
            "image_url": str(rec.get("image_url", "") or ""),
        }
    if sheet_name == "saved_matches":
        return {
            "match_id": str(rec.get("match_id", "")),
            "user_id": str(rec.get("user_id", "")),
            "car_id": str(rec.get("car_id", "")),
            "calculated_down_payment": _to_int(rec.get("calculated_down_payment"), 0),
            "calculated_installment": _to_int(rec.get("calculated_installment"), 0),
            "installment_months": _to_int(rec.get("installment_months"), 72),
            "match_score": _to_int(rec.get("match_score"), 0),
        }
    return rec


def parse_xlsx(xlsx_path: Path) -> dict[str, list[dict]]:
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        names = set(zf.namelist())
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.findall(f"{{{MAIN_NS}}}si"):
                shared_strings.append(
                    "".join(t.text or "" for t in si.iter(f"{{{MAIN_NS}}}t"))
                )

        wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
        rels_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
        rel_map = {
            rel.attrib["Id"]: rel.attrib["Target"]
            for rel in rels_root
            if "Id" in rel.attrib and "Target" in rel.attrib
        }

        tables: dict[str, list[dict]] = {s: [] for s in TARGET_SHEETS}
        for sheet_el in wb_root.findall(f".//{{{MAIN_NS}}}sheet"):
            sheet_name = sheet_el.attrib.get("name", "")
            if sheet_name not in TARGET_SHEETS:
                continue
            rid = sheet_el.attrib.get(f"{{{REL_NS}}}id")
            if not rid or rid not in rel_map:
                continue
            target = rel_map[rid].lstrip("/")
            if not target.startswith("xl/"):
                target = f"xl/{target}"
            if target not in names:
                continue

            sheet_root = ET.fromstring(zf.read(target))
            raw_rows: list[dict[str, str | None]] = []
            for row_el in sheet_root.findall(f".//{{{MAIN_NS}}}sheetData/{{{MAIN_NS}}}row"):
                row_map: dict[str, str | None] = {}
                for cell in row_el.findall(f"{{{MAIN_NS}}}c"):
                    col = re.sub(r"[0-9]+", "", cell.attrib.get("r", ""))
                    if col:
                        row_map[col] = _cell_value(cell, shared_strings)
                if any(v is not None and str(v).strip() != "" for v in row_map.values()):
                    raw_rows.append(row_map)

            if not raw_rows:
                continue

            header_map = raw_rows[0]
            ordered_cols = sorted(header_map.keys(), key=_col_to_index)
            headers = {c: str(header_map[c]).strip() for c in ordered_cols if header_map.get(c)}
            first_header = headers.get(ordered_cols[0], "") if ordered_cols else ""

            rows: list[dict] = []
            for row_map in raw_rows[1:]:
                rec = {
                    field_name: (row_map.get(col).strip() if isinstance(row_map.get(col), str) else row_map.get(col))
                    for col, field_name in headers.items()
                }
                pk_val = rec.get(first_header)
                if pk_val is None or str(pk_val).strip() in ("", first_header):
                    continue
                norm = _normalize_record(sheet_name, rec)
                if sheet_name == "cars" and norm["brand"].strip().lower() not in ALLOWED_BRANDS:
                    continue
                rows.append(norm)
            tables[sheet_name] = rows

    return tables


def _sql_str(val: object) -> str:
    if val is None:
        return "NULL"
    return "'" + str(val).replace("'", "''") + "'"


def generate_seed_sql(tables: dict[str, list[dict]]) -> str:
    lines = [
        "-- Auto-generated seed data from Car_Matching_Full_Database_v2.xlsx",
        "-- Run after supabase/schema.sql in Supabase SQL Editor",
        "",
        "BEGIN;",
        "",
    ]

    for u in tables["users"]:
        lines.append(
            "INSERT INTO public.users (user_id, full_name, email, password_hash, phone, created_at) "
            f"VALUES ({_sql_str(u['user_id'])}, {_sql_str(u['full_name'])}, {_sql_str(u['email'])}, "
            f"{_sql_str(u['password_hash'])}, {_sql_str(u['phone'])}, {_sql_str(u['created_at'])}) "
            "ON CONFLICT (user_id) DO UPDATE SET "
            "full_name = EXCLUDED.full_name, email = EXCLUDED.email, "
            "password_hash = EXCLUDED.password_hash, phone = EXCLUDED.phone;"
        )
    lines.append("")

    for p in tables["user_preferences"]:
        lines.append(
            "INSERT INTO public.user_preferences "
            "(pref_id, user_id, monthly_income, existing_debt, down_payment_budget, "
            "preferred_body_type, usage_style, fuel_preference) "
            f"VALUES ({_sql_str(p['pref_id'])}, {_sql_str(p['user_id'])}, {int(p['monthly_income'])}, "
            f"{int(p['existing_debt'])}, {int(p['down_payment_budget'])}, "
            f"{_sql_str(p['preferred_body_type'])}, {_sql_str(p['usage_style'])}, {_sql_str(p['fuel_preference'])}) "
            "ON CONFLICT (pref_id) DO UPDATE SET "
            "monthly_income = EXCLUDED.monthly_income, existing_debt = EXCLUDED.existing_debt, "
            "down_payment_budget = EXCLUDED.down_payment_budget, preferred_body_type = EXCLUDED.preferred_body_type, "
            "usage_style = EXCLUDED.usage_style, fuel_preference = EXCLUDED.fuel_preference;"
        )
    lines.append("")

    for c in tables["cars"]:
        lines.append(
            "INSERT INTO public.cars "
            "(car_id, brand, model_name, sub_model, price, body_type, fuel_type, seats, highlights, image_url) "
            f"VALUES ({_sql_str(c['car_id'])}, {_sql_str(c['brand'])}, {_sql_str(c['model_name'])}, "
            f"{_sql_str(c['sub_model'])}, {int(c['price'])}, {_sql_str(c['body_type'])}, "
            f"{_sql_str(c['fuel_type'])}, {int(c['seats'])}, {_sql_str(c['highlights'])}, {_sql_str(c['image_url'])}) "
            "ON CONFLICT (car_id) DO UPDATE SET "
            "brand = EXCLUDED.brand, model_name = EXCLUDED.model_name, sub_model = EXCLUDED.sub_model, "
            "price = EXCLUDED.price, body_type = EXCLUDED.body_type, fuel_type = EXCLUDED.fuel_type, "
            "seats = EXCLUDED.seats, highlights = EXCLUDED.highlights, image_url = EXCLUDED.image_url;"
        )
    lines.append("")

    for m in tables["saved_matches"]:
        lines.append(
            "INSERT INTO public.saved_matches "
            "(match_id, user_id, car_id, calculated_down_payment, calculated_installment, installment_months, match_score) "
            f"VALUES ({_sql_str(m['match_id'])}, {_sql_str(m['user_id'])}, {_sql_str(m['car_id'])}, "
            f"{int(m['calculated_down_payment'])}, {int(m['calculated_installment'])}, "
            f"{int(m['installment_months'])}, {int(m['match_score'])}) "
            "ON CONFLICT (match_id) DO UPDATE SET "
            "calculated_down_payment = EXCLUDED.calculated_down_payment, "
            "calculated_installment = EXCLUDED.calculated_installment, "
            "installment_months = EXCLUDED.installment_months, "
            "match_score = EXCLUDED.match_score;"
        )

    lines.extend(["", "COMMIT;", ""])
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert Excel dataset to JSON and Supabase SQL seed.")
    parser.add_argument("--xlsx", type=Path, default=DEFAULT_XLSX)
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    parser.add_argument("--sql", type=Path, default=DEFAULT_SQL)
    args = parser.parse_args()

    tables = parse_xlsx(args.xlsx)

    args.json.parent.mkdir(parents=True, exist_ok=True)
    with open(args.json, "w", encoding="utf-8") as f:
        json.dump(tables, f, ensure_ascii=False, indent=2)

    args.sql.parent.mkdir(parents=True, exist_ok=True)
    with open(args.sql, "w", encoding="utf-8") as f:
        f.write(generate_seed_sql(tables))

    print("Exported dataset successfully:")
    for name, rows in tables.items():
        print(f"  - {name}: {len(rows)} rows")
    print(f"JSON: {args.json}")
    print(f"SQL:  {args.sql}")


if __name__ == "__main__":
    main()
