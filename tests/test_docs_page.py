"""Phase 10 V5: the interactive API docs can't be turned against the session cookie.

The docs page shares the app's origin and loaded Swagger UI from a CDN at a floating major
version, with no integrity check: a changed script would run as any signed-in visitor. It now
loads one exact version, each file checked against its hash, and isn't served in production.
"""

from app.core.config import get_settings

PINNED = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.35.0"


def test_the_docs_load_an_exact_swagger_ui_version_checked_against_its_hashes(client):
    response = client.get("/api/docs")
    assert response.status_code == 200
    html = response.text
    assert (
        f'<script src="{PINNED}/swagger-ui-bundle.js" integrity="sha384-'
        "gjRm0bEPMeTmMh5jT2cHccIwCUZSTd8YC+j0d0sXw0MdGEfScduGpSyF3ZSSLkX9"
        + '" crossorigin="anonymous">'
    ) in html
    assert (
        f'href="{PINNED}/swagger-ui.css" integrity="sha384-'
        "WlYgdmXYOOBWL5apwjDEZwN+U3HmXSSu5R6V5aGxEcf7z+KuRNwBhoxKVN1i3D5I"
        + '" crossorigin="anonymous">'
    ) in html
    assert "swagger-ui-dist@5/" not in html
    assert "/api/openapi.json" in html


def test_production_serves_no_docs_page(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "environment", "production")
    response = client.get("/api/docs")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert "docs" not in client.get("/").json()
