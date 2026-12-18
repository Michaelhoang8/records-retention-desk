"""Build the records desk data file from the raw public sources.

Inputs (data/raw):
  grs.csv                  NARA General Records Schedules, machine-implementable CSV (Transmittal 37)
  CY2022.csv .. CY2024.csv TIGTA FOIA logs (requests closed in each calendar year)
  tigta-contracts.json     USAspending contract awards funded by TIGTA (FY2019-FY2025 window)

Output: docs/data/desk.json
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
OUT = ROOT / "docs" / "data" / "desk.json"

FOIA_RULE = "GRS 4.2.020"
CONTRACT_RULE = "GRS 1.1.010"
FOIA_RETENTION_YEARS = 6      # published wording: 6 years after final agency action
CONTRACT_RETENTION_YEARS = 6  # 6 years after final action (contract completion / final payment)
BOX_SIZE = 40


def clean(s: str | None) -> str:
    return re.sub(r"\s+", " ", (s or "").replace("\u00a0", " ")).strip()


def sentence(s: str) -> str:
    """Sentence case that keeps acronyms (IRS, TIGTA) and drops procurement tags like IGF::OT::IGF."""
    t = re.sub(r"\bIGF::[A-Z]{2}::IGF\b", " ", clean(s), flags=re.I)
    t = re.sub(r"\bfor other functions\b", " ", t, flags=re.I) if re.search(r"igf", clean(s), re.I) else t
    t = clean(t).strip(" -:;,")
    t = t.lower()
    t = re.sub(r"\b(" + "|".join(ACRONYMS) + r")\b", lambda m: m.group(1).upper(), t, flags=re.I)
    return t[:1].upper() + t[1:]


ACRONYMS = ["IRS", "TIGTA", "IT", "FOIA", "GSA", "HVAC", "LAN", "WAN", "VOIP", "SAS", "SQL", "PIV", "IBM", "UPS",
            "APC", "HQ", r"FY\d*", "PO", "MD", "DC", "VA", "CA", "TX", "NY", "TV", "OIG", "COTS", "IDIQ", "BPA"]


def add_years(d: date, years: int) -> date:
    try:
        return d.replace(year=d.year + years)
    except ValueError:  # 29 Feb
        return d.replace(year=d.year + years, day=28)


def load_grs(path: Path) -> list[dict]:
    rows = []
    with path.open(encoding="cp1252", newline="") as f:
        for r in csv.DictReader(f):
            item = clean(r.get(" "))
            if not item.startswith("GRS "):
                continue
            rows.append({
                "item": item,
                "title": clean(r["Record Title"]),
                "group": clean(r["Classification (General)"]) or "General",
                "disposition": clean(r["Disposition"]),
                "years": clean(r["Retention (Years)"]),
                "type": clean(r["Retention Type"]).replace("_", " "),
                "event": clean(r["Event Type (General)"]),
                "authority": clean(r["Disposition Authority"]),
                "superseded_by": clean(r["Superseded by"]),
                "comments": clean(r["Comments"]),
            })
    return rows


def parse_us_date(s: str) -> date | None:
    s = clean(s)
    for fmt in ("%m/%d/%Y", "%m/%d/%y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    return None


def load_foia(paths: list[Path], issues: list[dict]) -> list[dict]:
    seen: dict[str, dict] = {}
    for p in paths:
        with p.open(encoding="utf-8-sig", errors="replace", newline="") as f:
            rows = list(csv.reader(f))
        hdr = next(i for i, r in enumerate(rows) if r and clean(r[0]) == "Request ID")
        for r in rows[hdr + 1:]:
            r = [clean(c) for c in r] + [""] * 4
            rid, closed, desc, disp = r[:4]
            if not rid:
                continue
            d = parse_us_date(closed)
            if d is None:
                issues.append({"source": p.name, "record": rid, "issue": f"unreadable closed date '{closed}'"})
                continue
            if rid in seen:
                issues.append({"source": p.name, "record": rid, "issue": "appears in more than one yearly log; kept the later closing"})
                if d <= date.fromisoformat(seen[rid]["event_date"]):
                    continue
            seen[rid] = {
                "id": rid,
                "series": "foia",
                "title": sentence(desc) if desc else "(no description logged)",
                "outcome": disp or "(not recorded)",
                "opened_year": int(rid[:4]) if rid[:4].isdigit() else None,
                "event_date": d.isoformat(),
                "event_label": "Closed",
                "source": p.name,
            }
            if not desc:
                issues.append({"source": p.name, "record": rid, "issue": "no request description"})
    return list(seen.values())


def load_contracts(path: Path, issues: list[dict]) -> list[dict]:
    out = {}
    for c in json.loads(path.read_text()):
        aid = clean(c.get("Award ID"))
        end = c.get("End Date")
        start = c.get("Start Date")
        if not aid or not end:
            issues.append({"source": path.name, "record": aid or "?", "issue": "missing award id or end date"})
            continue
        if aid in out:
            issues.append({"source": path.name, "record": aid, "issue": "duplicate award id; kept the larger award"})
            if (c.get("Award Amount") or 0) <= out[aid]["amount"]:
                continue
        out[aid] = {
            "id": aid,
            "series": "contract",
            "title": sentence(c.get("Description")) or "(no description)",
            "party": clean(c.get("Recipient Name")).title(),
            "amount": round(float(c.get("Award Amount") or 0), 2),
            "office": clean(c.get("Awarding Sub Agency")),
            "start_date": start,
            "event_date": end,
            "event_label": "Performance ends",
            "source": path.name,
        }
        if (c.get("Award Amount") or 0) <= 0:
            issues.append({"source": path.name, "record": aid, "issue": "award amount is zero or negative (deobligation)"})
    return list(out.values())


def assign_retention(rec: dict) -> dict:
    ev = date.fromisoformat(rec["event_date"])
    if rec["series"] == "foia":
        rec["rule"] = FOIA_RULE
        rec["eligible_date"] = add_years(ev, FOIA_RETENTION_YEARS).isoformat()
    else:
        rec["rule"] = CONTRACT_RULE
        rec["eligible_date"] = add_years(ev, CONTRACT_RETENTION_YEARS).isoformat()
    return rec


def assign_boxes(records: list[dict]) -> None:
    """File records into numbered boxes by series and the year retention starts."""
    groups = defaultdict(list)
    for r in records:
        groups[(r["series"], r["event_date"][:4])].append(r)
    for (series, year), recs in sorted(groups.items()):
        recs.sort(key=lambda r: (r["event_date"], r["id"]))
        prefix = "FOI" if series == "foia" else "CON"
        for i, r in enumerate(recs):
            r["box"] = f"{prefix}-{year}-{i // BOX_SIZE + 1:02d}"


def build(as_of: str = "2026-12-18") -> dict:
    issues: list[dict] = []
    grs = load_grs(RAW / "grs.csv")
    by_item = {g["item"]: g for g in grs}
    foia = load_foia(sorted(RAW.glob("CY20*.csv")), issues)
    contracts = load_contracts(RAW / "tigta-contracts.json", issues)
    records = [assign_retention(r) for r in foia + contracts]
    assign_boxes(records)
    records.sort(key=lambda r: (r["eligible_date"], r["id"]))

    rules = {}
    for item in (FOIA_RULE, CONTRACT_RULE):
        g = dict(by_item[item])
        if item == FOIA_RULE:
            g["applied"] = ("Destroy 6 years after final agency action, or 3 years after final court ruling, "
                            "whichever is later. The CSV marks this item as not machine-implementable, so the "
                            "desk applies the published wording: the clock starts on the closing date, and any "
                            "case that goes to court is put on hold until the ruling.")
        else:
            g["applied"] = ("Destroy 6 years after final action. The desk treats the end of the contract's "
                            "performance period as final action, so contracts still running are kept as active.")
        rules[item] = g

    groups = defaultdict(list)
    for g in grs:
        groups[g["group"]].append({k: g[k] for k in ("item", "title", "disposition", "years", "type", "event", "authority")})

    return {
        "as_of": as_of,
        "sources": {
            "schedule": "NARA General Records Schedules, machine-implementable CSV, Transmittal 37",
            "foia": "TIGTA FOIA logs, calendar years 2022-2024",
            "contracts": "USAspending.gov contract awards funded by TIGTA, retrieved 2026-12-18",
        },
        "rules": rules,
        "file_plan": [{"group": k, "items": v} for k, v in sorted(groups.items())],
        "counts": {
            "records": len(records),
            "foia": len(foia),
            "contracts": len(contracts),
            "boxes": len({r["box"] for r in records}),
            "schedule_items": len(grs),
            "foia_outcomes": Counter(r["outcome"] for r in foia).most_common(),
        },
        "issues": issues,
        "records": records,
    }


def main() -> int:
    desk = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(desk, separators=(",", ":")))
    c = desk["counts"]
    print(f"{c['records']} records ({c['foia']} request files, {c['contracts']} contracts) in {c['boxes']} boxes; "
          f"{len(desk['issues'])} data issues logged -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
