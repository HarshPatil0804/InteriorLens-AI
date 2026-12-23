"""Local FastAPI application. No dependency initialization at startup."""

from fastapi import FastAPI

from .api import method_error, register_health


def create_app() -> FastAPI:
    application = FastAPI(
        title="InteriorLens AI",
        description="Local process liveness only.",
        version="2.1.0",
        debug=False,
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
        redirect_slashes=False,
    )
    application.add_exception_handler(405, method_error)
    register_health(application)
    return application


app = create_app()
