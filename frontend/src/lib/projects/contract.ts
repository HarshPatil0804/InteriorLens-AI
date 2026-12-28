// Runtime guards for DATA_CONTRACTS.md §3 (Project 3.0.0) and §9 error envelope.
// These types describe the existing contracts; they do not redefine them.

export type ProjectStatus = "active" | "archived" | "deleted";
export type RoomStatus = "ready" | "processing" | "failed";
export type VariantStatus = "draft" | "rendering" | "ready" | "failed";

export interface ProjectMetadata {
  roomCount: number;
  variantCount: number;
  lastRenderAt?: string;
  tags: string[];
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  status: ProjectStatus;
  metadata: ProjectMetadata;
}

export interface RoomSummary {
  id: string;
  name: string;
  status: RoomStatus;
}

export interface VariantSummary {
  id: string;
  name: string;
  status: VariantStatus;
}

export interface ProjectListResponse {
  projects: Project[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProjectDetailResponse {
  project: Project;
  rooms: RoomSummary[];
  variants: VariantSummary[];
}

export interface CreateProjectResponse {
  project: Project;
}

export interface ProjectErrorEnvelope {
  error: {
    code: string;
    message: string;
    correlationId: string;
    recoverable: boolean;
  };
}

export const PROJECT_STATUSES: readonly ProjectStatus[] = ["active", "archived", "deleted"];
export const ROOM_STATUSES: readonly RoomStatus[] = ["ready", "processing", "failed"];
export const VARIANT_STATUSES: readonly VariantStatus[] = ["draft", "rendering", "ready", "failed"];
export const PROJECT_ERROR_CODES = new Set([
  "UNAUTHENTICATED",
  "INVALID_REQUEST",
  "NOT_FOUND",
  "METHOD_NOT_ALLOWED",
  "UNSUPPORTED_MEDIA_TYPE",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

export function isCanonicalUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

function isString(value: unknown, max = 4000): value is string {
  return typeof value === "string" && value.length <= max;
}

function isIso(value: unknown): value is string {
  return typeof value === "string" && ISO_UTC.test(value) && !Number.isNaN(Date.parse(value));
}

function parseMetadata(value: unknown): ProjectMetadata | null {
  if (!isRecord(value)) return null;
  if (!hasExactKeys(value, ["roomCount", "variantCount", "tags", "lastRenderAt"])) return null;
  const { roomCount, variantCount, tags, lastRenderAt } = value;
  if (!Number.isInteger(roomCount) || (roomCount as number) < 0) return null;
  if (!Number.isInteger(variantCount) || (variantCount as number) < 0) return null;
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === "string")) return null;
  if (lastRenderAt !== undefined && !isIso(lastRenderAt)) return null;
  return {
    roomCount: roomCount as number,
    variantCount: variantCount as number,
    tags: tags as string[],
    ...(lastRenderAt === undefined ? {} : { lastRenderAt }),
  };
}

export function parseProject(value: unknown): Project | null {
  if (!isRecord(value)) return null;
  // Reserved fields clientName and thumbnailRef are omitted by the API.
  if (!hasExactKeys(value, ["id", "name", "description", "createdAt", "updatedAt", "createdBy", "status", "metadata"])) {
    return null;
  }
  const { id, name, description, createdAt, updatedAt, createdBy, status, metadata } = value;
  if (!isCanonicalUuid(id)) return null;
  if (!isString(name, 120) || name.trim().length === 0) return null;
  if (description !== undefined && !isString(description, 2000)) return null;
  if (!isIso(createdAt) || !isIso(updatedAt)) return null;
  if (!isCanonicalUuid(createdBy)) return null;
  if (typeof status !== "string" || !(PROJECT_STATUSES as readonly string[]).includes(status)) return null;
  const parsedMetadata = parseMetadata(metadata);
  if (!parsedMetadata) return null;
  return {
    id,
    name,
    ...(description === undefined ? {} : { description }),
    createdAt,
    updatedAt,
    createdBy,
    status: status as ProjectStatus,
    metadata: parsedMetadata,
  };
}

function parseRoomSummary(value: unknown): RoomSummary | null {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name", "status"])) return null;
  const { id, name, status } = value;
  if (!isCanonicalUuid(id) || !isString(name, 120)) return null;
  if (typeof status !== "string" || !(ROOM_STATUSES as readonly string[]).includes(status)) return null;
  return { id, name, status: status as RoomStatus };
}

function parseVariantSummary(value: unknown): VariantSummary | null {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name", "status"])) return null;
  const { id, name, status } = value;
  if (!isCanonicalUuid(id) || !isString(name, 120)) return null;
  if (typeof status !== "string" || !(VARIANT_STATUSES as readonly string[]).includes(status)) return null;
  return { id, name, status: status as VariantStatus };
}

export function parseCreateProjectResponse(value: unknown): CreateProjectResponse | null {
  if (!isRecord(value) || Object.keys(value).length !== 1 || !("project" in value)) return null;
  const project = parseProject(value.project);
  return project ? { project } : null;
}

export function parseProjectListResponse(value: unknown): ProjectListResponse | null {
  if (!isRecord(value) || !hasExactKeys(value, ["projects", "total", "page", "pageSize"])) return null;
  const { projects, total, page, pageSize } = value;
  if (Object.keys(value).length !== 4) return null;
  if (!Array.isArray(projects)) return null;
  const parsed = projects.map(parseProject);
  if (parsed.some((item) => item === null)) return null;
  if (!Number.isInteger(total) || (total as number) < 0) return null;
  if (!Number.isInteger(page) || (page as number) < 1) return null;
  if (!Number.isInteger(pageSize) || (pageSize as number) < 1 || (pageSize as number) > 100) return null;
  return {
    projects: parsed as Project[],
    total: total as number,
    page: page as number,
    pageSize: pageSize as number,
  };
}

export function parseProjectDetailResponse(value: unknown): ProjectDetailResponse | null {
  if (!isRecord(value) || !hasExactKeys(value, ["project", "rooms", "variants"])) return null;
  if (Object.keys(value).length !== 3) return null;
  const project = parseProject(value.project);
  if (!project || !Array.isArray(value.rooms) || !Array.isArray(value.variants)) return null;
  const rooms = value.rooms.map(parseRoomSummary);
  const variants = value.variants.map(parseVariantSummary);
  if (rooms.some((item) => item === null) || variants.some((item) => item === null)) return null;
  return { project, rooms: rooms as RoomSummary[], variants: variants as VariantSummary[] };
}

export function parseProjectErrorEnvelope(
  value: unknown,
  options: { allowServiceUnavailable?: boolean } = {},
): ProjectErrorEnvelope | null {
  if (!isRecord(value) || Object.keys(value).length !== 1 || !("error" in value)) return null;
  if (!isRecord(value.error)) return null;
  if (!hasExactKeys(value.error, ["code", "message", "correlationId", "recoverable"])) return null;
  if (Object.keys(value.error).length !== 4) return null;
  const { code, message, correlationId, recoverable } = value.error;
  const allowed = new Set(PROJECT_ERROR_CODES);
  if (!options.allowServiceUnavailable) allowed.delete("SERVICE_UNAVAILABLE");
  if (typeof code !== "string" || !allowed.has(code)) return null;
  if (!isString(message, 300) || !isString(correlationId, 128) || correlationId.length === 0) return null;
  if (typeof recoverable !== "boolean") return null;
  return { error: { code, message, correlationId, recoverable } };
}
