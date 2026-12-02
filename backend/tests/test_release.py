"""The version the API reports is the newest release in CHANGELOG.md (Phase 10 V9)."""

import re
from pathlib import Path

from app.core.config import get_settings

CHANGELOG = Path(__file__).resolve().parents[2] / "CHANGELOG.md"


def newest_release() -> str:
    match = re.search(r"^## \[(\d+\.\d+\.\d+)\]", CHANGELOG.read_text(), re.MULTILINE)
    assert match, "no released version heading in CHANGELOG.md"
    return match.group(1)


def test_the_api_reports_the_newest_released_version(client):
    assert get_settings().app_version == newest_release()
    assert client.get("/api/openapi.json").json()["info"]["version"] == newest_release()
