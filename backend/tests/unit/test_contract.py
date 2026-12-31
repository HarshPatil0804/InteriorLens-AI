import pytest
from pydantic import ValidationError

from backend.app.main import app
from backend.app.schemas import AuthMeResponse, HealthResponse


def test_schema_is_closed():
    for value in ({"status": "ready"}, {"status": "ok", "gpu": True}, {}):
        with pytest.raises(ValidationError):
            HealthResponse.model_validate(value)
    for value in (
        {},
        {"user": {"id": "x", "email": "a@example.test", "token": "secret"}},
        {"user": {"id": "x", "email": "a@example.test"}, "token": "secret"},
        {"user": {"id": "x", "email": 7}},
    ):
        with pytest.raises(ValidationError):
            AuthMeResponse.model_validate(value)


def test_openapi():
    spec = app.openapi()
    assert spec["info"]["version"] == "3.0.0"
    assert list(spec["paths"]) == [
        "/health", "/auth/me", "/projects", "/projects/{projectId}",
        "/projects/{projectId}/rooms",
        "/projects/{projectId}/rooms/{roomId}/preview",
    ]
    assert list(spec["paths"]["/health"]) == ["get"]
    assert list(spec["paths"]["/auth/me"]) == ["get"]
    assert set(spec["paths"]["/projects"]) == {"get", "post"}
    assert set(spec["paths"]["/projects/{projectId}"]) == {"get", "patch", "delete"}
    assert list(spec["paths"]["/projects/{projectId}/rooms"]) == ["post"]
    assert list(spec["paths"]["/projects/{projectId}/rooms/{roomId}/preview"]) == ["get"]
    room_version = next(
        p for p in spec["paths"]["/projects/{projectId}/rooms"]["post"]["parameters"]
        if p["name"] == "Contract-Version"
    )
    assert room_version["required"] is True
    assert room_version["schema"]["enum"] == ["2.1.0", "2.2.0"]
    preview_version = next(
        p
        for p in spec["paths"]["/projects/{projectId}/rooms/{roomId}/preview"]["get"]["parameters"]
        if p["name"] == "Contract-Version"
    )
    assert preview_version["required"] is True
    assert preview_version["schema"]["enum"] == ["2.2.0"]
    for operation in (
        spec["paths"]["/projects"]["post"],
        spec["paths"]["/projects"]["get"],
        spec["paths"]["/projects/{projectId}"]["get"],
        spec["paths"]["/projects/{projectId}"]["patch"],
        spec["paths"]["/projects/{projectId}"]["delete"],
    ):
        version_param = next(p for p in operation["parameters"] if p["name"] == "Contract-Version")
        assert version_param["required"] is True
        assert version_param["schema"]["enum"] == ["3.0.0"]
    probe = spec["paths"]["/health"]["get"]
    assert "requestBody" not in probe and not probe.get("security")
    assert probe["parameters"][0]["name"] == "Contract-Version"
    assert not probe["parameters"][0]["required"]
    assert set(probe["responses"]) == {"200", "400", "405", "500"}
    for code, response in probe["responses"].items():
        name = "HealthResponse" if code == "200" else "ApiError"
        assert response["content"]["application/json"]["schema"]["$ref"] == (
            f"#/components/schemas/{name}"
        )
    schema = spec["components"]["schemas"]["HealthResponse"]
    assert schema["additionalProperties"] is False
    assert schema["required"] == ["status"]
    assert schema["properties"]["status"]["const"] == "ok"

    me = spec["paths"]["/auth/me"]["get"]
    assert "requestBody" not in me and not me.get("security")
    assert me["parameters"][0]["name"] == "Contract-Version"
    assert me["parameters"][0]["required"] is True
    assert set(me["responses"]) == {"200", "400", "401", "405", "500"}
    for code, response in me["responses"].items():
        name = "AuthMeResponse" if code == "200" else "AuthErrorResponse"
        assert response["content"]["application/json"]["schema"]["$ref"] == (
            f"#/components/schemas/{name}"
        )
    auth_schema = spec["components"]["schemas"]["AuthMeResponse"]
    assert auth_schema["additionalProperties"] is False
    assert auth_schema["required"] == ["user"]
    user_schema = spec["components"]["schemas"]["AuthenticatedUser"]
    assert user_schema["additionalProperties"] is False
    assert set(user_schema["properties"]) == {"id", "email"}

    project_schema = spec["components"]["schemas"]["ProjectResponse"]
    assert project_schema["additionalProperties"] is False
    assert set(project_schema["properties"]) == {
        "id", "name", "description", "createdAt", "updatedAt",
        "createdBy", "status", "metadata",
    }
    assert set(project_schema["required"]) == {
        "id", "name", "createdAt", "updatedAt", "createdBy", "status", "metadata",
    }
    assert "description" not in project_schema["required"]
    metadata_schema = spec["components"]["schemas"]["ProjectMetadataResponse"]
    assert metadata_schema["additionalProperties"] is False
    assert set(metadata_schema["properties"]) == {"roomCount", "variantCount", "tags"}
    assert set(metadata_schema["required"]) == {"roomCount", "variantCount", "tags"}
    variant_schema = spec["components"]["schemas"]["ProjectVariantSummary"]
    assert variant_schema["properties"]["status"]["enum"] == ["draft", "rendering", "ready", "failed"]
    assert "415" in spec["paths"]["/projects"]["post"]["responses"]
    assert "415" in spec["paths"]["/projects/{projectId}"]["patch"]["responses"]
    assert "415" not in spec["paths"]["/projects"]["get"]["responses"]
    assert "415" not in spec["paths"]["/projects/{projectId}"]["delete"]["responses"]
