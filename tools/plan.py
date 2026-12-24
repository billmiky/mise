#!/usr/bin/env python3
"""Edit _data/meal_plan.yml, which holds this week's plan and, optionally, next week's.

    week_of: '2026-12-21'        # a Monday
    monday: dakgalbi
    next:                        # the week after, once something is planned for it
      week_of: '2026-12-28'
      tuesday: chana-masala

Nothing has to run on Monday morning: whoever reads the file picks the block whose week_of
matches (weeks() here, planFor() in assets/js/chowdown.js), and the next edit moves `next` up.

Used by the plan-*.yml workflows; settings come from the environment:
  python3 tools/plan.py add      SLUG, DAY (blank = first free day), WEEK_OF (blank = this week)
  python3 tools/plan.py remove   DAY, WEEK_OF (blank = the week at the top of the file)
  python3 tools/plan.py save     WEEK_OF, MONDAY..SUNDAY
"""
import os
import re
import sys
from datetime import date, timedelta
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


def monday_of(day):
    return day - timedelta(days=day.weekday())


def parse_week(text, default):
    """'2026-12-28' -> that Monday. Blank -> default. Anything else is an error."""
    text = str(text or "").strip()
    if not text:
        return str(default)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        raise ValueError(f"week_of must look like 2026-12-28, got {text!r}")
    if date.fromisoformat(text).weekday() != 0:
        raise ValueError(f"week_of must be a Monday, got {text}")
    return text


def weeks(plan):
    """{'2026-12-21': {'monday': 'dakgalbi', ...}, ...} for every week in the file."""
    out = {}
    for block in (plan, (plan or {}).get("next")):
        if isinstance(block, dict) and block.get("week_of"):
            out[str(block["week_of"])[:10]] = {d: block.get(d) or "" for d in DAYS if d in block}
    return out


def assemble(by_week, today):
    """Back to file form: the current week (or the last one planned) on top, next week under `next`."""
    this = str(monday_of(today))
    past = [w for w in by_week if w <= this]
    top = max(past) if past else this
    plan = {"week_of": top, **by_week.get(top, {})}
    ahead = sorted(w for w in by_week if w > this)
    if ahead:
        plan["next"] = {"week_of": ahead[0], **by_week[ahead[0]]}
    return plan


def add(plan, slug, day, week_of, today):
    by_week = weeks(plan)
    week = by_week.setdefault(week_of, {})
    day = (day or "").strip().lower()
    if day and day not in DAYS:
        raise ValueError(f"invalid day '{day}'")
    if not day:
        day = next((d for d in DAYS if not week.get(d)), None)
        if not day:
            print("All days already filled, recipe not added")
            return plan
    week[day] = slug
    return assemble(by_week, today)


def remove(plan, day, week_of, today):
    day = day.strip().lower()
    if day not in DAYS:
        raise ValueError(f"invalid day '{day}'")
    by_week = weeks(plan)
    if week_of not in by_week:
        return plan
    by_week[week_of][day] = ""
    return assemble(by_week, today)


def save(plan, picks, week_of, today):
    by_week = weeks(plan)
    by_week[week_of] = {d: (picks.get(d) or "").strip() for d in DAYS}
    return assemble(by_week, today)


def main(argv):
    env = os.environ
    path = ROOT / "_data/meal_plan.yml"
    plan = (yaml.safe_load(path.read_text(encoding="utf-8")) or {}) if path.exists() else {}
    today = date.today()
    this = monday_of(today)
    command = argv[0] if argv else ""
    try:
        if command == "add":
            plan = add(plan, env["SLUG"], env.get("DAY"), parse_week(env.get("WEEK_OF"), this), today)
        elif command == "remove":
            plan = remove(plan, env["DAY"], parse_week(env.get("WEEK_OF"), str(plan.get("week_of", this))[:10]), today)
        elif command == "save":
            plan = save(plan, {d: env.get(d.upper()) for d in DAYS}, parse_week(env.get("WEEK_OF"), this), today)
        else:
            print(__doc__)
            return 2
    except ValueError as e:
        print(f"ERROR: {e}")
        return 1
    path.write_text(yaml.dump(plan, default_flow_style=False, sort_keys=False, allow_unicode=True), encoding="utf-8")
    print(path.read_text(encoding="utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
