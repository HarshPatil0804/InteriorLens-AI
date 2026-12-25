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
    assert spec["info"]["version"] == "2.3.0"
    assert list(spec["paths"]) == ["/health", "/auth/me"]
    assert list(spec["paths"]["/health"]) == ["get"]
    assert list(spec["paths"]["/auth/me"]) == ["get"]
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
