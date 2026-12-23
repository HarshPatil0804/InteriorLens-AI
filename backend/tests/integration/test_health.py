import builtins
import os
import socket
import sqlite3
import subprocess
import sys
from pathlib import Path
from uuid import UUID

import httpx
import pytest

from backend.app import api
from backend.app.main import create_app

SECRET = "private-canary"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(anyio_backend):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=create_app()), base_url="http://local",
        trust_env=False,
    ) as session:
        yield session


def check_error(response, status, code):
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["contract-version"] == "2.1.0"
    assert response.headers["content-type"] == "application/json"
    assert set(response.json()) == {"error"}
    error = response.json()["error"]
    assert set(error) == {"code", "message", "correlationId", "recoverable"}
    assert error["code"] == code and error["message"]
    assert UUID(error["correlationId"]).version == 4
    assert isinstance(error["recoverable"], bool)
    for marker in (SECRET, "Traceback", "RuntimeError", "Users", "PROJECTS"):
        assert marker not in response.text


@pytest.mark.anyio
@pytest.mark.parametrize("headers", [{}, {"Contract-Version": "2.1.0"}])
async def test_anonymous_success(client, headers):
    response = await client.get("/health", headers=headers)
    assert response.status_code == 200
    assert response.content == b'{"status":"ok"}'
    assert response.headers["content-type"] == "application/json"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["contract-version"] == "2.1.0"


@pytest.mark.anyio
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE"])
async def test_methods(client, method):
    response = await client.request(method, "/health")
    check_error(response, 405, "METHOD_NOT_ALLOWED")
    assert response.headers["allow"] == "GET"


@pytest.mark.anyio
async def test_head(client):
    response = await client.head("/health")
    assert response.status_code == 405 and not response.content
    assert response.headers["allow"] == "GET"


@pytest.mark.anyio
async def test_bad_inputs(client):
    for response in [
        await client.get("/health?key=private-canary"),
        await client.request("GET", "/health", content=b" "),
        await client.get("/health", headers={"Contract-Version": "2.0.0"}),
        await client.get("/health", headers={"Contract-Version": SECRET}),
        await client.get("/health", headers=[("Contract-Version", "2.1.0")] * 2),
    ]:
        check_error(response, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_handled_failure(client, monkeypatch, caplog):
    def fail():
        raise RuntimeError(r"C:\Users\private-canary")

    monkeypatch.setattr(api, "liveness", fail)
    response = await client.get("/health")
    check_error(response, 500, "INTERNAL_ERROR")
    assert SECRET not in caplog.text


@pytest.mark.anyio
async def test_no_public_extras(client):
    for route in ("/docs", "/redoc", "/openapi.json", "/ready", "/health/"):
        assert (await client.get(route)).status_code == 404
    result = await client.get("/health", headers={"Origin": "https://example.invalid"})
    assert "access-control-allow-origin" not in result.headers


@pytest.mark.anyio
async def test_startup_and_probe_are_independent(monkeypatch):
    calls = []

    def forbidden(*args, **kwargs):
        calls.append("unexpected external access")
        raise AssertionError("unexpected external access")

    app = create_app()
    with monkeypatch.context() as patch:
        for obj, name in (
            (builtins, "open"), (Path, "open"), (sqlite3, "connect"),
            (socket.socket, "connect"), (subprocess, "Popen"), (os, "getenv"),
        ):
            patch.setattr(obj, name, forbidden)
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), trust_env=False,
            ) as session:
                response = await session.get("http://local/health")
    assert not calls
    assert response.status_code == 200
    assert not {"torch", "onnxruntime", "cv2", "pynvml"}.intersection(sys.modules)
