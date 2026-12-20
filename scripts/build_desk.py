"""Build the records desk data file from the raw public sources.

Inputs (data/raw):
  grs.csv                  NARA General Records Schedules, machine-implementable CSV (Transmittal 37)
  CY2022.csv .. CY2024.csv TIGTA FOIA logs (requests closed in each calendar year)
  tigta-contracts.json     USAspending contract awards funded by TIGTA (FY2019-FY2025 window)
  ab-environment-parks-solesource.csv
                           Government of Alberta sole-source service contracts, Environment and Parks
                           (vendor names and addresses removed: some vendors are private individuals)
  ab-env-grants.csv        Government of Alberta grant payments disclosure, Environment ministry, fiscal years
                           2019-20 and 2022-23, grouped into one grant file per recipient, program and year.
                           Payment dates were parsed to YYYY-MM-DD before grouping (2022-23 publishes M/D/YYYY);
                           date_format records the format each year was published in.
                           Recipient names removed. Surface-rights landowner compensation is excluded: it is
                           program (mandate) money, which ARDA says must follow the program's own schedule.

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
AB_RULE = "ARDA 0685"
GRANT_RULE = "ARDA 0715"
GRANT_RETENTION_YEARS = 7    # ARDA 0715 master set: 7 years after all grant requirements are met
AB_RETENTION_YEARS = 10      # ARDA 0685 master set: 10 years after expiry and full satisfaction of conditions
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


def load_alberta(path: Path, issues: list[dict]) -> list[dict]:
    """Alberta contracts. A number ending in "(a)" is an amendment: it is filed with its original contract."""
    files: dict[str, dict] = {}
    with path.open(encoding="utf-8", newline="") as f:
        for c in csv.DictReader(f):
            raw = clean(c["contractNumber"])
            base = clean(re.sub(r"\(a\)\s*$", "", raw, flags=re.I))
            if base == raw and re.search(r"\da$", raw):
                # Some amendments are written "20AEM838a" instead of "20AEM838(a)".
                base = raw[:-1]
                issues.append({"source": path.name, "record": raw,
                               "issue": f"amendment written as {raw} instead of {base}(a); filed with {base}"})
            start = parse_us_date(c["startDate"].split(" ")[0])
            end = parse_us_date(c["endDate"].split(" ")[0])
            if not base or end is None:
                issues.append({"source": path.name, "record": raw or "?", "issue": "missing contract number or end date"})
                continue
            amt = float(c["contractAmount"] or 0)
            rec = files.get(base)
            if rec is None:
                rec = files[base] = {
                    "id": base, "series": "ab-contract", "title": sentence(c["contractServices"]) or "(no description)",
                    "party": clean(c["department"]), "office": clean(c["permittedSituations"]),
                    "amount": 0.0, "amendments": 0, "start_date": start.isoformat() if start else None,
                    "event_date": end.isoformat(), "event_label": "Contract expires", "source": path.name,
                }
            elif raw == base:
                issues.append({"source": path.name, "record": raw, "issue": "contract number listed twice; amounts combined"})
            if raw != base:
                rec["amendments"] += 1
            rec["amount"] = round(rec["amount"] + amt, 2)
            if end.isoformat() > rec["event_date"]:
                rec["event_date"] = end.isoformat()
    orphans = [r for r in files.values() if r["start_date"] is None]
    for r in files.values():
        if r["event_date"] > "2040-12-31":
            issues.append({"source": path.name, "record": r["id"],
                           "issue": f"implausible end date {r['event_date']} (likely a typing error at the source); filed as published, flag for correction"})
    for r in orphans:
        issues.append({"source": path.name, "record": r["id"], "issue": "no start date"})
    return list(files.values())


def load_grants(path: Path, issues: list[dict]) -> list[dict]:
    """Alberta grant files. ARDA counts financial records by fiscal year (April 1 to March 31), so the clock
    starts when the fiscal year of the last payment closes."""
    out = []
    mixed_formats: set[str] = set()
    with path.open(encoding="utf-8", newline="") as f:
        for g in csv.DictReader(f):
            fy_end = int(g["fiscal_year"][:4]) + 1
            amt = float(g["amount"] or 0)
            if amt <= 0:
                issues.append({"source": path.name, "record": g["grant_file"], "issue": "grant total is zero or negative (payments reversed)"})
            first, last = parse_us_date(g["first_payment"]), parse_us_date(g["last_payment"])
            if first is None or last is None:
                issues.append({"source": path.name, "record": g["grant_file"], "issue": "unreadable payment date"})
                continue
            if g.get("date_format", "YYYY-MM-DD") != "YYYY-MM-DD":
                mixed_formats.add(g["fiscal_year"])
            out.append({
                "id": g["grant_file"], "series": "ab-grant", "title": sentence(g["program"]) or "(no program)",
                "party": re.sub(r"\bAnd\b", "and", clean(g["ministry"]).title()), "amount": round(amt, 2), "payments": int(g["payments"]),
                "office": "Lottery fund" if g["lottery"].upper() == "TRUE" else "General revenue",
                "start_date": first.isoformat(), "last_payment": last.isoformat(),
                "date_format": g.get("date_format", "YYYY-MM-DD"),
                "event_date": f"{fy_end}-03-31", "event_label": "Fiscal year closes", "source": path.name,
            })
    for fy in sorted(mixed_formats):
        issues.append({"source": path.name, "record": f"fiscal year {fy}",
                       "issue": "payment dates published as M/D/YYYY while other years use YYYY-MM-DD; converted"})
    return out


def assign_retention(rec: dict) -> dict:
    ev = date.fromisoformat(rec["event_date"])
    if rec["series"] == "foia":
        rec["rule"] = FOIA_RULE
        rec["eligible_date"] = add_years(ev, FOIA_RETENTION_YEARS).isoformat()
    elif rec["series"] == "ab-grant":
        rec["rule"] = GRANT_RULE
        rec["eligible_date"] = add_years(ev, GRANT_RETENTION_YEARS).isoformat()
    elif rec["series"] == "ab-contract":
        rec["rule"] = AB_RULE
        rec["eligible_date"] = add_years(ev, AB_RETENTION_YEARS).isoformat()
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
        prefix = {"foia": "FOI", "contract": "CON", "ab-contract": "ABC", "ab-grant": "ABG"}[series]
        for i, r in enumerate(recs):
            r["box"] = f"{prefix}-{year}-{i // BOX_SIZE + 1:02d}"


def mark_backlog(records: list[dict]) -> None:
    """Pick the paper backlog: real records that arrive as documents and must be keyed in before filing.

    The pick is fixed so the tests can check it: the latest-closed request files, the newest contracts of
    each government, the latest grant files, and the three Alberta contracts whose published end dates are
    impossible (so the intake checks get a real test)."""
    def take(series, n, key, extra=lambda r: True):
        pool = sorted((r for r in records if r["series"] == series and extra(r)), key=key, reverse=True)
        return pool[:n]
    picks = (
        take("foia", 30, lambda r: (r["event_date"], r["id"]))
        + take("contract", 10, lambda r: (r.get("start_date") or "", r["id"]), lambda r: r["event_date"] <= "2026-12-18")
        + [r for r in records if r["series"] == "ab-contract" and r["event_date"] > "2040-12-31"]
        + take("ab-contract", 7, lambda r: (r["event_date"], r["id"]), lambda r: r["amendments"] > 0 and r["event_date"] <= "2040-12-31")
        + take("ab-grant", 10, lambda r: r["id"])
    )
    for r in picks:
        r["backlog"] = True


def build(as_of: str = "2026-12-18") -> dict:
    issues: list[dict] = []
    grs = load_grs(RAW / "grs.csv")
    by_item = {g["item"]: g for g in grs}
    foia = load_foia(sorted(RAW.glob("CY20*.csv")), issues)
    contracts = load_contracts(RAW / "tigta-contracts.json", issues)
    alberta = load_alberta(RAW / "ab-environment-parks-solesource.csv", issues)
    grants = load_grants(RAW / "ab-env-grants.csv", issues)
    records = [assign_retention(r) for r in foia + contracts + alberta + grants]
    assign_boxes(records)
    mark_backlog(records)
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
        g["jurisdiction"] = "United States"
        rules[item] = g
    rules[GRANT_RULE] = {
        "item": GRANT_RULE, "title": "Grants, master set: administration of financial assistance projects",
        "group": "Finance", "disposition": "Destroy", "years": "7", "type": "Event Age",
        "event": "When all grant requirements are met",
        "authority": "Administrative Records Disposition Authority (ARDA), schedule 1986/050",
        "jurisdiction": "Alberta",
        "applied": ("Keep 7 years after all grant requirements are met, then destroy. ARDA counts financial "
                    "records by fiscal year, so the desk starts the clock when the fiscal year of the last "
                    "payment closes (March 31). Grants tied to a ministry's own mandate follow that program's "
                    "schedule instead, so landowner compensation payments were left out."),
    }
    rules[AB_RULE] = {
        "item": AB_RULE, "title": "Contracts, master set: financial agreements, cost sharing agreements, personal and service contracts",
        "group": "Finance", "disposition": "Destroy", "years": "10", "type": "Event Age",
        "event": "Expiry of contract and full satisfaction of all conditions",
        "authority": "Administrative Records Disposition Authority (ARDA), schedule 1986/050",
        "jurisdiction": "Alberta",
        "applied": ("Keep 10 years after the contract expires and all its conditions are met, then destroy. "
                    "The desk starts the clock on the latest end date across the contract and its amendments, "
                    "since an amendment can extend the contract."),
    }

    groups = defaultdict(list)
    for g in grs:
        groups[g["group"]].append({k: g[k] for k in ("item", "title", "disposition", "years", "type", "event", "authority")})

    return {
        "as_of": as_of,
        "sources": {
            "schedule": "NARA General Records Schedules, machine-implementable CSV, Transmittal 37",
            "foia": "TIGTA FOIA logs, calendar years 2022-2024",
            "contracts": "USAspending.gov contract awards funded by TIGTA, retrieved 2026-12-18",
            "grants": "Government of Alberta grant payments disclosure (Open Government Portal), Environment ministry, 2019-20 and 2022-23",
            "alberta": "Government of Alberta sole-source service contracts (Open Government Portal), Environment and Parks",
        },
        "rules": rules,
        "file_plan": [{"group": k, "items": v} for k, v in sorted(groups.items())],
        "counts": {
            "records": len(records),
            "foia": len(foia),
            "contracts": len(contracts),
            "alberta": len(alberta),
            "grants": len(grants),
            "alberta_amendments": sum(r["amendments"] for r in alberta),
            "boxes": len({r["box"] for r in records}),
            "backlog": sum(1 for r in records if r.get("backlog")),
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
    print(f"{c['records']} records ({c['foia']} request files, {c['contracts']} U.S. contracts, {c['alberta']} Alberta contracts, {c['grants']} Alberta grants) in {c['boxes']} boxes; "
          f"{len(desk['issues'])} data issues logged -> {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
