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


class ResourceErrorDetail(BaseModel):
    """Error detail for the Phase 03B.2 project operations (contract 3.0.0)."""

    model_config = ConfigDict(extra="forbid")
    code: Literal[
        "UNAUTHENTICATED", "INVALID_REQUEST", "NOT_FOUND", "METHOD_NOT_ALLOWED",
        "UNSUPPORTED_MEDIA_TYPE", "INTERNAL_ERROR",
    ]
    message: str
    correlationId: str = Field(default_factory=lambda: uuid4().hex)
    recoverable: bool


class ResourceErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    error: ResourceErrorDetail


class RoomFileRef(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fileId: str
    mimeType: str
    sizeBytes: int = Field(ge=1)
    sha256: str
    uploadedAt: str


class RoomResponse(BaseModel):
    """Implemented Room 2.1.0 upload response. Optional masks are omitted."""

    model_config = ConfigDict(extra="forbid")
    id: str
    projectId: str
    name: str
    originalImage: RoomFileRef
    originalImageHash: str
    sourceWidth: int = Field(gt=1, le=8_000)
    sourceHeight: int = Field(gt=1, le=8_000)
    orientedSha256: str
    width: int = Field(gt=1, le=8_000)
    height: int = Field(gt=1, le=8_000)
    createdAt: str
    updatedAt: str
    status: Literal["ready", "processing", "failed"]


class UploadRoomResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    room: RoomResponse


class RoomErrorDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: Literal[
        "UNAUTHENTICATED", "INVALID_REQUEST", "NOT_FOUND", "METHOD_NOT_ALLOWED",
        "UNSUPPORTED_MEDIA_TYPE", "UNSUPPORTED_IMAGE", "INVALID_IMAGE",
        "FILE_TOO_LARGE", "SERVICE_UNAVAILABLE", "INTERNAL_ERROR",
    ]
    message: str
    correlationId: str = Field(default_factory=lambda: uuid4().hex)
    recoverable: bool


class RoomErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    error: RoomErrorDetail


class ProjectMetadataResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    roomCount: int = Field(ge=0)
    variantCount: int = Field(ge=0)
    tags: list[str]


class ProjectResponse(BaseModel):
    """Project contract shape from DATA_CONTRACTS.md section 3.1.

    Optional clientName and thumbnailRef are not implemented in Phase 03B.2.
    """

    model_config = ConfigDict(extra="forbid")
    id: str
    name: str
    description: str | None = None
    createdAt: str
    updatedAt: str
    createdBy: str
    status: Literal["active", "archived", "deleted"]
    metadata: ProjectMetadataResponse


class ProjectRoomSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    name: str
    status: Literal["ready", "processing", "failed"]


class ProjectVariantSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    name: str
    status: Literal["draft", "rendering", "ready", "failed"]


class CreateProjectResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    project: ProjectResponse


class ListProjectsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projects: list[ProjectResponse]
    total: int = Field(ge=0)
    page: int = Field(ge=1)
    pageSize: int = Field(ge=1, le=100)


class GetProjectResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    project: ProjectResponse
    rooms: list[ProjectRoomSummary]
    variants: list[ProjectVariantSummary]
