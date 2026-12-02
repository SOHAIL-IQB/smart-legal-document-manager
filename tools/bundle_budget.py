#!/usr/bin/env python3
"""JavaScript bundle budget: what a first visit downloads, and all of the app's JavaScript.

Run after `npm run build`. Both are measured gzipped (level 9), in kB of 1,000 bytes:
- initial: the entry script and the chunks it preloads, as `dist/index.html` lists them;
- total: every `.js` file in `dist/assets`, lazy routes included.

The limits live in `frontend/quality.json` (`bundle_gzip_kb`), which CONSTRAINTS.md states and
`backend/tests/test_constraints_sync.py` keeps in step. CSS, fonts and images are not counted.

Exit codes: 0 within budget, 1 over budget, 2 the check could not run. 2 never reads as 0.

Usage: python tools/bundle_budget.py [--dist frontend/dist] [--quality frontend/quality.json]
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# The tags Vite writes for the entry and its static imports.
INITIAL = re.compile(
    r'<script[^>]*\btype="module"[^>]*\bsrc="/?([^"]+\.js)"|<link[^>]*\brel="modulepreload"[^>]*\bhref="/?([^"]+\.js)"'
)


class BudgetError(Exception):
    """The check could not run. Exit code 2, never treated as within budget."""


def gzipped_kb(path: Path) -> float:
    return len(gzip.compress(path.read_bytes(), compresslevel=9, mtime=0)) / 1000


def measure(dist: Path) -> tuple[float, float]:
    index = dist / "index.html"
    if not index.is_file():
        raise BudgetError(f"{index} not found: run `npm run build` first")
    initial = [a or b for a, b in INITIAL.findall(index.read_text())]
    if not initial:
        raise BudgetError(f"no entry script found in {index}")
    every = sorted((dist / "assets").glob("*.js"))
    if not every:
        raise BudgetError(f"no JavaScript in {dist / 'assets'}")
    return sum(gzipped_kb(dist / f) for f in initial), sum(gzipped_kb(f) for f in every)


def limits(quality: Path) -> tuple[float, float]:
    try:
        budget = json.loads(quality.read_text())["bundle_gzip_kb"]
        return float(budget["initial"]), float(budget["total"])
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise BudgetError(f"no bundle budget in {quality}: {exc!r}") from exc


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dist", type=Path, default=ROOT / "frontend" / "dist")
    parser.add_argument("--quality", type=Path, default=ROOT / "frontend" / "quality.json")
    args = parser.parse_args()
    try:
        initial_limit, total_limit = limits(args.quality)
        initial, total = measure(args.dist)
    except BudgetError as exc:
        print(f"bundle-budget: could not run: {exc}", file=sys.stderr)
        return 2

    over = []
    for name, size, limit in (
        ("initial JavaScript", initial, initial_limit),
        ("all JavaScript", total, total_limit),
    ):
        print(f"{name}: {size:.1f} kB gzip (budget {limit:g} kB)")
        if size > limit:
            over.append(f"{name} is {size:.1f} kB gzip, over its {limit:g} kB budget")
    for line in over:
        print(f"bundle-budget: {line}", file=sys.stderr)
    return 1 if over else 0


if __name__ == "__main__":
    sys.exit(main())
