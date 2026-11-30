"""The JavaScript bundle budget (CONSTRAINTS.md, Phase 9 F11): what a first visit downloads, and
all the app's JavaScript, gzipped, against the limits in frontend/quality.json."""

import gzip
import importlib.util
import json
import random
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "bundle_budget.py"
_spec = importlib.util.spec_from_file_location("bundle_budget", SCRIPT)
bundle_budget = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bundle_budget)

INDEX = """<!doctype html><html><head>
<script type="module" crossorigin src="/assets/index-a1.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-b2.js">
<link rel="stylesheet" crossorigin href="/assets/index-c3.css">
</head><body><div id="root"></div></body></html>
"""


def incompressible(n: int) -> bytes:
    # Random bytes barely shrink under gzip, so sizes are predictable to within a few bytes.
    return random.Random(n).randbytes(n)


@pytest.fixture()
def dist(tmp_path):
    assets = tmp_path / "dist" / "assets"
    assets.mkdir(parents=True)
    (tmp_path / "dist" / "index.html").write_text(INDEX)
    (assets / "index-a1.js").write_bytes(incompressible(30_000))
    (assets / "vendor-b2.js").write_bytes(incompressible(20_000))
    (assets / "Page-d4.js").write_bytes(incompressible(40_000))  # lazy: not in index.html
    (assets / "index-c3.css").write_bytes(incompressible(90_000))  # CSS is not counted
    return tmp_path / "dist"


def budget(tmp_path, initial, total):
    path = tmp_path / "quality.json"
    path.write_text(json.dumps({"bundle_gzip_kb": {"initial": initial, "total": total}}))
    return path


@pytest.fixture()
def check(monkeypatch, capsys):
    """Runs the script's main() as the command line would, returning its exit code and output."""

    def run(dist, quality):
        monkeypatch.setattr(
            sys, "argv", ["bundle_budget.py", "--dist", str(dist), "--quality", str(quality)]
        )
        code = bundle_budget.main()
        out = capsys.readouterr()
        return SimpleNamespace(returncode=code, stdout=out.out, stderr=out.err)

    return run


def test_within_budget_passes_and_reports_both_sizes(dist, tmp_path, check):
    result = check(dist, budget(tmp_path, initial=60, total=100))
    assert result.returncode == 0, result.stderr
    # initial = the entry script and its modulepreload (about 50 kB); total adds the lazy chunk
    assert "initial JavaScript: 50." in result.stdout
    assert "all JavaScript: 90." in result.stdout


def test_the_initial_load_counts_the_entry_and_its_preloads_only(dist, tmp_path, check):
    result = check(dist, budget(tmp_path, initial=45, total=100))
    assert result.returncode == 1
    assert "initial JavaScript" in result.stderr and "over its 45 kB budget" in result.stderr


def test_lazy_chunks_count_toward_the_total(dist, tmp_path, check):
    result = check(dist, budget(tmp_path, initial=60, total=85))
    assert result.returncode == 1
    assert "all JavaScript" in result.stderr and "over its 85 kB budget" in result.stderr


def test_sizes_are_gzipped(tmp_path, check):
    assets = tmp_path / "dist" / "assets"
    assets.mkdir(parents=True)
    (tmp_path / "dist" / "index.html").write_text('<script type="module" src="/assets/a.js">')
    (assets / "a.js").write_bytes(b"const x = 1;\n" * 20_000)  # 260 kB raw, tiny gzipped
    assert len(gzip.compress((assets / "a.js").read_bytes())) < 2_000
    assert check(tmp_path / "dist", budget(tmp_path, initial=2, total=2)).returncode == 0


@pytest.mark.parametrize(
    "problem",
    ["no dist", "no entry script", "no budget"],
)
def test_a_check_that_cannot_run_exits_2_not_0(dist, tmp_path, problem, check):
    quality = budget(tmp_path, initial=60, total=100)
    if problem == "no dist":
        dist = tmp_path / "missing"
    elif problem == "no entry script":
        (dist / "index.html").write_text("<html></html>")
    else:
        quality.write_text("{}")
    assert check(dist, quality).returncode == 2
