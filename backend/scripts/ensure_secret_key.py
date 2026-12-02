"""Print this install's session-signing key, creating it on first use (Phase 10 V5).

The API container runs this when no SECRET_KEY is set (Dockerfile). Without it, every install
started with `docker compose up` signed sessions with the development default, which is published
in this repository, so anyone could sign a session for any account. The key lives in the API's
state volume, so sessions survive restarts, and is readable only by the API's user.

Usage: python -m scripts.ensure_secret_key /app/state/secret_key
"""

import os
import secrets
import sys
from pathlib import Path


def ensure(path: Path) -> str:
    """The key stored at `path`, after writing a new random one if there is none."""
    if path.exists() and path.read_text().strip():
        return path.read_text().strip()
    path.parent.mkdir(parents=True, exist_ok=True)
    key = secrets.token_urlsafe(48)  # 64 characters, 384 bits
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as file:
        file.write(key)
    os.chmod(path, 0o600)  # also when the file existed empty with wider permissions
    return key


if __name__ == "__main__":
    print(ensure(Path(sys.argv[1])))
