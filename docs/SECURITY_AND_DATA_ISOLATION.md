# Security and data isolation

**Phase 01B.2 specification, updated for Phase 03A implementation status.** The local foundation implements owner-scoped database queries, opaque private storage references with SHA-256 checks and fail-closed authorization primitives with synthetic test identities only. No HTTP endpoint exposes them. Authentication, encryption, uploads, signed URLs, deletion and deployment controls remain unimplemented. The tests below remain future acceptance criteria.

**Phase 03A implementation boundary.** `PrivateStorage` validates references, enforces the configured byte cap and rejects links, but it performs no ownership check. Only trusted server code may call it, with a project identifier that the same request already authorized for the trusted `OwnerContext` (for example with `require_project_access`). A client-supplied project or file identifier must never reach it directly. Room creation primitives take the original file reference and digests from trusted server-side storage results, not from a client payload. Authentication, key management and encryption remain unimplemented.

[Product requirements](PRODUCT_REQUIREMENTS.md) define security targets. [Data contracts](DATA_CONTRACTS.md) govern all payloads. Apply these controls to the [architecture](SYSTEM_ARCHITECTURE.md) and [rendering pipeline](RENDERING_PIPELINE.md).

## Ownership and access

- Set project ownership at creation from the trusted principal recorded in `createdBy`. Reject attempts to supply or change the owner. Deny access by default and allow only the owner.
- Authenticate each request before resolving the project. Check ownership and operation permissions on every read, write, delete, preview, download, export and job action. An ID alone grants no access.
- Filter project lists and searches by owner. Bind every child lookup and mutation to the authorized project and parent chain, including room, mask, variant and job. Use scoped database constraints to reject mismatched relationships.
- Workers must recheck ownership before reading inputs and publishing results. Deny stale jobs after deletion.
- Return 401 without valid authentication. Use identical 404 NOT_FOUND for absent and inaccessible private resources. Reserve 403 FORBIDDEN for prohibited actions on visible resources. Never expose another project's IDs or metadata.
- Authorize before private retrieval, render execution, cache lookup and delivery. Foreign keys alone cannot enforce authorization. Scope reads and writes by trusted owner, project and parent within a transaction. Recheck permissions before atomic publication and roll back on stale state. No MVP viewer tokens, public or anonymous sharing. Future sharing needs separate security review.
- Require cryptographic separation of customer projects with independent project keys and access checks before decryption. Encrypt client names at rest. Keep keys outside data storage.
- Serve private assets through authorized endpoints. Bind signed URLs to project, asset version and operation with one-hour expiry. Verify the requesting owner and current access on redemption. Prevent shared HTTP caching.

## Storage boundaries

Under `storage/projects/{projectId}/`, keep separate private areas with distinct write permissions.

| Area | Permitted contents and operations |
| --- | --- |
| `originals/` | Validated upload bytes, created once without replacement. Verify stored SHA-256 before use. Never edit in place. |
| `working/` | Versioned orientation-corrected derivatives for processing and display. |
| `masks/` | Validated segmentation and correction revisions bound to the source room and image digest. |
| `tmp/{jobId}/` | Private staging files for one upload or job, never served. |
| `renders/` | Completed variants, thumbnails and exports under distinct versioned references. |

- Keep approved catalogue assets read-only to renderers under `storage/catalogue/{brand_id}/{product_id}/{asset_version}/` and models under `storage/models/{modelName}/{version}/`. Never write customer content to either registry.
- Generate identifiers and paths on the server. Resolve `FileRef.fileId` only from trusted records. Never join client filenames, URLs or path strings to a storage root.
- Reject decoded traversal, mixed separators, absolute, drive and UNC paths, alternate streams and invalid identifiers. Verify containment by path components under the intended area. Refuse symlinks, junctions and other reparse points during file access to prevent link swaps.

## Upload and photograph privacy

- Enforce FR-PL-002 for JPEG, PNG and HEIC. Count streamed file bytes and stop above 50 MB (50,000,000 bytes), even without a reliable Content-Length. Stage privately before accepting the original.
- Check signature and decoder-detected format against the allowlist and declared type. Reject malformed, truncated, unsupported or multi-frame inputs. Fail explicitly if a safe HEIC decoder is unavailable.
- Bound dimensions, total pixels and estimated decoded bytes before allocation. Decode fully in a resource-limited worker with memory and time caps. Treat decompression warnings as failures. Publish only after validation succeeds.
- Preserve raw bytes including EXIF in the restricted original. Apply valid EXIF orientation once, including mirroring, to a lossless working copy. Use its dimensions for masks and placements. Reject invalid orientation and treat absent orientation as upright.
- Strip source metadata including GPS, camera identifiers and embedded previews from derivatives and responses. Leave optional EXIF fields unset. Allow only approved export metadata such as catalogue IDs, versions and timestamps.
- Process customer images locally by default. Prohibit training, unrelated reuse and external AI transfers of photographs, crops, masks or metadata without explicit customer consent and approved purpose, provider, retention and deletion terms. Disable outbound processing until approved.

## Request and render validation

- Use strict Pydantic v2 models for FastAPI inputs and outputs per the contracts. Reject unknown request fields, invalid enums, non-finite numbers, out-of-range values and inconsistent references before processing. Validate model results before storing or using them.
- Resolve exact catalogue IDs and pinned asset versions from approved records. Accept only wall-colour for walls, floor-tile or floor-texture for floors, and light-fixture or wall-mounted for placements. Reject missing, substituted or mismatched products.
- Verify rights for each version at import, rendering and export, including commercial use, modification and redistribution where applicable. Record the licence and expiry. Block unclear, expired or revoked permissions, including cache hits.
- Accept only selected masks belonging to the current project, room, source revision and surface type. Validate dimensions, normalized vertices, winding and nonzero, non-self-intersecting geometry. Require correction below confidence thresholds.
- Require finite normalized placement coordinates in [0, 1] on the oriented image. Map endpoints to the first and last pixels. Validate transforms, scale and floor perspective before compositing. Reject invalid geometry.
- Partition private caches by project and room. Use the canonical RenderManifest digest from Data contracts §6.2 via RenderMetadata.manifestHash. Include ordered inputs, approved mask revisions and hashes, model provenance, pinned asset bundles, runtime and encoder. Never share private blobs between projects. Reauthorize and verify hashes before serving hits. Purge on deletion and invalidate on revocation. Only verified immutable catalogue assets may share a separate read-only registry cache.
- Append corrections as immutable revisions and never rerun segmentation during render. Freeze validated segmentation before deterministic rendering. Constrain each change to its approved bitmap per Rendering pipeline §1.1. Antialiasing outside the base mask needs an explicit clipped guard bitmap and width. Require explicit bounded masks for shadows and emission or reject the effect.
- Clip blending and antialiasing to authorized pixels. Compare every outside pixel with the oriented source before publishing. Reject any difference. Preserve byte-identical lossless renders for identical frozen inputs with pinned encoders and no volatile metadata.
- Keep timestamped exports and lossy JPEG copies separate from canonical renders. JPEG recompression cannot guarantee outside-pixel equality. Require lossless output wherever exact preservation is required.

## Lifecycle and deployment

- Clean staging files on success, rejection, cancellation and failure. On restart and periodically, reclaim abandoned jobs after checking active leases. Restrict cleanup to the verified job directory.
- Retain originals for the project lifetime unless authorized deletion is requested. On deletion revoke access, cancel jobs and purge associated files, records, caches and keys. Track failures and retry. Prevent restoration of deleted projects from backups.
- Audit renders, exports and catalogue access with opaque user ID, time, action, outcome and correlation ID. Exclude personal details, images, EXIF, tokens, signed URLs and paths. Report failure, safe reason, recovery and correlation ID without exposing private data.
- For local development bind to loopback, restrict origins and filesystem permissions, protect SQLite and use synthetic fixtures. Use a local synthetic owner only for development. Until identity and isolation checks pass, prohibit shared deployments and real customer data.
- Before production require authenticated sessions, authorization, TLS, secret and key management, restricted service accounts, rate limits, patched decoders, encrypted backups and tested recovery. Authentication provider selection remains PENDING under the architecture document.

### PENDING: Decoder resource limits
**Context**: Compressed size alone cannot bound memory use.
**Options**: Fixed conservative limits reject some large photos. Tested worker profiles support more devices with additional validation.
**Decision**: PENDING. Require configured limits before enabling uploads.
**Blocked By**: Target hardware benchmarks and representative phone images.

### PENDING: Retention periods
**Context**: Abandoned files, caches, audit records and backups require expiry schedules.
**Options**: Short expiry reduces exposure. Longer retention supports recovery and investigation.
**Decision**: PENDING. Document maximum lifetimes and purge deadlines before customer use.
**Blocked By**: Customer agreements, privacy review and recovery requirements.

## Security acceptance tests (planned)

1. Create two projects for one owner and a third for another. Swap IDs across nested reads, writes, searches, thumbnails, jobs, downloads and exports. Verify no foreign bytes, metadata, side effects or cache hits. Deny anonymous access and expired, altered or replayed cross-owner links.
2. Attempt traversal, encoded separators, drive paths and junction swaps. Verify no access outside the intended area. Confirm one project's key cannot decrypt another project's records.
3. Test valid uploads at the byte limit, one byte over, spoofed formats, decompression bombs and interrupted streams. Verify bounded failure, cleanup, unchanged original hashes, correct mirrored orientation and no GPS leakage.
4. Reject unknown fields, invalid products, expired licences, stale masks, non-finite coordinates and out-of-bounds points. Verify both valid coordinate endpoints and invalidate caches on version changes.
5. Repeat each category with frozen inputs. Compare canonical bytes and all outside-mask pixels. Inject a one-pixel spill, including shadow edges, and verify publication fails.
6. Simulate crashes and deletion during rendering. Verify cleanup, revoked access, backup deletion handling, unaffected neighboring projects, redacted audits and zero unapproved outbound transfers.
