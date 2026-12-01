from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse, JSONResponse

from app.api.router import api_router
from app.core import metrics
from app.core.config import get_settings
from app.core.errors import NotFoundError, error_body, register_exception_handlers
from app.core.headers import SecurityHeadersMiddleware
from app.core.limits import BodySizeLimitMiddleware
from app.core.logging import RequestContextMiddleware, configure_logging

settings = get_settings()

configure_logging(settings.log_level)


# Swagger UI at one exact version, each file checked against its hash (Subresource Integrity). The
# docs page shares the session cookie's origin, so a changed script from the CDN could act as any
# signed-in visitor. The hashes are of the files in the npm package swagger-ui-dist@5.35.0, which
# the CDN serves unchanged (checked byte for byte, Phase 10 V5).
SWAGGER_UI = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.35.0"
SWAGGER_JS = (
    f"{SWAGGER_UI}/swagger-ui-bundle.js",
    "sha384-gjRm0bEPMeTmMh5jT2cHccIwCUZSTd8YC+j0d0sXw0MdGEfScduGpSyF3ZSSLkX9",
)
SWAGGER_CSS = (
    f"{SWAGGER_UI}/swagger-ui.css",
    "sha384-WlYgdmXYOOBWL5apwjDEZwN+U3HmXSSu5R6V5aGxEcf7z+KuRNwBhoxKVN1i3D5I",
)


def swagger_page(openapi_url: str, title: str) -> HTMLResponse:
    (js, js_hash), (css, css_hash) = SWAGGER_JS, SWAGGER_CSS
    html = bytes(
        get_swagger_ui_html(
            openapi_url=openapi_url, title=title, swagger_js_url=js, swagger_css_url=css
        ).body
    ).decode()
    for tag, checked in (
        (
            f'<script src="{js}">',
            f'<script src="{js}" integrity="{js_hash}" crossorigin="anonymous">',
        ),
        (f'href="{css}">', f'href="{css}" integrity="{css_hash}" crossorigin="anonymous">'),
    ):
        if html.count(tag) != 1:  # FastAPI changed its template: never serve the page unchecked
            raise RuntimeError(f"Swagger UI page: expected one {tag!r}")
        html = html.replace(tag, checked)
    return HTMLResponse(html)


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        docs_url=None,  # served below: pinned assets, and none in production
        openapi_url=f"{settings.api_prefix}/openapi.json",
        redoc_url=None,
    )

    # Added first, so it runs inside CORS: a 413 still carries CORS headers the browser can read.
    # It runs before any route reads the body (review finding R1).
    app.add_middleware(BodySizeLimitMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    )
    register_exception_handlers(app)
    # Request IDs and access logs wrap CORS and the body limit, so even 413s and preflights get
    # an ID; the security headers wrap everything (added last = outermost).
    app.add_middleware(RequestContextMiddleware)
    # Added last, so it is outermost: every response, including CORS preflights and 413s,
    # gets the security headers (review finding R8).
    app.add_middleware(SecurityHeadersMiddleware)

    app.include_router(api_router, prefix=settings.api_prefix)

    @app.get(metrics.METRICS_PATH, include_in_schema=False)
    def prometheus_metrics(request: Request) -> Response:
        if not metrics.authorized(request.headers.get("authorization")):
            return JSONResponse(
                status_code=401, content=error_body("unauthorized", "Metrics need a valid token.")
            )
        body, content_type = metrics.exposition()
        return Response(content=body, media_type=content_type)

    @app.get(f"{settings.api_prefix}/docs", include_in_schema=False)
    def docs() -> HTMLResponse:
        # Read per request, like HSTS, so production never serves it whatever built the app.
        if get_settings().environment == "production":
            raise NotFoundError("No such page.")
        return swagger_page(f"{settings.api_prefix}/openapi.json", f"{settings.app_name} API")

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, str]:
        answer = {"message": f"{settings.app_name} API is running"}
        if get_settings().environment != "production":
            answer["docs"] = f"{settings.api_prefix}/docs"
        return answer

    return app


app = create_app()
