"""Phase 03B.2 project lifecycle API: contract, validation, authorization and isolation.

All identities, tokens and databases are synthetic and disposable.
"""

from __future__ import annotations

import secrets
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import event, text

from backend.app.auth.supabase import VerifiedIdentity
from backend.app.authz.access import create_project as create_project_row
from backend.app.authz.access import create_room as create_room_row
from backend.app.authz.access import get_room as get_room_row
from backend.app.authz.context import OwnerContext, UnconfiguredAuthenticator
from backend.app.authz.errors import NotFoundError
from backend.app.db.session import Database
from backend.app.main import create_app

SUB_A = "11111111-1111-4111-8111-111111111111"
SUB_B = "22222222-2222-4222-8222-222222222222"
TOKEN_A = "token-a-canary"
TOKEN_B = "token-b-canary"
EMAIL_A = "a@example.test"
EMAIL_B = "b@example.test"


class FakeAuthenticator:
    def __init__(self, identities: dict[str, VerifiedIdentity]) -> None:
        self.identities = identities

    def identify(self, request: object) -> VerifiedIdentity | None:
        headers = request.headers  # type: ignore[attr-defined]
        values = headers.getlist("authorization")
        if len(values) != 1:
            return None
        scheme, separator, token = values[0].partition(" ")
        if not separator or scheme.lower() != "bearer" or not token:
            return None
        return self.identities.get(token)

    def authenticate(self, request: object) -> OwnerContext | None:
        identity = self.identify(request)
        return identity.owner if identity is not None else None


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def authenticator() -> FakeAuthenticator:
    return FakeAuthenticator({
        TOKEN_A: VerifiedIdentity(OwnerContext(SUB_A, "trusted-session"), EMAIL_A),
        TOKEN_B: VerifiedIdentity(OwnerContext(SUB_B, "trusted-session"), EMAIL_B),
    })


@pytest.fixture
def app(authenticator: FakeAuthenticator, database: Database):
    return create_app(authenticator, database)


@pytest.fixture
async def client(app):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://local", trust_env=False,
    ) as session:
        yield session


def headers(token: str, version: str | None = "3.0.0") -> dict[str, str]:
    result = {"Authorization": f"Bearer {token}"}
    if version is not None:
        result["Contract-Version"] = version
    return result


def check_resource_error(response: httpx.Response, status: int, code: str) -> None:
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["contract-version"] == "3.0.0"
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["vary"] == "Authorization"
    assert response.headers["content-type"].startswith("application/json")
    assert "access-control-allow-origin" not in response.headers
    body = response.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert set(error) == {"code", "message", "correlationId", "recoverable"}
    assert error["code"] == code and error["message"]
    assert len(error["correlationId"]) == 32
    assert isinstance(error["recoverable"], bool)


def room_payload(name: str = "Synthetic room") -> dict[str, object]:
    return {
        "name": name,
        "original_file_id": secrets.token_hex(16),
        "original_sha256": "a" * 64,
        "oriented_sha256": "b" * 64,
        "source_width": 1200,
        "source_height": 900,
        "width": 1200,
        "height": 900,
    }


async def create_project(client: httpx.AsyncClient, token: str = TOKEN_A, **fields: Any) -> dict[str, Any]:
    payload = {"name": "Project", **fields}
    response = await client.post("/projects", headers=headers(token), json=payload)
    assert response.status_code == 201, response.text
    return response.json()["project"]


@pytest.mark.anyio
async def test_unauthenticated_project_requests_fail_closed(client, authenticator) -> None:
    calls = [
        ("GET", "/projects"),
        ("POST", "/projects"),
        ("GET", "/projects/missing"),
        ("PATCH", "/projects/missing"),
        ("DELETE", "/projects/missing"),
    ]
    for method, path in calls:
        response = await client.request(method, path, headers={"Contract-Version": "3.0.0"})
        check_resource_error(response, 401, "UNAUTHENTICATED")
        assert response.headers["www-authenticate"] == "Bearer"
        response = await client.request(
            method, path, headers={**headers("not-a-token"), "X-Owner-Id": SUB_A}
        )
        check_resource_error(response, 401, "UNAUTHENTICATED")
        assert TOKEN_A not in response.text and SUB_A not in response.text
    unconfigured = create_app(UnconfiguredAuthenticator(), client._transport.app.state.database)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=unconfigured), base_url="http://local", trust_env=False) as denied:
        check_resource_error(await denied.get("/projects", headers=headers(TOKEN_A)), 401, "UNAUTHENTICATED")


@pytest.mark.anyio
async def test_authentication_precedes_version_validation(client) -> None:
    for version in (None, "1.0.0", "3.0.0"):
        response = await client.get("/projects", headers=headers("bad-token", version))
        check_resource_error(response, 401, "UNAUTHENTICATED")


@pytest.mark.anyio
async def test_project_routes_require_exact_contract_version(client) -> None:
    for version in (None, "2.0.0", "2.1.0", "2.3.0", "3.0.1", TOKEN_A):
        response = await client.get("/projects", headers=headers(TOKEN_A, version))
        check_resource_error(response, 400, "INVALID_REQUEST")
    duplicate = [*headers(TOKEN_A).items(), ("Contract-Version", "3.0.0")]
    check_resource_error(await client.get("/projects", headers=duplicate), 400, "INVALID_REQUEST")
    response = await client.post(
        "/projects", headers=headers(TOKEN_A, None), json={"name": "No version"}
    )
    check_resource_error(response, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_create_project_returns_contract_shape_and_uses_trusted_owner(client) -> None:
    response = await client.post(
        "/projects",
        headers={**headers(TOKEN_A), "X-Owner-Id": SUB_B},
        json={"name": "Living room plan", "description": "Client A"},
    )
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["contract-version"] == "3.0.0"
    assert "access-control-allow-origin" not in response.headers
    assert TOKEN_A not in response.text and EMAIL_A not in response.text
    body = response.json()
    assert set(body) == {"project"}
    project = body["project"]
    assert set(project) == {
        "id", "name", "description", "createdAt", "updatedAt",
        "createdBy", "status", "metadata",
    }
    assert project["name"] == "Living room plan"
    assert project["description"] == "Client A"
    assert project["createdBy"] == SUB_A
    assert project["status"] == "active"
    assert project["metadata"] == {"roomCount": 0, "variantCount": 0, "tags": []}
    assert str(UUID(project["id"])) == project["id"]


@pytest.mark.anyio
async def test_unset_optional_description_is_omitted_and_reserved_fields_stay_absent(client) -> None:
    project = await create_project(client, TOKEN_A, name="No description")
    required_fields = {
        "id", "name", "createdAt", "updatedAt", "createdBy", "status", "metadata",
    }
    assert set(project) == required_fields
    assert "description" not in project
    assert "clientName" not in project and "thumbnailRef" not in project
    assert project["metadata"] == {"roomCount": 0, "variantCount": 0, "tags": []}
    assert project["createdBy"] == SUB_A and project["status"] == "active"

    read = await client.get(f"/projects/{project['id']}", headers=headers(TOKEN_A))
    assert read.status_code == 200
    assert set(read.json()) == {"project", "rooms", "variants"}
    assert set(read.json()["project"]) == required_fields
    assert "description" not in read.json()["project"]
    assert read.json()["rooms"] == [] and read.json()["variants"] == []

    listing = await client.get("/projects", headers=headers(TOKEN_A))
    assert listing.status_code == 200
    assert len(listing.json()["projects"]) == 1
    assert set(listing.json()["projects"][0]) == required_fields
    assert "description" not in listing.json()["projects"][0]

    described = await client.patch(
        f"/projects/{project['id']}", headers=headers(TOKEN_A), json={"description": "Optional text"}
    )
    assert described.status_code == 200
    assert set(described.json()["project"]) == required_fields | {"description"}
    assert described.json()["project"]["description"] == "Optional text"
    assert "clientName" not in described.json()["project"]
    assert "thumbnailRef" not in described.json()["project"]

    cleared = await client.patch(
        f"/projects/{project['id']}", headers=headers(TOKEN_A), json={"description": None}
    )
    assert cleared.status_code == 200
    assert set(cleared.json()["project"]) == required_fields
    assert "description" not in cleared.json()["project"]


@pytest.mark.anyio
@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"name": ""},
        {"name": "   "},
        {"name": "Bad\nname"},
        {"name": "x" * 121},
        {"name": "Valid", "unknown": True},
        {"name": "Valid", "createdBy": SUB_B},
        {"name": "Valid", "created_by": SUB_B},
        {"name": "Valid", "owner_id": SUB_B},
        {"name": "Valid", "user_id": SUB_B},
        {"name": "Valid", "clientName": "Unsupported"},
        {"name": "Valid", "tags": ["tag"]},
        {"name": "Valid", "description": "x" * 2001},
        {"name": 7},
        [],
        "name",
    ],
)
async def test_create_project_rejects_invalid_payloads(client, payload) -> None:
    response = await client.post("/projects", headers=headers(TOKEN_A), json=payload)
    check_resource_error(response, 400, "INVALID_REQUEST")
    assert response.json()["error"]["recoverable"] is True


@pytest.mark.anyio
@pytest.mark.parametrize(
    "content",
    [b"", b"not json", b'{"name":"a","name":"b"}', b'{"name":"a"} trailing', b'{"name":NaN}', b"\xff\xfe"],
)
async def test_create_project_rejects_malformed_json(client, content: bytes) -> None:
    response = await client.post(
        "/projects", headers={**headers(TOKEN_A), "Content-Type": "application/json"}, content=content
    )
    check_resource_error(response, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_create_project_rejects_oversized_body(client) -> None:
    body = b'{"name":"' + b"x" * 70_000 + b'"}'
    response = await client.post("/projects", headers=headers(TOKEN_A), content=body)
    check_resource_error(response, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_list_projects_is_owner_scoped_with_pagination_search_and_sort(client, database) -> None:
    await create_project(client, TOKEN_A, name="Alpha Kitchen")
    await create_project(client, TOKEN_A, name="beta Living")
    await create_project(client, TOKEN_A, name="Alpha Bedroom")
    await create_project(client, TOKEN_A, name="100% Room_1")
    await create_project(client, TOKEN_B, name="Secret project")

    response = await client.get("/projects", headers=headers(TOKEN_A))
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"projects", "total", "page", "pageSize"}
    assert body["total"] == 4 and body["page"] == 1 and body["pageSize"] == 20
    assert {item["name"] for item in body["projects"]} == {
        "Alpha Kitchen", "beta Living", "Alpha Bedroom", "100% Room_1",
    }
    assert all(item["createdBy"] == SUB_A for item in body["projects"])

    owner_b = await client.get("/projects", headers=headers(TOKEN_B))
    assert owner_b.json()["total"] == 1
    assert owner_b.json()["projects"][0]["name"] == "Secret project"

    sorted_response = await client.get(
        "/projects?sortBy=name&sortOrder=asc", headers=headers(TOKEN_A)
    )
    assert [item["name"] for item in sorted_response.json()["projects"]] == [
        "100% Room_1", "Alpha Bedroom", "Alpha Kitchen", "beta Living",
    ]

    page_one = await client.get("/projects?page=1&pageSize=2&sortBy=name&sortOrder=asc", headers=headers(TOKEN_A))
    page_two = await client.get("/projects?page=2&pageSize=2&sortBy=name&sortOrder=asc", headers=headers(TOKEN_A))
    assert [item["name"] for item in page_one.json()["projects"]] == ["100% Room_1", "Alpha Bedroom"]
    assert [item["name"] for item in page_two.json()["projects"]] == ["Alpha Kitchen", "beta Living"]
    assert page_two.json()["total"] == 4

    search = await client.get("/projects?search=ALPHA", headers=headers(TOKEN_A))
    assert {item["name"] for item in search.json()["projects"]} == {"Alpha Kitchen", "Alpha Bedroom"}
    percent = await client.get("/projects?search=%25", headers=headers(TOKEN_A))
    assert [item["name"] for item in percent.json()["projects"]] == ["100% Room_1"]
    underscore = await client.get("/projects?search=_", headers=headers(TOKEN_A))
    assert [item["name"] for item in underscore.json()["projects"]] == ["100% Room_1"]

    created = await create_project(client, TOKEN_A, name="To archive")
    patched = await client.patch(
        f"/projects/{created['id']}", headers=headers(TOKEN_A), json={"status": "archived"}
    )
    assert patched.status_code == 200
    archived = await client.get("/projects?status=archived", headers=headers(TOKEN_A))
    assert [item["id"] for item in archived.json()["projects"]] == [created["id"]]
    deleted_filter = await client.get("/projects?status=deleted", headers=headers(TOKEN_A))
    assert deleted_filter.json()["total"] == 0

    with database.session() as session:
        assert session.execute(text("SELECT count(*) FROM projects")).scalar_one() == 6


@pytest.mark.anyio
async def test_list_projects_uses_sql_count_limit_offset_and_keeps_totals(client, database) -> None:
    for index in range(5):
        await create_project(client, TOKEN_A, name=f"Alpha {index}")
    await create_project(client, TOKEN_B, name="Alpha secret")
    archived = await create_project(client, TOKEN_A, name="Archived Alpha")
    patched = await client.patch(
        f"/projects/{archived['id']}", headers=headers(TOKEN_A), json={"status": "archived"}
    )
    assert patched.status_code == 200

    statements: list[str] = []

    def capture(conn, cursor, statement, parameters, context, executemany) -> None:  # noqa: ANN001
        statements.append(statement)

    event.listen(database.engine, "before_cursor_execute", capture)
    try:
        filtered = await client.get(
            "/projects?status=archived&search=alpha&page=1&pageSize=1",
            headers=headers(TOKEN_A),
        )
    finally:
        event.remove(database.engine, "before_cursor_execute", capture)
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert [item["id"] for item in filtered.json()["projects"]] == [archived["id"]]
    lowered = [statement.lower() for statement in statements]
    assert any("count(projects.id)" in statement for statement in lowered)
    assert any(
        "from projects" in statement and "limit ?" in statement and "offset ?" in statement
        for statement in lowered
    )

    page_one = await client.get(
        "/projects?page=1&pageSize=2&sortBy=name&sortOrder=asc", headers=headers(TOKEN_A)
    )
    page_two = await client.get(
        "/projects?page=2&pageSize=2&sortBy=name&sortOrder=asc", headers=headers(TOKEN_A)
    )
    beyond = await client.get("/projects?page=4&pageSize=2", headers=headers(TOKEN_A))
    assert page_one.json()["total"] == page_two.json()["total"] == beyond.json()["total"] == 6
    assert [item["name"] for item in page_two.json()["projects"]] == ["Alpha 2", "Alpha 3"]
    assert beyond.json()["projects"] == []
    assert len({item["id"] for item in page_one.json()["projects"]}) == 2
    owner_b = await client.get("/projects?search=alpha", headers=headers(TOKEN_B))
    assert owner_b.json()["total"] == 1
    assert [item["name"] for item in owner_b.json()["projects"]] == ["Alpha secret"]


@pytest.mark.anyio
async def test_json_media_type_is_enforced(client) -> None:
    for content_type in (
        None,
        "text/plain",
        "application/x-www-form-urlencoded",
        "application/json; charset=iso-8859-1",
        "application/json; charset=utf-8; profile=x",
        "application/json; boundary=x",
    ):
        request_headers = headers(TOKEN_A)
        if content_type is not None:
            request_headers["Content-Type"] = content_type
        response = await client.post(
            "/projects", headers=request_headers, content=b'{"name":"Media type"}'
        )
        check_resource_error(response, 415, "UNSUPPORTED_MEDIA_TYPE")
        assert response.json()["error"]["recoverable"] is True
    duplicate = [
        *headers(TOKEN_A).items(),
        ("Content-Type", "application/json"),
        ("Content-Type", "application/json"),
    ]
    duplicate_response = await client.post(
        "/projects", headers=duplicate, content=b'{"name":"Media type"}'
    )
    check_resource_error(duplicate_response, 415, "UNSUPPORTED_MEDIA_TYPE")
    assert (await client.get("/projects", headers=headers(TOKEN_A))).json()["total"] == 0

    created_ids: list[str] = []
    for index, content_type in enumerate(
        (
            "application/json",
            "application/json; charset=utf-8",
            'application/json; charset="UTF-8"',
            "Application/JSON",
        )
    ):
        response = await client.post(
            "/projects",
            headers={**headers(TOKEN_A), "Content-Type": content_type},
            content=f'{{"name":"Media type {index}"}}'.encode("utf-8"),
        )
        assert response.status_code == 201, response.text
        created_ids.append(response.json()["project"]["id"])

    project_id = created_ids[0]
    bad_patch = await client.patch(
        f"/projects/{project_id}",
        headers={**headers(TOKEN_A), "Content-Type": "text/plain"},
        content=b'{"name":"Changed"}',
    )
    check_resource_error(bad_patch, 415, "UNSUPPORTED_MEDIA_TYPE")
    good_patch = await client.patch(
        f"/projects/{project_id}",
        headers={**headers(TOKEN_A), "Content-Type": "application/json; charset=utf-8"},
        content=b'{"name":"Changed"}',
    )
    assert good_patch.status_code == 200
    assert good_patch.json()["project"]["name"] == "Changed"
    empty_wrong = await client.post(
        "/projects", headers={**headers(TOKEN_A), "Content-Type": "text/plain"}, content=b""
    )
    check_resource_error(empty_wrong, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_unmatched_project_paths_use_contract_error_envelope(client) -> None:
    for method, path in (
        ("GET", "/projects/"),
        ("GET", "/projects/a/b"),
        ("GET", "/projects/a/b/c"),
        ("GET", "/projects/not-a-uuid/"),
        ("POST", "/projects/a/b"),
        ("PATCH", "/projects/a/b"),
        ("DELETE", "/projects/a/b"),
        ("GET", "/projects/not-a-uuid/extra?x=1"),
    ):
        response = await client.request(method, path, headers=headers(TOKEN_A))
        check_resource_error(response, 404, "NOT_FOUND")
        assert response.json()["error"]["message"] == "Resource not found."
        assert response.json()["error"]["recoverable"] is False
        assert "not-a-uuid" not in response.text and "a/b" not in response.text
    anonymous = await client.get("/projects/a/b")
    check_resource_error(anonymous, 404, "NOT_FOUND")
    unrelated = await client.get("/rooms")
    assert unrelated.status_code == 404
    assert unrelated.json() == {"detail": "Not Found"}
    assert "contract-version" not in unrelated.headers


@pytest.mark.anyio
@pytest.mark.parametrize(
    "query",
    [
        "page=0", "page=-1", "page=abc", "page=1.5", "page=+1",
        "pageSize=0", "pageSize=101", "pageSize=abc",
        "status=unknown", "status=", "sortBy=bogus", "sortOrder=up",
        "search=" + "x" * 201, "search=%00", "search=a%00b", "search=%1f",
        "search=line%0Abreak", "search=%09", "search=%7f",
        "unknown=1", "page=1&page=1", "Contract-Version=3.0.0",
    ],
)
async def test_list_projects_rejects_invalid_query(client, query: str) -> None:
    response = await client.get(f"/projects?{query}", headers=headers(TOKEN_A))
    check_resource_error(response, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_list_projects_rejects_body(client) -> None:
    response = await client.request("GET", "/projects", headers=headers(TOKEN_A), content=b" ")
    check_resource_error(response, 400, "INVALID_REQUEST")


@pytest.mark.anyio
async def test_get_project_returns_room_summaries_only_for_owner(client, database) -> None:
    project = await create_project(client, TOKEN_A, name="With room")
    owner_a = OwnerContext(SUB_A, "trusted-session")
    with database.transaction() as session:
        room = create_room_row(session, owner_a, project["id"], room_payload("Kitchen"))
        room_id = room.id

    response = await client.get(f"/projects/{project['id']}", headers=headers(TOKEN_A))
    assert response.status_code == 200
    assert response.headers["contract-version"] == "3.0.0"
    body = response.json()
    assert set(body) == {"project", "rooms", "variants"}
    assert body["project"]["metadata"]["roomCount"] == 1
    assert body["rooms"] == [{"id": room_id, "name": "Kitchen", "status": "processing"}]
    assert body["variants"] == []

    foreign = await client.get(f"/projects/{project['id']}", headers=headers(TOKEN_B))
    missing = await client.get(f"/projects/{uuid4()}", headers=headers(TOKEN_B))
    check_resource_error(foreign, 404, "NOT_FOUND")
    check_resource_error(missing, 404, "NOT_FOUND")
    assert foreign.json()["error"]["code"] == missing.json()["error"]["code"] == "NOT_FOUND"
    assert foreign.json()["error"]["message"] == missing.json()["error"]["message"]
    assert foreign.json()["error"]["recoverable"] is False
    for response_text in (foreign.text, missing.text):
        assert project["id"] not in response_text
        assert "With room" not in response_text
        assert room_id not in response_text
        assert TOKEN_B not in response_text

    for path in (f"/projects/{project['id']}?x=1",):
        check_resource_error(await client.get(path, headers=headers(TOKEN_A)), 400, "INVALID_REQUEST")
    check_resource_error(
        await client.request("GET", f"/projects/{project['id']}", headers=headers(TOKEN_A), content=b" "),
        400, "INVALID_REQUEST",
    )


@pytest.mark.anyio
async def test_list_projects_shows_only_owned_room_counts(client, database) -> None:
    project_a = await create_project(client, TOKEN_A, name="A project")
    project_b = await create_project(client, TOKEN_B, name="B project")
    with database.transaction() as session:
        create_room_row(session, OwnerContext(SUB_A, "trusted-session"), project_a["id"], room_payload())
        create_room_row(session, OwnerContext(SUB_A, "trusted-session"), project_a["id"], room_payload())
        create_room_row(session, OwnerContext(SUB_B, "trusted-session"), project_b["id"], room_payload())
    listing_a = (await client.get("/projects", headers=headers(TOKEN_A))).json()
    listing_b = (await client.get("/projects", headers=headers(TOKEN_B))).json()
    assert [item["metadata"]["roomCount"] for item in listing_a["projects"]] == [2]
    assert [item["metadata"]["roomCount"] for item in listing_b["projects"]] == [1]


@pytest.mark.anyio
async def test_patch_project_supported_fields_and_rejections(client, database) -> None:
    project = await create_project(client, TOKEN_A, name="Original", description="First")
    project_id = project["id"]
    response = await client.patch(
        f"/projects/{project_id}",
        headers=headers(TOKEN_A),
        json={"name": "Renamed", "description": "Updated", "status": "archived"},
    )
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"project", "rooms", "variants"}
    assert body["project"]["name"] == "Renamed"
    assert body["project"]["description"] == "Updated"
    assert body["project"]["status"] == "archived"

    cleared = await client.patch(
        f"/projects/{project_id}", headers=headers(TOKEN_A), json={"description": None, "status": "active"}
    )
    assert cleared.status_code == 200
    assert "description" not in cleared.json()["project"]
    assert cleared.json()["project"]["status"] == "active"

    for payload in (
        {},
        {"unknown": True},
        {"name": None},
        {"name": "   "},
        {"name": "x" * 121},
        {"description": "x" * 2001},
        {"status": None},
        {"status": "deleted"},
        {"clientName": "Unsupported"},
        {"tags": ["tag"]},
        {"createdBy": SUB_B},
        {"created_by": SUB_B},
    ):
        bad = await client.patch(f"/projects/{project_id}", headers=headers(TOKEN_A), json=payload)
        check_resource_error(bad, 400, "INVALID_REQUEST")
    check_resource_error(
        await client.patch(f"/projects/{project_id}?x=1", headers=headers(TOKEN_A), json={"name": "Nope"}),
        400, "INVALID_REQUEST",
    )
    check_resource_error(
        await client.patch(f"/projects/{project_id}", headers=headers(TOKEN_A), content=b""),
        400, "INVALID_REQUEST",
    )

    with database.session() as session:
        row = session.execute(
            text("SELECT name, description, status, created_by FROM projects WHERE id = :id"),
            {"id": project_id},
        ).one()
    assert tuple(row) == ("Renamed", None, "active", SUB_A)


@pytest.mark.anyio
async def test_foreign_patch_and_delete_leave_state_unchanged(client, database) -> None:
    project = await create_project(client, TOKEN_A, name="Owner A")
    project_id = project["id"]
    check_resource_error(
        await client.patch(f"/projects/{project_id}", headers=headers(TOKEN_B), json={"name": "Stolen"}),
        404, "NOT_FOUND",
    )
    check_resource_error(
        await client.delete(f"/projects/{project_id}", headers=headers(TOKEN_B)), 404, "NOT_FOUND"
    )
    with database.session() as session:
        row = session.execute(
            text("SELECT name, status FROM projects WHERE id = :id"), {"id": project_id}
        ).one()
    assert tuple(row) == ("Owner A", "active")
    still_there = await client.get(f"/projects/{project_id}", headers=headers(TOKEN_A))
    assert still_there.status_code == 200


@pytest.mark.anyio
async def test_delete_project_revokes_access_and_hides_rooms(client, database) -> None:
    project = await create_project(client, TOKEN_A, name="Disposable")
    project_id = project["id"]
    owner_a = OwnerContext(SUB_A, "trusted-session")
    with database.transaction() as session:
        room = create_room_row(session, owner_a, project_id, room_payload())
        room_id = room.id

    response = await client.delete(f"/projects/{project_id}", headers=headers(TOKEN_A))
    assert response.status_code == 204
    assert response.content == b""
    assert response.headers["contract-version"] == "3.0.0"
    assert response.headers["cache-control"] == "no-store"

    for method, path in (
        ("GET", f"/projects/{project_id}"),
        ("PATCH", f"/projects/{project_id}"),
        ("DELETE", f"/projects/{project_id}"),
    ):
        kwargs = {"json": {"name": "Revive"}} if method == "PATCH" else {}
        denied = await client.request(method, path, headers=headers(TOKEN_A), **kwargs)
        check_resource_error(denied, 404, "NOT_FOUND")
    listing = await client.get("/projects", headers=headers(TOKEN_A))
    assert listing.json()["total"] == 0
    missing_like = await client.get(f"/projects/{project_id}", headers=headers(TOKEN_A))
    check_resource_error(missing_like, 404, "NOT_FOUND")
    assert "Disposable" not in missing_like.text and room_id not in missing_like.text

    with database.session() as session:
        row = session.execute(
            text("SELECT status FROM projects WHERE id = :id"), {"id": project_id}
        ).scalar_one()
        assert row == "deleted"
        assert session.execute(text("SELECT count(*) FROM rooms")).scalar_one() == 1
    with database.transaction() as session:
        with pytest.raises(NotFoundError):
            get_room_row(session, owner_a, project_id, room_id)


@pytest.mark.anyio
async def test_two_users_are_isolated_over_http(client) -> None:
    a_one = await create_project(client, TOKEN_A, name="A one")
    a_two = await create_project(client, TOKEN_A, name="A two")
    b_one = await create_project(client, TOKEN_B, name="B one")

    listing = await client.get("/projects", headers=headers(TOKEN_A))
    assert {item["id"] for item in listing.json()["projects"]} == {a_one["id"], a_two["id"]}
    listing_b = await client.get("/projects", headers=headers(TOKEN_B))
    assert {item["id"] for item in listing_b.json()["projects"]} == {b_one["id"]}

    for method in ("GET", "PATCH", "DELETE"):
        kwargs = {"json": {"name": "Swapped"}} if method == "PATCH" else {}
        response = await client.request(method, f"/projects/{b_one['id']}", headers=headers(TOKEN_A), **kwargs)
        check_resource_error(response, 404, "NOT_FOUND")
        assert b_one["id"] not in response.text and "B one" not in response.text
    b_detail = await client.get(f"/projects/{b_one['id']}", headers=headers(TOKEN_B))
    assert b_detail.json()["project"]["name"] == "B one"


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("method", "path", "allow"),
    [
        ("PUT", "/projects", "GET, POST"),
        ("PATCH", "/projects", "GET, POST"),
        ("DELETE", "/projects", "GET, POST"),
        ("POST", "/projects/abc", "GET, PATCH, DELETE"),
        ("PUT", "/projects/abc", "GET, PATCH, DELETE"),
        ("OPTIONS", "/projects/abc", "GET, PATCH, DELETE"),
    ],
)
async def test_method_not_allowed_contract(client, method: str, path: str, allow: str) -> None:
    response = await client.request(method, path)
    check_resource_error(response, 405, "METHOD_NOT_ALLOWED")
    assert response.headers["allow"] == allow


@pytest.mark.anyio
async def test_handled_internal_failure_is_generic(client, monkeypatch) -> None:
    from backend.app import projects_api

    project = await create_project(client, TOKEN_A, name="Trigger failure")

    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError(f"private {TOKEN_A} C:/Users/secret")

    monkeypatch.setattr(projects_api, "_project_model", fail)
    response = await client.get(f"/projects/{project['id']}", headers=headers(TOKEN_A))
    check_resource_error(response, 500, "INTERNAL_ERROR")
    assert response.json()["error"]["recoverable"] is False
    for marker in (TOKEN_A, "Traceback", "RuntimeError", "C:/Users", "secret"):
        assert marker not in response.text


@pytest.mark.anyio
async def test_project_responses_do_not_leak_credentials_or_local_paths(client, caplog) -> None:
    project = await create_project(client, TOKEN_A, name="Privacy check")
    responses = [
        await client.get("/projects", headers=headers(TOKEN_A)),
        await client.get(f"/projects/{project['id']}", headers=headers(TOKEN_A)),
        await client.get(f"/projects/{project['id']}", headers=headers(TOKEN_B)),
        await client.get("/projects", headers=headers(TOKEN_B)),
    ]
    for response in responses:
        assert TOKEN_A not in response.text and TOKEN_B not in response.text
        assert EMAIL_A not in response.text and EMAIL_B not in response.text
        assert "C:/" not in response.text and "storage" not in response.text.lower()
    assert TOKEN_A not in caplog.text and TOKEN_B not in caplog.text
