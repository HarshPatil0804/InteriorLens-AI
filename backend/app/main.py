"""Local FastAPI application. No dependency initialization at startup."""

from fastapi import FastAPI

from .api import method_error, register_health
from .auth.config import build_authenticator, load_auth_settings
from .auth_api import VERSION as AUTH_VERSION, register_auth
from .authz.context import Authenticator


def create_app(authenticator: Authenticator | None = None) -> FastAPI:
    if authenticator is None:
        # Reads typed configuration only. No provider network call happens here.
        authenticator = build_authenticator(load_auth_settings())
    application = FastAPI(
        title="InteriorLens AI",
        description="Local process liveness and authenticated identity only.",
        version=AUTH_VERSION,
        debug=False,
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
        redirect_slashes=False,
    )
    application.add_exception_handler(405, method_error)
    register_health(application)
    register_auth(application, authenticator)
    return application


app = create_app()
