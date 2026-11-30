"""CONSTRAINTS.md states the numbers; CI and the frontend config enforce them. This keeps the two in
step, so a limit can't be lowered where it is enforced while CONSTRAINTS.md (which the floor guard
watches) still shows the old one. Numbers are read with the floor guard's own parser."""

import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("floor_guard", ROOT / "scripts" / "floor_guard.py")
floor_guard = importlib.util.module_from_spec(_spec)
sys.modules["floor_guard"] = floor_guard  # its @dataclass looks itself up here
_spec.loader.exec_module(floor_guard)

CI = (ROOT / ".github" / "workflows" / "ci.yml").read_text()
QUALITY = json.loads((ROOT / "frontend" / "quality.json").read_text())


def stated(dimension: str, direction: str) -> list[float]:
    """The numbers a CONSTRAINTS.md row states as minimums or maximums, in order."""
    for line in (ROOT / "CONSTRAINTS.md").read_text().splitlines():
        if floor_guard.rule_key(line) == dimension:
            return [n for n, d in floor_guard.thresholds(line) if d == direction]
    raise AssertionError(f"CONSTRAINTS.md has no {dimension!r} row")


def test_backend_coverage_floor_is_the_one_ci_enforces():
    enforced = [float(n) for n in re.findall(r"--cov-fail-under=(\d+(?:\.\d+)?)", CI)]
    assert enforced == stated("Coverage", "min")


def test_frontend_coverage_floors_are_the_ones_vitest_enforces():
    c = QUALITY["coverage"]
    assert stated("Coverage (frontend)", "min") == [
        c["statements"],
        c["branches"],
        c["functions"],
        c["lines"],
    ]
    vite = (ROOT / "frontend" / "vite.config.ts").read_text()
    assert "thresholds: quality.coverage" in vite
    assert "npm run test:coverage" in CI


def test_bundle_budgets_are_the_ones_ci_enforces():
    b = QUALITY["bundle_gzip_kb"]
    assert stated("Bundle (frontend)", "max") == [b["initial"], b["total"]]
    assert "python scripts/bundle_budget.py" in CI
