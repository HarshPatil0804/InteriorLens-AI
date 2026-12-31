# Data Contracts — InteriorLens AI

**Version**: 3.0.0

**Phase**: 01 — Requirements & Architecture; Phase 03B.1 authentication extension; Phase 03B.2 project API implementation and contract alignment; Phase 03D room photograph upload and authenticated preview

**Status** — Authoritative specification with Phase 02A, 02D, 03B.1, 03B.2 and 03D amendments. Phase 03B.2 implements the Project API at contract 3.0.0; Phase 03D implements multipart room photograph upload at Room contract 2.2.0 with 2.1.0 upload compatibility and the authenticated preview operation; unrelated contracts keep their own versions.

---

## 1. Contract Authority

This document is the **single source of truth** for all typed interfaces in InteriorLens AI.

- **No code may define its own types** for cross-module contracts
- All API requests/responses **must conform** to the contracts defined here
- Changes require updating this document **and** `docs/ARCHITECTURE_DECISIONS.md` with reasoning
- Versioning: Semantic versioning (MAJOR.MINOR.PATCH)

---

## 2. Common Types

```typescript
// Base identifiers
type ProjectId = string & { readonly __brand: unique symbol };
type RoomId = string & { readonly __brand: unique symbol };
type VariantId = string & { readonly __brand: unique symbol };
interface AssetIdentity {
  brand_id: BrandId;
  product_id: string;
  asset_version: AssetVersion;
}
interface AssetPin extends AssetIdentity { sha256: string }
type BrandId = string & { readonly __brand: unique symbol };
type UserId = string & { readonly __brand: unique symbol };
type JobId = string & { readonly __brand: unique symbol };
type ModelVersion = string & { readonly __brand: unique symbol };
type AssetVersion = string & { readonly __brand: unique symbol };

// Timestamp (ISO 8601 UTC)
type ISODateTime = string & { readonly __brand: unique symbol };

// Correlation ID for tracing
type CorrelationId = string & { readonly __brand: unique symbol };

// File reference
interface FileRef {
  fileId: string; // opaque handle, server resolves only after authorization
  mimeType: string;
  sizeBytes: number;
  sha256: string;            // Content hash for integrity
  uploadedAt: ISODateTime;
}
```

---

## 3. Project Contracts

### 3.1 Project

```typescript
interface Project {
  id: ProjectId;
  name: string;
  clientName?: string;           // Reserved; omitted until PB-13 encryption/key management
  description?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  createdBy: UserId;
  status: 'active' | 'archived' | 'deleted';
  thumbnailRef?: FileRef;        // Reserved; omitted in Phase 03B.2
  metadata: ProjectMetadata;
}

interface ProjectMetadata {
  roomCount: number;
  variantCount: number;
  lastRenderAt?: ISODateTime;
  tags: string[];                // Reserved; always [] in Phase 03B.2
}
```

### 3.2 Project API

```typescript
// POST /projects
interface CreateProjectRequest {
  name: string;
  description?: string;
}

interface CreateProjectResponse {
  project: Project;
}

// GET /projects
interface ListProjectsRequest {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: Project['status'];
  sortBy?: 'createdAt' | 'updatedAt' | 'name';
  sortOrder?: 'asc' | 'desc';
}

interface ListProjectsResponse {
  projects: Project[];
  total: number;
  page: number;
  pageSize: number;
}

// GET /projects/{projectId}
interface GetProjectResponse {
  project: Project;
  rooms: Pick<Room, "id" | "name" | "status">[];
  variants: Pick<Variant, "id" | "name" | "status">[];
}

// PATCH /projects/{projectId}
interface UpdateProjectRequest {
  name?: string;
  description?: string;
  status?: 'active' | 'archived';
}
// DELETE /projects/{projectId} returns 204 after revocation
// PATCH returns GetProjectResponse
```

**Phase 03B.2 implementation note (Project contract 3.0.0)** — The five project operations are implemented at contract 3.0.0. `POST /projects` returns 201. `DELETE` returns 204 after owner access is revoked by soft deletion; deleted projects behave as absent. Request validation limits: `name` is 1–120 characters, must not be blank and rejects NUL and other control characters; `description` is up to 2000 characters, permits newline, carriage return and tab, rejects other control characters, and is nullable on PATCH to clear it; `status` on PATCH accepts only `active` or `archived`. `PATCH` requires at least one supported field and rejects null `name` or `status`. Unknown fields, duplicate JSON keys, non-finite numbers, malformed UTF-8 and JSON bodies over 64 KiB are rejected with 400 `INVALID_REQUEST`. A nonempty JSON body on POST or PATCH must use a single `Content-Type: application/json` header, optionally with `charset=utf-8`; a missing, duplicate or unsupported media type returns 415 `UNSUPPORTED_MEDIA_TYPE`; an empty body returns 400 `INVALID_REQUEST`. List defaults are `page=1` (range 1–1,000,000), `pageSize=20` (range 1–100), `sortBy=createdAt` (`createdAt`, `updatedAt` or `name`; name sort is case-insensitive), `sortOrder=desc` (`asc` or `desc`), optional `status` filter (`active` or `archived`; `deleted` matches no rows) and `search` up to 200 characters matching project name case-insensitively with `%`, `_` and backslash escaped. `search` containing NUL, C0 control characters or DEL is rejected with 400 `INVALID_REQUEST`. Pagination uses owner-scoped SQL `COUNT`, `LIMIT` and `OFFSET` with deterministic ordering (sort column plus project `id` ascending as tie-break); `total` counts every matching project for the owner, not only the current page. Unknown query parameters and duplicate query or `Contract-Version` parameters are rejected. `clientName` is deferred until PB-13 encryption and key management requirements are satisfied; `tags` is deferred to a future approved development scope. Neither is accepted on write in 3.0.0: requests that include `clientName` or `tags` are rejected with 400 `INVALID_REQUEST`, not silently discarded. Response `Project.clientName` and `thumbnailRef` are reserved and omitted; `metadata.tags` is always `[]` and `variants` is always `[]`. Unmatched paths under `/projects` return the §9 error envelope with 404 `NOT_FOUND` and `Contract-Version: 3.0.0`; unrelated routes keep existing behavior. Room upload and the room mask operations remain unimplemented.

**Phase 03C frontend BFF note** — The frontend exposes same-origin BFF routes `/api/projects` (GET list, POST create) and `/api/projects/[projectId]` (GET detail, PATCH update, DELETE soft delete) that call the Project API 3.0.0 routes above. They are not new backend contracts: they preserve the Project 3.0.0 request and response shapes, accept only allowlisted parameters and fields, validate upstream responses at runtime, and return the same §9 error envelope shape with safe messages. Browser code never receives backend tokens, upstream addresses or raw upstream errors. `GET` and `DELETE` reject real request bodies while treating an empty stream as bodyless. Mutations require a same-origin browser request. Phase 03C adds no backend contract version or schema change.

---

## 4. Room Contracts

### 4.1 Room

```typescript
interface Room {
  id: RoomId;
  projectId: ProjectId;
  name: string;
  originalImage: FileRef;              // Immutable original
  originalImageHash: string;           // SHA-256 of original
  sourceWidth: number; sourceHeight: number; // raw pixels
  orientedSha256: string;
  width: number; height: number; // oriented pixel dimensions
  masks?: RoomMasks;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  status: 'ready' | 'processing' | 'failed';
}

type Origin = { kind: 'model'; modelId: string; modelVersion: ModelVersion; weightsSha256: string }
  | { kind: 'manual'; producer: string; producerVersion: string };
interface MaskPin {
  id: string; revision: number; sha256: string;
  origin: Origin; preprocessingVersion: string; preprocessingSha256: string;
}
interface AcceptedMask extends MaskPin {
  role: 'wall' | 'floor' | 'footprint' | 'guard' | 'shadow' | 'glow' | 'permitted';
  originalImageHash: string; bitmap: FileRef; parent?: MaskPin;
}

interface RoomMasks {
  wallMasks: WallMask[];
  floorMasks: FloorMask[];
  accepted: AcceptedMask[]; // only validated room-scoped references
  segmentationCompletedAt: ISODateTime;
  confidenceScores: ConfidenceScores;
}

interface WallMask {
  mask: MaskPin; wallNumber: number;
  polygon: Point[];                    // Clockwise, normalized 0-1
  label?: string;                      // "north", "feature-wall", etc.
  areaRatio: number;                   // 0-1 of image area
  confidence: number;                  // 0-1
}

interface FloorMask {
  mask: MaskPin;
  polygon: Point[];                    // Clockwise, normalized 0-1
  plane: PlaneParameters;              // For perspective warp
  areaRatio: number;
  confidence: number;
}

interface PlaneParameters {
  // oriented pixel centres to rectified plane pixels, homogeneous divide
  homography: number[][];              // [[h11,h12,h13],[h21,h22,h23],[h31,h32,h33]]
  // Real-world scale
  mmPerPixel: number; // positive calibrated rectified scale
  // Plane normal in camera coordinates
  normal: [number, number, number];
  distance: number; // mm
}

interface Point {
  x: number;  // 0-1 normalized
  y: number;  // 0-1 normalized
}

interface ConfidenceScores {
  wallMean: number;
  wallMin: number;
  floorMean: number;
  floorMin: number;
}
```

### 4.2 Room API

Persist geometry and accepted permissions before variant creation. The server derives and records placement footprints and bounded effect and guard masks from validated placement drafts, never from unchecked client bitmaps. Return these pins through the room masks response and the permission preparation endpoint in §6.2.

Apply EXIF orientation once to the derivative. Never return original EXIF. Use oriented W,H > 1 and finite normalized Point coordinates with top-left origin, right/down axes and pixel centres (x × (W−1), y × (H−1)). Invert CSS scaling, device pixel ratio where relevant, letterboxing, pan, zoom and rotation before mapping clicks. Reject padding and out-of-range inputs. Round only at final sampling under the pinned renderer policy. Plane homographies must be finite, nonsingular and valid over the selected region. Invert for plane-to-image projection.

Number visible wall instances uniquely from 1 in stable spatial order (leftmost then topmost, then mask ID), persisting numbers with the accepted set. MaskPin resolves to an immutable AcceptedMask in that project and room. Verify SHA-256 of the exact lossless bitmap bytes, dimensions and role. Persist accepted preprocessing records by digest. Manual correction preserves origin and parent. Pure manual geometry uses the versioned manual origin. Only validated accepted revisions can enter a render.

`GET /projects/{projectId}/rooms/{roomId}/masks/{maskId}/revisions/{revision}` returns AcceptedMask. `POST /projects/{projectId}/rooms/{roomId}/masks/{maskId}/revisions` takes a base MaskPin, corrected polygon and optional corrected plane. Validate ownership and geometry, derive the bitmap server-side and append atomically. Return the new AcceptedMask or 409 on a stale base. Validate historical references against the frozen state during replay.

```typescript
// POST /projects/{projectId}/rooms
interface UploadRoomRequest {
  name: string;
  file: Blob; // multipart/form-data
}

interface UploadRoomResponse {
  room: Room;
  // Multipart upload is validated before acceptance. No direct storage access.
}

// Phase 03D implementation note (Room contract 2.2.0): POST /projects/{projectId}/rooms
// accepts exactly one multipart/form-data name field (1-120 characters, not blank,
// no control characters, UTF-8) and one file field (JPEG, PNG or WebP) with no
// extra fields, query parameters or content. The upload is authorized against the
// parent project before the body is read. The compressed file cap is 50,000,000
// bytes, enforced independently from a maximum 1,048,576-byte multipart request
// overhead; streaming bytes go to private staging and unrestricted bodies are
// never buffered in memory. Before allocation, JPEG/PNG/WebP signature, decoder
// format and declared media type must agree; each side must be 2-8,000 px, total
// pixels at most 24,000,000, and estimated RGBA decoded bytes at most 96,000,000.
// Animated/multi-frame inputs, HEIC and all other formats are rejected. A separate
// worker runs under an OS-enforced 1,024 MiB memory ceiling with a 15-second parent
// timeout; one decoder is active and a concurrent upload receives immediate 503
// SERVICE_UNAVAILABLE with Retry-After: 1 (no queue). Processing requires 1,536 MiB
// measured available system memory before staging or decoding. EXIF orientation is
// applied once, colour is normalized to sRGB (alpha flattened on warm ivory), and
// the immutable original is stored unchanged while the working preview is a
// metadata-free JPEG with a 1,600 px maximum long edge. Responses return 201 with
// the Room shape above and Contract-Version 2.2.0; errors use the section 9 envelope
// with codes UNAUTHENTICATED, INVALID_REQUEST, NOT_FOUND, METHOD_NOT_ALLOWED,
// UNSUPPORTED_MEDIA_TYPE, FILE_TOO_LARGE (413), UNSUPPORTED_IMAGE (415),
// INVALID_IMAGE (400), INTERNAL_ERROR and SERVICE_UNAVAILABLE. Success, rejection,
// timeout, crash and restart clean staging and unpublished files. PB-13 retention,
// encryption and durable deletion remain OPEN; uploads are for local development
// and controlled testing only. The authenticated Next.js BFF route
// POST /api/projects/[projectId]/rooms verifies the session and same-origin request,
// caps declared Content-Length at 51,048,576 bytes, and streams the multipart body
// to the fixed local FastAPI origin with Contract-Version 2.2.0 without buffering.
// Upload compatibility: the backend also accepts Contract-Version 2.1.0 on POST
// and echoes the accepted request version, so existing 2.1.0 upload clients keep
// working under the MINOR version rule. Preview requires exact Contract-Version 2.2.0.
//
// Phase 03D preview implementation note (Room contract 2.2.0):
// GET /projects/{projectId}/rooms/{roomId}/preview returns only the sanitized
// working JPEG for a ready room owned by the verified caller. Missing, foreign,
// deleted and non-ready rooms return the same safe 404 NOT_FOUND envelope without
// IDs or metadata; unauthenticated requests remain 401 UNAUTHENTICATED. Query
// parameters and request bodies are rejected. The backend reads only the room's
// oriented working object, rejects symlinks, traversal and replacement races,
// verifies the stored SHA-256 and metadata-free JPEG integrity, and enforces the
// 10,000,000-byte preview limit for new and served previews. The response is
// image/jpeg with exact Content-Length, Cache-Control: private, no-store,
// Pragma: no-cache, Expires: 0, Vary: Authorization and
// X-Content-Type-Options: nosniff. The authenticated Next.js BFF route
// GET /api/projects/[projectId]/rooms/[roomId]/preview verifies the cookie
// session, rejects cross-site, query and body input, forwards only the verified
// bearer token to the fixed local origin, validates the upstream headers, length
// and JPEG bytes, and returns private, no-store image bytes with Vary: Cookie and
// nosniff. Preview error envelopes use Cache-Control: private, no-store with the
// same platform safety headers. Next.js data and image caching are disabled; the browser uses a native
// <img> with no public image-optimizer cache. Next.js App Router strips the
// Content-Length header from route-handler responses and uses chunked framing;
// the backend still sends and the BFF validates the exact byte length.

// GET /projects/{projectId}/rooms/{roomId}
interface GetRoomResponse {
  room: Room;
}

// GET /projects/{projectId}/rooms/{roomId}/masks
interface GetRoomMasksResponse {
  masks: RoomMasks;
  previewUrl: string; // authorized metadata-stripped oriented derivative
}

// POST /projects/{projectId}/rooms/{roomId}/masks/regenerate
interface RegenerateMasksRequest {
  modelId: string;
  modelVersion: ModelVersion; // approved registry entry
}

interface RegenerateMasksResponse {
  jobId: JobId;
  status: 'queued';
}
```

---

## 5. Catalogue Contracts

### 5.1 Catalogue Item (Brand-Aware)

```typescript
interface CatalogueItem {
  brand_id: BrandId;
  product_id: string; // exact manufacturer code within this brand
  name: string;                        // Marketing name
  category: CatalogueCategory;
  subcategory?: string;
  
  // Versioned assets
  assets: CatalogueAsset[];
  currentAsset: AssetPin; // browsing only
  
  // Colour / appearance
  colourData?: ColourData;
  textureData?: TextureData;
  model3dData?: Model3dData;
  spriteData?: SpriteData;
  
  // Metadata
  manufacturer: string;
  collection?: string;
  price?: number;                      // In minor units (cents)
  currency?: string;
  url?: string;                        // Manufacturer product page
  tags: string[];
  
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  status: 'active' | 'discontinued' | 'draft';
}

type CatalogueCategory = 'wall-colour' | 'floor-tile' | 'floor-texture' | 'light-fixture' | 'wall-mounted';

interface ColourData {
  // Authoritative colour specification
  lab: [number, number, number];       // CIE L*a*b* (D65)
  srgb: [number, number, number];      // sRGB 0-255 for display
  hex: string;                         // #RRGGBB
  finish: PaintFinish;                 // Manufacturer finish
  opacity?: number;                    // 0-1 for glazes
}

type PaintFinish = 'flat' | 'matte' | 'eggshell' | 'satin' | 'semi-gloss' | 'gloss' | 'high-gloss';

interface TextureData {
  // Tile / texture specification
  patternType: TexturePattern;
  dimensions: { widthMm: number; heightMm: number; thicknessMm?: number };
  repeatable: boolean;
  groutSpec?: GroutSpec;
}

type TexturePattern = 'straight' | 'diagonal' | 'herringbone' | 'basket-weave' | 'random' | 'custom';

interface GroutSpec {
  widthMm: number;
  colourLab: [number, number, number];
  colourHex: string;
}

interface SpriteData {
  cutout: FileRef; depth: FileRef; mountingPoints: MountingPoint[];
  dimensions: { widthMm: number; heightMm: number; depthMm: number };
}
interface Model3dData {
  format: 'glb' | 'gltf' | 'usdz' | 'obj';
  assetRef: FileRef;
  dimensions: { widthMm: number; heightMm: number; depthMm: number };
  // PBR material references
  materials: PbrMaterial[];
  // Mounting points for placement
  mountingPoints: MountingPoint[];
  // Emissive areas for "lights on"
  emissiveAreas?: EmissiveArea[];
}

interface PbrMaterial {
  name: string;
  albedoRef?: FileRef;
  normalRef?: FileRef;
  roughnessRef?: FileRef;
  metallicRef?: FileRef;
  emissiveRef?: FileRef;
}

interface MountingPoint {
  id: string;
  position: [number, number, number];   // Local coordinates (mm)
  normal: [number, number, number];
  type: 'ceiling' | 'wall' | 'floor' | 'free';
}

interface EmissiveArea {
  materialName: string;
  intensityCandela: number;
  colourTemperatureK: number;
}

interface CatalogueAsset extends AssetPin {
  type: 'colour' | 'texture' | 'model3d' | 'sprite' | 'thumbnail';
  ref: FileRef; // primary file
  members: { role: string; file: FileRef }[]; // includes primary, unique roles
  createdAt: ISODateTime;
}
```

### 5.2 Brand

```typescript
interface Brand {
  brand_id: BrandId;
  name: string;
  displayName: string;
  logoRef?: FileRef;
  website?: string;
  contactEmail?: string;
  isActive: boolean;
  createdAt: ISODateTime;
}
```

### 5.3 Catalogue API

The immutable identity is (brand_id, product_id, asset_version). Preserve manufacturer spelling, case and leading zeros. A product_id alone is ambiguous. Encode each route segment separately. Product lookup returns available versions. Resolve the exact AssetPin for rendering, never a mutable current pointer. One version identifies a bundle with a canonical SHA-256 over its metadata and sorted constituent file roles and digests. Verify every member. Never construct storage paths from request values.

```typescript
// GET /catalogue/search
interface CatalogueSearchRequest {
  query?: string;
  category?: CatalogueCategory;
  brand_id?: BrandId;
  colourFamily?: string;               // "blue", "neutral", "warm", etc.
  priceMin?: number;
  priceMax?: number;
  finish?: PaintFinish;
  page?: number;
  pageSize?: number;
  sortBy?: 'name' | 'price' | 'createdAt' | 'relevance';
  sortOrder?: 'asc' | 'desc';
}

interface CatalogueSearchResponse {
  items: CatalogueItem[];
  total: number;
  page: number;
  pageSize: number;
  facets: SearchFacets;
}

interface SearchFacets {
  brands: { brand_id: BrandId; count: number }[];
  categories: { category: CatalogueCategory; count: number }[];
  finishes: { finish: PaintFinish; count: number }[];
  priceRange: { min: number; max: number };
}

// GET /catalogue/{brand_id}/{product_id}
interface GetCatalogueItemResponse {
  item: CatalogueItem;
}

// POST /catalogue (admin)
interface CreateCatalogueItemRequest {
  asset: AssetPin; // verify against trusted staged bundle
  brand_id: BrandId;
  product_id: string;
  name: string;
  category: CatalogueCategory;
  subcategory?: string;
  colourData?: ColourData;
  textureData?: TextureData;
  model3dData?: Model3dData;
  spriteData?: SpriteData;
  manufacturer: string;
  collection?: string;
  price?: number;
  currency?: string;
  url?: string;
  tags?: string[];
}

// POST /catalogue/bulk (admin)
interface BulkImportRequest {
  items: CreateCatalogueItemRequest[];
  assetMapping: CatalogueAsset[];
}

interface BulkImportResponse {
  imported: number;
  failed: { item: CreateCatalogueItemRequest; error: string }[];
}
```

---

## 6. Variant Contracts

### 6.1 Variant

```typescript
interface Variant {
  id: VariantId;
  projectId: ProjectId;
  roomId: RoomId;
  name: string;
  description?: string;
  
  // Render specification (deterministic)
  renderSpec: RenderSpec;
  
  // Output
  renderOutput?: RenderOutput;
  
  // Lineage
  parentVariantId?: VariantId;         // For branching
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  createdBy: UserId;
  status: 'draft' | 'rendering' | 'ready' | 'failed';
  tags: string[];
}

interface OperationBase {
  operationId: string; dependsOn: string[];
  permitted: MaskPin; guard?: { mask: MaskPin; widthPx: number };
}
type RenderOperation = OperationBase & (
  | { category: 'wall-colour'; parameters: WallColourParameters }
  | { category: 'floor-texture'; parameters: FloorTextureParameters }
  | { category: 'light-fixture'; parameters: LightFixtureParameters }
);
interface RenderSpec {
  stateRevision: number; operations: RenderOperation[];
  configVersion: string; configSha256: string; seed: number;
}
interface RenderManifest {
  contractVersion: '2.0.0'; projectId: ProjectId; roomId: RoomId;
  originalFileId: string; originalImageHash: string; orientedSha256: string;
  width: number; height: number; coordinates: 'oriented-centres-v1';
  renderSpec: RenderSpec; rendererVersion: string; runtimeDigest: string;
  profileDigest: string; encoderVersion: string; encoderSettingsDigest: string;
}
interface WallColourParameters {
  wallMask: MaskPin; wallNumber: number;
  asset: AssetPin; // wall-colour
  finish?: PaintFinish;                // Override catalogue default
  opacity?: number;                    // 0-1
  blendMode: 'multiply' | 'overlay' | 'color' | 'normal'; // Default: multiply
}

interface FloorTextureParameters {
  floorMask: MaskPin; plane: PlaneParameters; geometryRevision: number; geometrySha256: string;
  asset: AssetPin; // floor-tile or floor-texture
  layoutPattern: TexturePattern;
  patternOrigin?: Point;               // Normalized 0-1, default: mask centroid
  patternRotationDeg?: number;         // Default: 0
  grout?: GroutSpec;                   // Override catalogue default
  scaleFactor?: number;                // 1.0 = catalogue mm/px, default: 1.0
}

interface LightFixtureParameters {
  position: Point;                     // Click position normalized 0-1
  asset: AssetPin; // light-fixture or wall-mounted
  geometryRevision: number; geometrySha256: string;
  mountingPointId: string; plane: PlaneParameters; scaleFactor: number;
  footprint: MaskPin; shadowRegion?: MaskPin; glowRegion?: MaskPin;
  depth?: FileRef;
  heightOffsetMm?: number;             // For pendants/chandeliers
  rotationDeg: number; // yaw about mounting normal
  lightState: 'on' | 'off';
  intensityScale?: number;             // 0-1 multiplier for emissive
  castShadows: boolean;                // Default: true
}

interface RenderOutput {
  renderRef: FileRef;                  // Final render image
  thumbnailRef: FileRef;               // Downscaled for UI
  beforeRef: FileRef; // oriented metadata-stripped derivative
  metadata: RenderMetadata;
  completedAt: ISODateTime;
  renderDurationMs: number;
}

interface RenderMetadata {
  // For audit / reproducibility
  manifest: RenderManifest;
  specHash: string; // SHA-256 of canonical resolved RenderSpec
  manifestHash: string; // private render key
  softwareVersions: {
    renderer: string;
    opencv: string;
    numpy: string;
    pillow: string;
  };
  warnings: string[];
}
```

### 6.2 Variant API

Before saving, POST /projects/{projectId}/rooms/{roomId}/masks/prepare accepts PrepareMasksRequest and returns PrepareMasksResponse. Validate approved surface geometry or manual placement, derive immutable permission masks and return the resolved operation for owner review. Do not render or invoke segmentation. Bind permissions to the reviewed operation and current source. Reject changed inputs at submission until permissions are refreshed.

```typescript
type PrepareMasksRequest = Pick<OperationBase, 'operationId' | 'dependsOn'> & {
  guardWidthPx?: number; configVersion: string; configSha256: string;
} & (
  | { category: 'wall-colour'; parameters: WallColourParameters }
  | { category: 'floor-texture'; parameters: FloorTextureParameters }
  | { category: 'light-fixture'; parameters: Omit<LightFixtureParameters, 'footprint' | 'shadowRegion' | 'glowRegion'> }
);
interface PrepareMasksResponse { operation: RenderOperation; masks: AcceptedMask[] }
```

CreateVariantRequest carries one nonempty ordered operation list of a single category. Validate the discriminated union strictly. One operation per assigned numbered wall, no duplicates. Require matching wall number and mask, validated floor plane and revision, or an explicit mounting anchor on the pinned asset. Derive positive scale from catalogue dimensions and calibrated plane. Validate rotation and any depth reference. Require separate accepted shadow and glow masks for enabled effects. Authorize every permitted bitmap and guard independently of the caller. Missing references fail closed.

Resolve defaults and freeze the server-built RenderManifest at creation. Unique operation IDs may depend only on earlier operations. Undo/redo select immutable states, edits branch via parentVariantId and reset returns to the original. A future major may allow mixed lists ordered walls, floors, then objects back-to-front. Reject mixed lists in v2. All engines consume the same manifest, current operation and prior lossless buffer and return a bounded layer for verified composition.

Apply RFC 8785 canonical JSON to schema-validated objects with resolved defaults, explicit types, unique keys, finite interoperable numbers and ordered arrays. Normalize negative zero. Hash UTF-8 bytes with SHA-256 as lowercase hex. Omit audit times and job IDs. During hashing, references to files contribute immutable file ID and digest only, never upload timestamps. No cross-project reuse.

Creation and explicit render submission share one dispatcher. The render endpoint accepts priority only. An acknowledgement of started corresponds to running or a later terminal state on polling. Return RenderOutput only for completed jobs and RenderError for failed jobs. Cancellation yields failed with code CANCELLED and no publication.

```typescript
// POST /projects/{projectId}/variants
interface CreateVariantRequest {
  roomId: RoomId;
  name: string;
  description?: string;
  renderSpec: RenderSpec;
}

interface CreateVariantResponse {
  variant: Variant;
  renderJobId?: JobId;                 // If async rendering triggered
}

// GET /projects/{projectId}/variants
interface ListVariantsRequest {
  roomId?: RoomId;
  status?: Variant['status'];
  page?: number;
  pageSize?: number;
}

interface ListVariantsResponse {
  variants: Variant[];
  total: number;
}

// GET /projects/{projectId}/variants/{variantId}
interface GetVariantResponse {
  variant: Variant;
  renderUrl?: string;                  // Signed URL for render output
  thumbnailUrl?: string;
  beforeUrl?: string;
}

// POST /projects/{projectId}/variants/{variantId}/render
interface RenderVariantRequest {
  priority?: 'low' | 'normal' | 'high';
}

interface RenderVariantResponse {
  jobId: JobId;
  status: 'queued' | 'started';
}

// GET /render/jobs/{jobId}
interface GetRenderJobResponse {
  jobId: JobId;
  variantId: VariantId;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress?: number;                   // 0-100
  result?: RenderOutput;
  error?: RenderError;
  startedAt?: ISODateTime;
  completedAt?: ISODateTime;
}

type RenderError = ApiError["error"];
```

---

## 7. Segmentation Contracts

### 7.1 Segmentation Job

```typescript
interface SegmentationJob {
  id: JobId;
  projectId: ProjectId;
  roomId: RoomId;
  modelId: string;
  modelVersion: ModelVersion;
  status: 'queued' | 'running' | 'completed' | 'failed';
  requestedAt: ISODateTime;
  startedAt?: ISODateTime;
  completedAt?: ISODateTime;
  result?: RoomMasks;
  error?: RenderError;
}
```

### 7.2 Segmentation API

GET /segmentation/jobs/{jobId} returns SegmentationJob. DELETE /segmentation/jobs/{jobId} requests cancellation and returns 202. Resolve owner and project before either action. A full queue returns 503 SERVICE_UNAVAILABLE with retry guidance. Cancelled jobs fail with CANCELLED. Validate model output before committing any accepted revision.

```typescript
// POST /segmentation/walls
interface SegmentWallsRequest {
  projectId: ProjectId;
  roomId: RoomId;
  modelId: string;
  modelVersion: ModelVersion;
  confidenceThreshold?: number;        // Cannot lower approved profile minimum
}

interface SegmentWallsResponse {
  jobId: JobId;
}

// POST /segmentation/floor
interface SegmentFloorRequest {
  projectId: ProjectId;
  roomId: RoomId;
  modelId: string;
  modelVersion: ModelVersion;
  confidenceThreshold?: number;
  estimatePlane?: boolean;             // Default true. Require accepted plane before rendering.
}

interface SegmentFloorResponse {
  jobId: JobId;
}
```

---

## 8. Export Contracts

### 8.1 Export

```typescript
interface ExportPackage {
  id: string;
  projectId: ProjectId;
  variantIds: VariantId[];
  format: 'png' | 'jpeg' | 'pdf' | 'zip';
  options: ExportOptions;
  status: 'queued' | 'running' | 'completed' | 'failed';
  downloadUrl?: string;                // Signed URL, 1-hour expiry
  createdAt: ISODateTime;
  completedAt?: ISODateTime;
}

interface ExportOptions {
  dpi: number;                         // 72, 150, 300, 600
  includeMetadata: boolean;            // Embed JSON in PNG tEXt / PDF metadata
  includeBeforeAfter: boolean;         // Side-by-side comparison
  includeProductSpecs: boolean;        // Catalogue data sheets
  namingTemplate?: string;             // e.g., "{project}-{room}-{variant}"
}
```

### 8.2 Export API

```typescript
// POST /projects/{projectId}/exports
interface CreateExportRequest {
  variantIds: VariantId[];
  format: ExportPackage['format'];
  options: ExportOptions;
}

interface CreateExportResponse {
  export: ExportPackage;
}

// GET /projects/{projectId}/exports/{exportId}
interface GetExportResponse {
  export: ExportPackage;
}
```

---

## 9. Error Contracts

```typescript
interface ApiError {
  error: {
    code: string;                      // Machine-readable: "INVALID_REQUEST", "UNAUTHENTICATED", "NOT_FOUND", "UNSUPPORTED_MEDIA_TYPE", "INTERNAL_ERROR"
    message: string;                   // Human-readable
    correlationId: CorrelationId;
    details?: Record<string, unknown>;
    recoverable: boolean;
    retryAfterMs?: number;
  };
}

// HTTP Status mapping
// 400 - VALIDATION_ERROR, INVALID_REQUEST
// 401 - UNAUTHENTICATED
// 403 - FORBIDDEN (known visible resource, prohibited action)
// 404 - NOT_FOUND (indistinguishable absent or inaccessible private resource)
// 409 - CONFLICT (concurrent modification)
// 415 - UNSUPPORTED_MEDIA_TYPE (nonempty JSON body with missing, duplicate or unsupported Content-Type)
// 422 - UNPROCESSABLE_ENTITY (semantic validation failed)
// 429 - RATE_LIMITED
// 500 - INTERNAL_ERROR
// 503 - SERVICE_UNAVAILABLE (queue full, model loading)
```

---

### 9.1 Process liveness (F01)

`GET /health` is the sole public FastAPI liveness probe. No authentication, request body or query parameters. Return HTTP 200 with Content-Type `application/json` and exactly `{"status":"ok"}` (HealthResponse has one required literal status field). Set Cache-Control: no-store. Respond with Contract-Version: 2.1.0. The request header is optional only here. If supplied it must equal 2.1.0.

A successful response confirms that the API process can answer this request. Do not touch configuration secrets, files, project data, storage, network dependencies, databases, queues, GPU, models or inference. Never return paths, credentials, environment values, host details, diagnostics or private metadata. Future dependency readiness requires a separate approved contract.

Reject a nonempty body, query parameters or unsupported version with 400 INVALID_REQUEST. Unsupported methods return 405 METHOD_NOT_ALLOWED with Allow: GET. A handled internal failure returns 500 INTERNAL_ERROR. Use §9 ApiError with a generic message, opaque correlationId, recoverable flag and no details. Do not reflect inputs or exceptions. Never report success on probe failure. A stopped process may provide no HTTP response.

### 9.2 Local frontend connection snapshot

Next.js exposes only GET /api/connection on the frontend origin. No authentication, query, request body or destination input. Contract-Version is optional here and must equal 2.2.0 when supplied. A valid request returns HTTP 200 application/json, Cache-Control: no-store, Contract-Version: 2.2.0 and exactly one ConnectionSnapshot field, `connected: boolean`. HTTP 200 denotes delivery of a snapshot. Only true confirms process connectivity at that moment. No readiness claim or polling. Reload to check again.

The handler sends a fresh GET /health with Contract-Version: 2.1.0 to the single allowed local origin in System architecture §3. Never forward client credentials or follow redirects. Require §9.1 success including exact schema, no-store and version. Bound the call including body consumption to two seconds and the tiny response to 1 KiB. Fail closed to false on any transport, configuration or validation failure. No upstream diagnostic fields or addresses may reach the browser.

Invalid GET inputs return 400 INVALID_REQUEST using §9 ApiError. Non-GET methods return 405 with Allow: GET and no payload. No other backend operation is exposed.

### 9.3 Authenticated identity (`GET /auth/me`)

`GET /auth/me` is the only protected FastAPI identity operation in Phase 03B.1. It requires a valid Supabase Auth access token in exactly one `Authorization: Bearer <token>` header. Missing, duplicated, malformed, unsigned, wrongly signed, wrongly issued, wrongly targeted, expired, anonymous, service-role or otherwise invalid tokens return 401 UNAUTHENTICATED with `WWW-Authenticate: Bearer` using §9 ApiError. Authentication is checked before version validation. Access tokens are never returned, logged or included in an error.

After authentication, the request must send `Contract-Version: 2.3.0` exactly once. Missing, duplicate or other versions, query parameters and nonempty bodies return 400 INVALID_REQUEST using §9 ApiError. Non-GET methods return 405 METHOD_NOT_ALLOWED with `Allow: GET`. A handled internal failure returns 500 INTERNAL_ERROR with a generic message and fresh opaque correlationId. Every response sets `Cache-Control: no-store` and `Pragma: no-cache`; successful responses also set `Contract-Version: 2.3.0` and `Vary: Authorization`. No CORS headers are added.

A successful response is HTTP 200 `application/json` with exactly this shape:

```typescript
interface AuthMeResponse {
  user: {
    id: UserId;            // canonical lowercase Supabase subject UUID (owner identifier)
    email: string | null;  // verified token email claim, or null when absent
  };
}
```

No access token, refresh token, session identifier, provider metadata, role, metadata fields or profile data are returned. Client-supplied owner headers, query values and body fields are ignored or rejected; ownership never comes from them. Supabase Auth is the trusted identity provider per ADR-019. Tokens must be signed with an asymmetric key (ES256 or RS256) published at the configured project's `/auth/v1/.well-known/jwks.json`; HS256, `none` and unsigned tokens are rejected. Verification checks the exact configured issuer, audience (default `authenticated`), expiration, `nbf` when present, `iat`, a UUID subject, `role: authenticated`, absence of anonymous or service-role identities, `session_id` format when present, and a bounded token size with 30 seconds of clock skew. Logout revokes refresh capability; an already issued access token stays cryptographically valid until it expires unless a separate revocation check is added in a later approved phase.

### 9.4 Project API errors (contract 3.0.0)

Project operations use the §9 envelope for all handled failures. `POST` and `PATCH` enforce a single `Content-Type: application/json` header with optional `charset=utf-8` for nonempty bodies; a missing, duplicate or unsupported media type returns 415 `UNSUPPORTED_MEDIA_TYPE`, and an empty body returns 400 `INVALID_REQUEST`. Any unmatched path under `/projects` (for example `/projects/` or `/projects/{projectId}/extra`) returns 404 `NOT_FOUND` with the canonical envelope and `Contract-Version: 3.0.0`; unrelated paths keep the framework default 404 response. Project errors use only the codes `UNAUTHENTICATED`, `INVALID_REQUEST`, `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `UNSUPPORTED_MEDIA_TYPE` and `INTERNAL_ERROR`, with no `details` field and no reflected input.

---

## 10. Contract Versioning
Each contract keeps an independent version in the table below. The Project contract advances to 3.0.0 for the Phase 03B.2 contract alignment: removal of the unimplemented `clientName` and `tags` request fields is a MAJOR Project change (ADR-021). Room advances to 2.2.0 for the additive preview operation (Phase 03D); existing 2.1.0 upload clients remain compatible because `POST /projects/{projectId}/rooms` accepts 2.1.0 or 2.2.0 and echoes the accepted version, while preview requires exact 2.2.0. `GET /auth/me` remains 2.3.0, `GET /health` remains 2.1.0, the frontend connection snapshot remains 2.2.0 and RenderManifest remains 2.0.0. Protected project operations require and echo Contract-Version 3.0.0 after authentication. Operations without an approved amendment keep the preimplementation 2.0.0 baseline. Reject unsupported versions with 400 INVALID_REQUEST after authentication. Never pass private paths or raw exception text in error details.

| Contract | Version | Breaking Change Policy |
|----------|---------|------------------------|
| AuthMeResponse (`GET /auth/me`) | 2.3.0 | Additive independent authenticated operation. |
| ConnectionSnapshot | 2.2.0 | Additive frontend-only operation. |
| Health | 2.1.0 | New standalone operation. Version paired request and response together. |
| Project | 3.0.0 | MAJOR: request field removal (Phase 03B.2); MINOR: optional fields only |
| Room | 2.2.0 | MINOR: multipart upload and authenticated preview operations (Phase 03D); upload also accepts 2.1.0; MAJOR: field removal, type change |
| CatalogueItem | 2.0.0 | MAJOR: field removal, type change; MINOR: new optional fields |
| Variant | 2.0.0 | MAJOR: renderSpec structure change |
| Export | 2.0.0 | MAJOR: format change |
| Segmentation | 2.0.0 | MAJOR: output structure change |

**Rule**: A MINOR release may add independent operations. Within an existing operation in the same MAJOR version, only add optional fields. Never remove or change required field types.

---

## 11. PENDING Decisions

### PENDING: Colour Space — CIE L*a*b* vs sRGB vs OKLab
**Context**: Authoritative colour spec needs perceptual uniformity.
**Options**: 
- L*a*b* (industry standard, device-independent)
- sRGB (web-native, lossy conversion)
- OKLab (perceptually uniform, modern, limited tool support)
**Decision**: 
**Blocked By**: Manufacturer data format survey; rendering pipeline precision requirements

### Rendering configuration

Pin both the registry version and canonical configuration digest. Resolve immutable configuration before rendering or reject the request.
