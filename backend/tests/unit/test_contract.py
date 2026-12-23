import pytest
from pydantic import ValidationError

from backend.app.main import app
from backend.app.schemas import HealthResponse


def test_schema_is_closed():
    for value in ({"status": "ready"}, {"status": "ok", "gpu": True}, {}):
        with pytest.raises(ValidationError):
            HealthResponse.model_validate(value)


def test_openapi():
    spec = app.openapi()
    assert spec["info"]["version"] == "2.1.0"
    assert list(spec["paths"]) == ["/health"]
    assert list(spec["paths"]["/health"]) == ["get"]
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
