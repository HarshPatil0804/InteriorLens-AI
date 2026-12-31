// Runtime guards for DATA_CONTRACTS.md §4 (Room 2.2.0 upload and preview) and §9.
// These types describe the approved Room contract; they do not redefine it.
import type { RoomStatus } from "@/lib/projects/contract";

export const ROOM_CONTRACT_VERSION = "2.2.0";
export const MAX_UPLOAD_FILE_BYTES = 50_000_000;
export const MAX_UPLOAD_REQUEST_BYTES = MAX_UPLOAD_FILE_BYTES + 1_048_576;
export const MAX_PREVIEW_BYTES = 10_000_000;
export const UPLOAD_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export interface RoomFileRef {
  fileId: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
}

export interface Room {
  id: string;
  projectId: string;
  name: string;
  originalImage: RoomFileRef;
  originalImageHash: string;
  sourceWidth: number;
  sourceHeight: number;
  orientedSha256: string;
  width: number;
  height: number;
  createdAt: string;
  updatedAt: string;
  status: RoomStatus;
}

export interface UploadRoomResponse {
  room: Room;
}

export interface RoomErrorEnvelope {
  error: {
    code: string;
    message: string;
    correlationId: string;
    recoverable: boolean;
  };
}

export const ROOM_ERROR_CODES = new Set([
  "UNAUTHENTICATED",
  "INVALID_REQUEST",
  "NOT_FOUND",
  "METHOD_NOT_ALLOWED",
  "UNSUPPORTED_MEDIA_TYPE",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_IMAGE",
  "INVALID_IMAGE",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE_ID = /^[0-9a-f]{32}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every((key) => key in record);
}

function isIso(value: unknown): value is string {
  return typeof value === "string" && ISO_UTC.test(value) && !Number.isNaN(Date.parse(value));
}

function isDimension(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 2 && (value as number) <= 8000;
}

function parseFileRef(value: unknown): RoomFileRef | null {
  if (!isRecord(value)) return null;
  if (!hasExactKeys(value, ["fileId", "mimeType", "sizeBytes", "sha256", "uploadedAt"])) return null;
  const { fileId, mimeType, sizeBytes, sha256, uploadedAt } = value;
  if (typeof fileId !== "string" || !FILE_ID.test(fileId)) return null;
  if (typeof mimeType !== "string" || !(UPLOAD_MEDIA_TYPES as readonly string[]).includes(mimeType)) return null;
  if (!Number.isInteger(sizeBytes) || (sizeBytes as number) < 1 || (sizeBytes as number) > MAX_UPLOAD_FILE_BYTES) return null;
  if (typeof sha256 !== "string" || !SHA256.test(sha256) || !isIso(uploadedAt)) return null;
  return {
    fileId,
    mimeType,
    sizeBytes: sizeBytes as number,
    sha256,
    uploadedAt,
  };
}

export function parseRoom(value: unknown): Room | null {
  if (!isRecord(value)) return null;
  if (!hasExactKeys(value, [
    "id", "projectId", "name", "originalImage", "originalImageHash",
    "sourceWidth", "sourceHeight", "orientedSha256", "width", "height",
    "createdAt", "updatedAt", "status",
  ])) return null;
  const {
    id, projectId, name, originalImage, originalImageHash,
    sourceWidth, sourceHeight, orientedSha256, width, height,
    createdAt, updatedAt, status,
  } = value;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (typeof projectId !== "string" || !UUID.test(projectId)) return null;
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 120) return null;
  const file = parseFileRef(originalImage);
  if (!file || file.sha256 !== originalImageHash) return null;
  if (typeof originalImageHash !== "string" || !SHA256.test(originalImageHash)) return null;
  if (!isDimension(sourceWidth) || !isDimension(sourceHeight) || !isDimension(width) || !isDimension(height)) return null;
  if (sourceWidth * sourceHeight > 24_000_000 || width * height > 24_000_000) return null;
  const source = [sourceWidth, sourceHeight].sort((a, b) => a - b);
  const oriented = [width, height].sort((a, b) => a - b);
  if (source[0] !== oriented[0] || source[1] !== oriented[1]) return null;
  if (typeof orientedSha256 !== "string" || !SHA256.test(orientedSha256)) return null;
  if (!isIso(createdAt) || !isIso(updatedAt)) return null;
  if (status !== "ready" && status !== "processing" && status !== "failed") return null;
  return {
    id,
    projectId,
    name,
    originalImage: file,
    originalImageHash,
    sourceWidth: sourceWidth as number,
    sourceHeight: sourceHeight as number,
    orientedSha256,
    width: width as number,
    height: height as number,
    createdAt,
    updatedAt,
    status,
  };
}

export function parseUploadRoomResponse(value: unknown): UploadRoomResponse | null {
  if (!isRecord(value) || !hasExactKeys(value, ["room"])) return null;
  const room = parseRoom(value.room);
  return room ? { room } : null;
}

export function parseRoomErrorEnvelope(value: unknown): RoomErrorEnvelope | null {
  if (!isRecord(value) || !hasExactKeys(value, ["error"]) || !isRecord(value.error)) return null;
  if (!hasExactKeys(value.error, ["code", "message", "correlationId", "recoverable"])) return null;
  const { code, message, correlationId, recoverable } = value.error;
  if (typeof code !== "string" || !ROOM_ERROR_CODES.has(code)) return null;
  if (typeof message !== "string" || message.length === 0 || message.length > 300) return null;
  if (typeof correlationId !== "string" || correlationId.length === 0 || correlationId.length > 128) return null;
  if (typeof recoverable !== "boolean") return null;
  return { error: { code, message, correlationId, recoverable } };
}
