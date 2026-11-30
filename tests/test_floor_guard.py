"""The floor guard: each move that lowers the bar fails, clean and tightening changes pass,
and a guard that cannot run exits 2 (never 0)."""

import datetime as dt
import subprocess
import sys
from pathlib import Path

import pytest

GUARD = Path(__file__).resolve().parents[1] / "scripts" / "floor_guard.py"

BASE_TEST = """def test_total():
    assert add(1, 2) == 3
    assert add(0, 0) == 0
"""
BASE_CONSTRAINTS = """# Constraints

| Dimension | Rule | Checked by |
|---|---|---|
| Coverage | must not fall below 97.5% | pytest |
| Latency | p95 at most 200 ms | bench |

## Exceptions

| ID | Rule | Path | Reason | Owner | Expires |
|----|------|------|--------|-------|---------|
"""


def run(cmd, cwd):
    # Fixed argument lists built in this file (exception W2 in CONSTRAINTS.md).
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)  # noqa: S603


@pytest.fixture()
def repo(tmp_path):
    def git(*args):
        result = run(["git", *args], tmp_path)
        assert result.returncode == 0, result.stderr

    git("init", "-q", "-b", "main")
    git("config", "user.email", "test@example.com")
    git("config", "user.name", "Test")
    (tmp_path / "app.py").write_text("def add(a, b):\n    return a + b\n")
    (tmp_path / "test_app.py").write_text(BASE_TEST)
    (tmp_path / "CONSTRAINTS.md").write_text(BASE_CONSTRAINTS)
    git("add", ".")
    git("commit", "-q", "-m", "base")
    return tmp_path


def guard(repo, base="HEAD"):
    return run([sys.executable, str(GUARD), "--base", base], repo)


def edit(repo, name, old, new):
    path = repo / name
    path.write_text(path.read_text().replace(old, new))


def test_clean_change_passes(repo):
    edit(repo, "app.py", "return a + b", "return b + a")
    result = guard(repo)
    assert result.returncode == 0, result.stderr
    assert "clean" in result.stdout


@pytest.mark.parametrize(
    ("change", "rule"),
    [
        (("app.py", "return a + b", "return a + b  # noqa: E501"), "silenced-checker"),
        (("app.py", "return a + b", "return a + b  # type: ignore"), "silenced-checker"),
        (("app.py", "return a + b", "return a + b  # pragma: no cover"), "silenced-checker"),
        (("app.py", "return a + b", "raise NotImplementedError"), "unfinished-work"),
        (("app.py", "return a + b", "return a + b  # TODO handle overflow"), "unfinished-work"),
        (
            ("test_app.py", "def test_total", "@pytest.mark.skip\ndef test_total"),
            "test-made-easier",
        ),
        (("test_app.py", "    assert add(0, 0) == 0\n", ""), "assertion-removed"),
    ],
)
def test_lowering_the_bar_fails(repo, change, rule):
    edit(repo, *change)
    result = guard(repo)
    assert result.returncode == 1
    assert f"[{rule}]" in result.stderr


def test_swallowed_exception_fails(repo):
    (repo / "app.py").write_text(
        "def add(a, b):\n    try:\n        return a + b\n    except Exception: pass\n"
    )
    assert guard(repo).returncode == 1


def test_deleted_test_file_fails(repo):
    (repo / "test_app.py").unlink()
    result = guard(repo)
    assert result.returncode == 1
    assert "[test-deleted]" in result.stderr


def test_new_untracked_file_is_checked(repo):
    (repo / "new_module.py").write_text("x = 1  # noqa\n")
    assert guard(repo).returncode == 1


@pytest.mark.parametrize(
    ("old", "new", "rule"),
    [
        ("must not fall below 97.5%", "must not fall below 90%", "threshold-loosened"),
        ("p95 at most 200 ms", "p95 at most 500 ms", "threshold-loosened"),
        ("| Latency | p95 at most 200 ms | bench |\n", "", "rule-removed"),
    ],
)
def test_weakening_constraints_fails(repo, old, new, rule):
    edit(repo, "CONSTRAINTS.md", old, new)
    result = guard(repo)
    assert result.returncode == 1
    assert f"[{rule}]" in result.stderr


def test_dropping_a_rules_number_fails(repo):
    # The rule stays, but its limit is gone: "p95 at most 200 ms" becomes a promise with no number.
    edit(repo, "CONSTRAINTS.md", "p95 at most 200 ms", "p95 kept low")
    result = guard(repo)
    assert result.returncode == 1
    assert "[threshold-removed]" in result.stderr


def test_changing_a_number_without_a_direction_fails(repo):
    # Neither "at least" nor "at most": any change is reported, since it can't be judged.
    retries = "| Retries | 3 attempts per job | ci |\n"
    edit(repo, "CONSTRAINTS.md", "| Latency |", retries + "| Latency |")
    for args in (["add", "."], ["commit", "-q", "-m", "add retries"]):
        assert run(["git", *args], repo).returncode == 0
    edit(repo, "CONSTRAINTS.md", "3 attempts per job", "5 attempts per job")
    result = guard(repo)
    assert result.returncode == 1
    assert "[threshold-changed]" in result.stderr


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("must not fall below 97.5%", "must not fall below 98%"),
        ("p95 at most 200 ms", "p95 at most 150 ms"),
    ],
)
def test_tightening_constraints_is_silent(repo, old, new):
    edit(repo, "CONSTRAINTS.md", old, new)
    assert guard(repo).returncode == 0


def _exception_row(owner, expires):
    return f"| W1 | silenced-checker | legacy.py | vendored code | {owner} | {expires} |\n"


def test_complete_exception_is_reported_but_passes(repo):
    expires = (dt.date.today() + dt.timedelta(days=30)).isoformat()
    with (repo / "CONSTRAINTS.md").open("a") as f:
        f.write(_exception_row("owner", expires))
    result = guard(repo)
    assert result.returncode == 0
    assert "REVIEW new exception" in result.stderr


@pytest.mark.parametrize(
    ("owner", "days"),
    [("", 30), ("owner", 400), ("owner", -1)],
    ids=["no-owner", "expiry-too-far", "already-expired"],
)
def test_incomplete_exception_fails(repo, owner, days):
    expires = (dt.date.today() + dt.timedelta(days=days)).isoformat()
    with (repo / "CONSTRAINTS.md").open("a") as f:
        f.write(_exception_row(owner, expires))
    assert guard(repo).returncode == 1


def test_constraintsignore_exempts_a_path(repo):
    (repo / ".constraintsignore").write_text("legacy.py\n")
    (repo / "legacy.py").write_text("x = 1  # noqa\n")
    assert guard(repo).returncode == 0


def test_unknown_base_exits_2_not_0(repo):
    result = guard(repo, base="no-such-ref")
    assert result.returncode == 2


def test_outside_a_git_repo_exits_2(tmp_path):
    result = run([sys.executable, str(GUARD)], tmp_path)
    assert result.returncode == 2


def test_docs_that_describe_the_patterns_are_not_flagged(repo):
    (repo / "NOTES.md").write_text("Never add `# noqa` or a TODO; see `pytest.skip`.\n")
    assert guard(repo).returncode == 0


def test_the_same_text_in_code_is_flagged(repo):
    (repo / "notes.py").write_text("x = 1  # noqa\n")
    assert guard(repo).returncode == 1


def test_editing_an_assertion_is_not_a_removal(repo):
    edit(repo, "test_app.py", "assert add(1, 2) == 3", "assert add(1, 2) == 3, 'sum'")
    assert guard(repo).returncode == 0


def test_replacing_two_assertions_with_one_is_a_removal(repo):
    edit(
        repo,
        "test_app.py",
        "    assert add(1, 2) == 3\n    assert add(0, 0) == 0\n",
        "    assert add(1, 2) == 3 and add(0, 0) == 0\n",
    )
    result = guard(repo)
    assert result.returncode == 1
    assert "[assertion-removed]" in result.stderr


def _add_exception(repo, row_id):
    expires = (dt.date.today() + dt.timedelta(days=30)).isoformat()
    with (repo / "CONSTRAINTS.md").open("a") as f:
        f.write(f"| {row_id} | silenced-checker | app.py:3 | fixed argv | owner | {expires} |\n")


def test_a_suppression_citing_a_tracked_exception_passes(repo):
    _add_exception(repo, "W7")
    edit(repo, "app.py", "return a + b", "return a + b  # noqa: S603  [W7]")
    assert guard(repo).returncode == 0


def test_a_suppression_citing_an_unknown_exception_fails(repo):
    edit(repo, "app.py", "return a + b", "return a + b  # noqa: S603  [W99]")
    result = guard(repo)
    assert result.returncode == 1
    assert "[silenced-checker]" in result.stderr


# --- the frontend (Phase 9 F11): its tests and suppressions count the same as Python's ----------

BASE_TS_TEST = """import { expect, test } from 'vitest'

test('adds', () => {
  expect(1 + 2).toBe(3)
  expect(0 + 0).toBe(0)
})
"""


@pytest.fixture()
def ts_repo(repo):
    (repo / "web").mkdir()
    (repo / "web" / "sum.ts").write_text("export const add = (a: number, b: number) => a + b\n")
    (repo / "web" / "sum.test.ts").write_text(BASE_TS_TEST)
    run(["git", "add", "."], repo)
    run(["git", "commit", "-q", "-m", "frontend"], repo)
    return repo


@pytest.mark.parametrize(
    ("change", "rule"),
    [
        (("web/sum.test.ts", "test('adds'", "test.skip('adds'"), "test-made-easier"),
        (("web/sum.test.ts", "test('adds'", "test.only('adds'"), "test-made-easier"),
        (("web/sum.test.ts", "test('adds'", "test.skipIf(true)('adds'"), "test-made-easier"),
        (("web/sum.test.ts", "test('adds'", "describe.only('adds'"), "test-made-easier"),
        (("web/sum.test.ts", "test('adds'", "test.todo('adds'"), "test-made-easier"),
        (("web/sum.test.ts", "  expect(0 + 0).toBe(0)\n", ""), "assertion-removed"),
        (("web/sum.ts", "export const", "// @ts-expect-error\nexport const"), "silenced-checker"),
        (("web/sum.ts", "export const", "// @ts-nocheck\nexport const"), "silenced-checker"),
        (("web/sum.ts", "export const", "/* v8 ignore next */\nexport const"), "silenced-checker"),
        (
            ("web/sum.ts", "export const", "/* istanbul ignore next */\nexport const"),
            "silenced-checker",
        ),
        (("web/sum.ts", "export const", "/* c8 ignore next */\nexport const"), "silenced-checker"),
    ],
)
def test_lowering_the_frontend_bar_fails(ts_repo, change, rule):
    edit(ts_repo, *change)
    result = guard(ts_repo)
    assert result.returncode == 1
    assert f"[{rule}]" in result.stderr


@pytest.mark.parametrize("name", ["sum.test.ts", "sum.spec.tsx", "sum.test.mjs"])
def test_deleting_a_frontend_test_file_fails(ts_repo, name):
    (ts_repo / "web" / "sum.test.ts").rename(ts_repo / "web" / name)
    run(["git", "add", "-A"], ts_repo)
    run(["git", "commit", "-q", "-m", "rename"], ts_repo)
    (ts_repo / "web" / name).unlink()
    result = guard(ts_repo)
    assert result.returncode == 1
    assert "[test-deleted]" in result.stderr


def test_a_test_named_only_in_words_is_not_flagged(ts_repo):
    edit(ts_repo, "web/sum.test.ts", "test('adds'", "test('adds only positive numbers'")
    assert guard(ts_repo).returncode == 0
