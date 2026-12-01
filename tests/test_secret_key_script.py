"""Phase 10 V5: each Docker install signs sessions with its own key, not the published default.

docker-compose.yml sets no SECRET_KEY, so the API container ran with the development key that is
in this repository, and anyone could sign a session for any account. The container now creates a
key on first start and keeps it in its state volume (scripts/ensure_secret_key.py).
"""

import stat

from app.core.config import DEV_SECRET_KEY
from scripts.ensure_secret_key import ensure


def test_creates_a_long_random_key_readable_only_by_its_owner(tmp_path):
    path = tmp_path / "state" / "secret_key"
    key = ensure(path)
    assert len(key) >= 64
    assert key != DEV_SECRET_KEY
    assert path.read_text() == key
    assert stat.S_IMODE(path.stat().st_mode) == 0o600


def test_the_same_install_keeps_its_key_so_sessions_survive_a_restart(tmp_path):
    path = tmp_path / "secret_key"
    assert ensure(path) == ensure(path)


def test_two_installs_get_different_keys(tmp_path):
    assert ensure(tmp_path / "a") != ensure(tmp_path / "b")


def test_an_empty_key_file_is_replaced_not_used(tmp_path):
    path = tmp_path / "secret_key"
    path.write_text("\n")
    assert len(ensure(path)) >= 64
