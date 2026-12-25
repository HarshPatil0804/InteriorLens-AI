"""Wire models from DATA_CONTRACTS.md sections 9, 9.1 and 9.3."""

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


class AuthenticatedUser(BaseModel):
    """Minimum verified identity exposed by GET /auth/me. No tokens or provider metadata."""

    model_config = ConfigDict(extra="forbid")
    id: str
    email: str | None = None


class AuthMeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user: AuthenticatedUser


class AuthErrorDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: Literal["UNAUTHENTICATED", "INVALID_REQUEST", "METHOD_NOT_ALLOWED", "INTERNAL_ERROR"]
    message: str
    correlationId: str = Field(default_factory=lambda: uuid4().hex)
    recoverable: bool


class AuthErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    error: AuthErrorDetail
