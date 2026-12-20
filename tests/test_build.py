import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import build_desk as b  # noqa: E402

DESK = b.build()


def test_counts_match_sources():
    c = DESK["counts"]
    assert c["foia"] == 1013
    assert c["contracts"] == 622
    assert c["alberta"] == 533
    assert c["grants"] == 431
    assert c["records"] == c["foia"] + c["contracts"] + c["alberta"] + c["grants"]
    assert c["schedule_items"] == 322


def test_ids_are_unique():
    ids = [r["id"] for r in DESK["records"]]
    assert len(ids) == len(set(ids))


def test_foia_rule_is_six_years_after_closing():
    r = next(r for r in DESK["records"] if r["series"] == "foia")
    assert r["rule"] == "GRS 4.2.020"
    ev = date.fromisoformat(r["event_date"])
    assert date.fromisoformat(r["eligible_date"]) == ev.replace(year=ev.year + 6)


def test_contract_rule_uses_performance_end():
    r = next(r for r in DESK["records"] if r["series"] == "contract")
    assert r["rule"] == "GRS 1.1.010"
    ev = date.fromisoformat(r["event_date"])
    assert date.fromisoformat(r["eligible_date"]) == ev.replace(year=ev.year + 6)


def test_leap_day_rolls_to_feb_28():
    assert b.add_years(date(2024, 2, 29), 6) == date(2030, 2, 28)


def test_rules_come_from_the_schedule():
    grs = {g["item"]: g for g in b.load_grs(b.RAW / "grs.csv")}
    assert grs["GRS 1.1.010"]["years"] == "6"
    assert grs["GRS 1.1.010"]["authority"] == "DAA-GRS-2013-0003-0001"
    # The schedule itself flags 4.2.020 as not machine-implementable.
    assert "not machine-implementable" in grs["GRS 4.2.020"]["comments"]


def test_boxes_hold_at_most_forty_and_never_mix_series():
    boxes = {}
    for r in DESK["records"]:
        boxes.setdefault(r["box"], []).append(r)
    for name, recs in boxes.items():
        assert len(recs) <= b.BOX_SIZE
        assert len({r["series"] for r in recs}) == 1
        assert len({r["event_date"][:4] for r in recs}) == 1


def test_unreadable_rows_are_logged_not_dropped_silently():
    assert any("unreadable closed date" in i["issue"] for i in DESK["issues"])


def test_sentence_case_keeps_acronyms_and_drops_tags():
    assert b.sentence("IGF::OT::IGF FOR OTHER FUNCTIONS TIGTA HQ COPIER") == "TIGTA HQ copier"
    assert b.sentence("irs records") == "IRS records"


def test_output_file_matches_build():
    built = json.loads(b.OUT.read_text())
    assert built["counts"] == json.loads(json.dumps(DESK["counts"]))


def test_alberta_amendments_are_filed_with_their_contract():
    ab = [r for r in DESK["records"] if r["series"] == "ab-contract"]
    assert not any(r["id"].lower().endswith("(a)") for r in ab)
    assert sum(r["amendments"] for r in ab) == DESK["counts"]["alberta_amendments"] > 0


def test_alberta_rule_is_ten_years_after_expiry():
    r = next(r for r in DESK["records"] if r["series"] == "ab-contract")
    ev = date.fromisoformat(r["event_date"])
    assert r["rule"] == "ARDA 0685"
    assert date.fromisoformat(r["eligible_date"]) == ev.replace(year=ev.year + 10)


def test_alberta_files_carry_no_vendor_names():
    header = (b.RAW / "ab-environment-parks-solesource.csv").read_text().splitlines()[0]
    assert "vendor" not in header.lower()


def test_grant_clock_starts_at_fiscal_year_end_and_runs_seven_years():
    g = [r for r in DESK["records"] if r["series"] == "ab-grant"]
    for r in g:
        fy_start = int(r["id"].split("-")[1])
        assert r["event_date"] == f"{fy_start + 1}-03-31"
        assert r["eligible_date"] == f"{fy_start + 8}-03-31"
        assert r["rule"] == "ARDA 0715"


def test_grants_carry_no_recipient_names_and_no_landowner_compensation():
    text = (b.RAW / "ab-env-grants.csv").read_text()
    assert "recipient" not in text.splitlines()[0].lower()
    assert "SURFACE RIGHTS" not in text


def test_backlog_is_sixty_real_records_including_the_bad_dates():
    back = [r for r in DESK["records"] if r.get("backlog")]
    assert len(back) == DESK["counts"]["backlog"] == 60
    assert {r["series"] for r in back} == {"foia", "contract", "ab-contract", "ab-grant"}
    assert sum(1 for r in back if r["event_date"] > "2040-12-31") == 3
    assert all(r["box"] for r in back)


def test_grant_dates_are_normalised_to_iso():
    for r in DESK["records"]:
        if r["series"] == "ab-grant":
            assert date.fromisoformat(r["start_date"]) <= date.fromisoformat(r["last_payment"])
