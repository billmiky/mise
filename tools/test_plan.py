#!/usr/bin/env python3
"""Checks for tools/plan.py. Run: python3 tools/test_plan.py"""
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import plan as P  # noqa: E402

WED = date(2026, 12, 23)
THIS, NEXT = "2026-12-21", "2026-12-28"
base = {"week_of": THIS, "monday": "a", "tuesday": ""}

# Planning next week leaves this week alone, and the other way round
p = P.add(base, "b", "friday", NEXT, WED)
assert p == {**base, "next": {"week_of": NEXT, "friday": "b"}}, p
p = P.add(p, "c", "", THIS, WED)
assert p["tuesday"] == "c" and p["next"]["friday"] == "b", p
p = P.save(p, {"monday": "z"}, THIS, WED)
assert p["monday"] == "z" and p["tuesday"] == "" and p["next"]["friday"] == "b", p
p = P.save(p, {"sunday": "s"}, NEXT, WED)
assert p["monday"] == "z" and p["next"]["sunday"] == "s" and p["next"]["friday"] == "", p

# Removing only touches the week asked for
q = P.remove(p, "Sunday", NEXT, WED)
assert q["next"]["sunday"] == "" and q["monday"] == "z", q
assert P.remove(p, "monday", "2026-01-05", WED) == p

# On Monday the next edit moves `next` up and drops the old week
q = P.add(p, "n", "monday", NEXT, date(2026, 12, 28))
assert q == {"week_of": NEXT, "monday": "n", **{d: "" for d in P.DAYS[1:6]}, "sunday": "s"}, q

# A stale plan stays on top while only next week is planned
stale = {"week_of": "2026-11-09", "thursday": "old"}
q = P.add(stale, "n", "monday", NEXT, WED)
assert q == {**stale, "next": {"week_of": NEXT, "monday": "n"}}, q
assert P.add(stale, "n", "monday", THIS, WED) == {"week_of": THIS, "monday": "n"}
assert P.add({}, "n", "", NEXT, WED) == {"week_of": THIS, "next": {"week_of": NEXT, "monday": "n"}}

# YAML may hand back a real date
assert P.weeks({"week_of": date(2026, 12, 21), "monday": None}) == {THIS: {"monday": ""}}

assert P.parse_week("", date(2026, 12, 21)) == THIS
for bad in ("2026-12-29", "next", "2026-13-01"):
    try:
        P.parse_week(bad, THIS)
    except ValueError:
        continue
    raise AssertionError(f"accepted {bad}")

print("plan: all checks passed")
