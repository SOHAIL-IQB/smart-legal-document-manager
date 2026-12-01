FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# /app/state holds this install's session-signing key (scripts/ensure_secret_key.py); Compose
# mounts a volume there so the key survives restarts.
RUN useradd --create-home --uid 10001 appuser && mkdir /app/state && chown appuser /app/state
USER appuser

EXPOSE 8000

# --proxy-headers: trust X-Forwarded-For only from FORWARDED_ALLOW_IPS (uvicorn reads that variable;
#   default 127.0.0.1,::1). Set it to the hosting proxy's address or network. Never "*":
#   then uvicorn uses the left-most X-Forwarded-For entry, which clients can forge.
# --no-server-header: don't announce the server software (OWASP HTTP Headers Cheat Sheet).
# --no-access-log: the app writes its own JSON access line per request, with the request ID.
# No SECRET_KEY given: use this install's own key, created on first start, never the development
#   default published in the repository (anyone could sign sessions with that one).
CMD ["sh", "-c", "set -e; if [ -z \"${SECRET_KEY:-}\" ]; then SECRET_KEY=$(python -m scripts.ensure_secret_key /app/state/secret_key); export SECRET_KEY; fi; alembic upgrade head; exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --no-server-header --no-access-log"]
