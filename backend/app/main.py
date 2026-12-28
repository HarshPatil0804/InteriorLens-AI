"""Local FastAPI application. No dependency initialization at startup."""

from fastapi import FastAPI

from .api import method_error, not_found_error, project_path_middleware, register_health
from .auth.config import build_authenticator, load_auth_settings
from .auth_api import register_auth
from .authz.context import Authenticator
from .db.config import load_database_settings
from .db.session import Database
from .projects_api import VERSION as PROJECT_VERSION, register_projects


def create_app(
    authenticator: Authenticator | None = None,
    database: Database | None = None,
) -> FastAPI:
    if authenticator is None:
        # Reads typed configuration only. No provider network call happens here.
        authenticator = build_authenticator(load_auth_settings())
    if database is None:
        # Creates an engine only. No connection opens until a route runs.
        database = Database(load_database_settings("development"))
    application = FastAPI(
        title="InteriorLens AI",
        description="Local process liveness, authenticated identity and project lifecycle only.",
        version=PROJECT_VERSION,
        debug=False,
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
        redirect_slashes=False,
    )
    application.middleware("http")(project_path_middleware)
    application.add_exception_handler(404, not_found_error)
    application.add_exception_handler(405, method_error)
    register_health(application)
    register_auth(application, authenticator)
    register_projects(application, database)
    return application


app = create_app()
