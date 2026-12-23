"""Wire models from DATA_CONTRACTS.md sections 9 and 9.1."""

from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["ok"]


class ProbeError(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: Literal["INVALID_REQUEST", "METHOD_NOT_ALLOWED", "INTERNAL_ERROR"]
    message: str
    correlationId: str = Field(default_factory=lambda: uuid4().hex)
    recoverable: bool


class ApiError(BaseModel):
    model_config = ConfigDict(extra="forbid")
    error: ProbeError
