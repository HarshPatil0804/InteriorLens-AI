"""Regression tests for the owner-run live Project API check (contract 3.0.0).

The owner's live run failed because the check required optional `description`
on a create response that did not send it. These tests keep the check strict
for required, optional and reserved fields while keeping error text free of
field values, identifiers and project data.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest

_SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "live_projects_check.py"
_spec = importlib.util.spec_from_file_location("live_projects_check", _SCRIPT)
assert _spec is not None and _spec.loader is not None
live = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(live)

CANARY_ID = "project-id-canary"
CANARY_NAME = "project-name-canary"
CANARY_OWNER = "owner-id-canary"
CANARY_DESCRIPTION = "description-value-canary"


def project_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": CANARY_ID,
        "name": CANARY_NAME,
        "createdAt": "2026-12-28T00:00:00.000Z",
        "updatedAt": "2026-12-28T00:00:00.000Z",
        "createdBy": CANARY_OWNER,
        "status": "active",
        "metadata": {"roomCount": 0, "variantCount": 0, "tags": []},
    }
    payload.update(overrides)
    return payload


def assert_no_canaries(message: str) -> None:
    for canary in (CANARY_ID, CANARY_NAME, CANARY_OWNER, CANARY_DESCRIPTION):
        assert canary not in message


def test_live_check_accepts_required_fields_without_optional_description() -> None:
    live._check_project_shape(project_payload(), description_absent=True)


def test_live_check_accepts_optional_description_and_metadata_last_render_at() -> None:
    payload = project_payload(description=CANARY_DESCRIPTION)
    payload["metadata"]["lastRenderAt"] = "2026-12-28T00:00:00.000Z"
    live._check_project_shape(payload)


@pytest.mark.parametrize("field", sorted(live.PROJECT_REQUIRED_FIELDS))
def test_live_check_rejects_missing_required_project_field(field: str) -> None:
    payload = project_payload(description=CANARY_DESCRIPTION)
    payload.pop(field)
    with pytest.raises(live.CheckFailure) as exc:
        live._check_project_shape(payload)
    message = str(exc.value)
    assert f"missing: {field}" in message
    assert_no_canaries(message)


@pytest.mark.parametrize("field", sorted(live.PROJECT_RESERVED_FIELDS))
def test_live_check_rejects_reserved_project_fields(field: str) -> None:
    payload = project_payload(**{field: "reserved-value-canary"})
    with pytest.raises(live.CheckFailure) as exc:
        live._check_project_shape(payload)
    message = str(exc.value)
    assert f"reserved present: {field}" in message
    assert "reserved-value-canary" not in message
    assert_no_canaries(message)


def test_live_check_rejects_unknown_project_field() -> None:
    payload = project_payload(unexpectedField="unexpected-value-canary")
    with pytest.raises(live.CheckFailure) as exc:
        live._check_project_shape(payload)
    message = str(exc.value)
    assert "unknown: unexpectedField" in message
    assert "unexpected-value-canary" not in message
    assert_no_canaries(message)


def test_live_check_rejects_description_when_marked_absent() -> None:
    with pytest.raises(live.CheckFailure, match="description") as exc:
        live._check_project_shape(
            project_payload(description=CANARY_DESCRIPTION), description_absent=True
        )
    assert_no_canaries(str(exc.value))


@pytest.mark.parametrize("description", [None, 7, ["text"]])
def test_live_check_rejects_invalid_optional_description_type(description: Any) -> None:
    with pytest.raises(live.CheckFailure, match="description") as exc:
        live._check_project_shape(project_payload(description=description))
    assert_no_canaries(str(exc.value))


@pytest.mark.parametrize("field", sorted(live.METADATA_REQUIRED_FIELDS))
def test_live_check_rejects_missing_metadata_field(field: str) -> None:
    payload = project_payload()
    payload["metadata"].pop(field)
    with pytest.raises(live.CheckFailure) as exc:
        live._check_project_shape(payload)
    message = str(exc.value)
    assert f"missing: {field}" in message
    assert_no_canaries(message)


def test_live_check_rejects_unknown_metadata_field() -> None:
    payload = project_payload()
    payload["metadata"]["unexpectedField"] = "unexpected-value-canary"
    with pytest.raises(live.CheckFailure) as exc:
        live._check_project_shape(payload)
    message = str(exc.value)
    assert "unknown: unexpectedField" in message
    assert "unexpected-value-canary" not in message
    assert_no_canaries(message)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("roomCount", -1),
        ("roomCount", True),
        ("roomCount", "0"),
        ("variantCount", 1),
        ("variantCount", False),
        ("tags", ["tag"]),
        ("tags", None),
        ("lastRenderAt", None),
    ],
)
def test_live_check_rejects_invalid_metadata_value_or_type(field: str, value: Any) -> None:
    payload = project_payload()
    payload["metadata"][field] = value
    with pytest.raises(live.CheckFailure, match=field) as exc:
        live._check_project_shape(payload)
    assert_no_canaries(str(exc.value))


def test_live_check_rejects_extra_envelope_field_without_printing_values() -> None:
    body = {"project": project_payload(), "extraField": "envelope-value-canary"}
    with pytest.raises(live.CheckFailure) as exc:
        live._check_envelope(body, frozenset({"project"}), "create")
    message = str(exc.value)
    assert "unexpected: extraField" in message
    assert "envelope-value-canary" not in message
    assert_no_canaries(message)


def test_live_check_accepts_exact_envelopes() -> None:
    live._check_envelope({"project": {}}, frozenset({"project"}), "create")
    live._check_envelope(
        {"project": {}, "rooms": [], "variants": []},
        frozenset({"project", "rooms", "variants"}),
        "get project",
    )
    live._check_envelope(
        {"projects": [], "total": 0, "page": 1, "pageSize": 20},
        frozenset({"projects", "total", "page", "pageSize"}),
        "list",
    )
