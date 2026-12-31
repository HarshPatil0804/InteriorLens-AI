# Product Requirements — InteriorLens AI

**Version**: 1.0.0  
**Phase**: 01 — Requirements & Architecture  
**Status** — Phase 01E.1 design specification only

---

## 1. Product Overview

InteriorLens AI is a catalogue-grounded interior visualization application for professional interior decorators. It enables designers to show clients exactly how specific manufacturer products — paint colours, tiles, light fixtures — will look in photographs of their actual rooms.

### Core Value Proposition

| Problem | Solution |
|---------|----------|
| Generative AI hallucinates products, colours, geometries | Only exact catalogue IDs and assets from validated database |
| AI modifies entire room unpredictably | Strict region masking — only authorized surfaces change |
| No audit trail or reproducibility | Deterministic rendering with versioned inputs/outputs |
| Client data mixed across projects | Strict project-scoped isolation |

---

## 2. User Personas

| Persona | Role | Primary Needs |
|---------|------|---------------|
| **Interior Decorator** | Primary user | Visualize catalogue products in client rooms; export presentation-ready images; manage multiple client projects |
| **Client (Viewer)** | Future role | MVP clients see decorator-presented exports only. External access requires separate security design. |
| **Catalogue Manager** | Admin | Maintain product catalogue; upload assets; manage brand/manufacturer data |

---

## 3. User Stories

### Epic: Wall Colours (Category 1)

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-WC-001 | As a decorator, I want to upload a room photo and have walls automatically detected | Walls detected with >90% IoU vs manual annotation; detection completes in <5s |
| US-WC-002 | As a decorator, I want to select a specific wall and assign a manufacturer paint colour | Selected wall receives exact catalogue colour; other walls unchanged; original preserved |
| US-WC-003 | As a decorator, I want to preview multiple paint colours on the same wall | Rapid switching between colours (<1s); each render uses same mask, deterministic output |
| US-WC-004 | As a decorator, I want to adjust colour opacity/finish (matte, satin, gloss) | Finish parameter affects rendering per manufacturer spec; preview updates in real-time |
| US-WC-005 | As a decorator, I want to export the result as a high-resolution image | Export ≥300 DPI; PNG format; metadata includes catalogue IDs, versions, timestamps |

### Epic: Flooring / Tiles / Textures (Category 2)

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-FT-001 | As a decorator, I want floor surfaces automatically detected in room photos | Floor detection >85% IoU; handles perspective, occlusions, multiple floor regions |
| US-FT-002 | As a decorator, I want to apply a catalogue tile/texture with correct perspective | Texture warped to floor plane using homography; grout lines align to perspective |
| US-FT-003 | As a decorator, I want to specify tile layout pattern (straight, diagonal, herringbone) | Layout pattern renders correctly; pattern origin adjustable; scale matches catalogue spec |
| US-FT-004 | As a decorator, I want to adjust grout colour and width | Grout parameters render per manufacturer spec; real-time preview |
| US-FT-005 | As a decorator, I want to handle transitions between multiple floor materials | Transition strips render at region boundaries; materials don't bleed across masks |

### Epic: Lights and Hanging Items (Category 3)

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-LH-001 | As a decorator, I want to place a catalogue light fixture at a specific ceiling/wall position | Asset placed at user-clicked position; scale matches catalogue dimensions; shadows cast correctly |
| US-LH-002 | As a decorator, I want to adjust fixture hanging height (pendants, chandeliers) | Height slider adjusts Z-position; chain/cord length renders realistically |
| US-LH-003 | As a decorator, I want to preview light emission effect on surrounding surfaces | Emissive map applied; bloom/glow respects room geometry; intensity adjustable |
| US-LH-004 | As a decorator, I want to place wall-mounted items (mirrors, art, sconces) | Asset aligned to wall plane; mounting hardware hidden; reflection maps for mirrors |
| US-LH-005 | As a decorator, I want to toggle lights on/off to show both states | Two renders from same scene: lights on (emissive) vs off (material only) |

### Epic: Project Management & Workflow

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-PM-001 | As a decorator, I want to create and manage multiple client projects | Projects isolated; list view with thumbnails; search/filter by client name, date |
| US-PM-002 | As a decorator, I want to save multiple design variants per room | Variants versioned; diff view between variants; revert to any version |
| US-PM-003 | As a decorator, I want to export a presentation package (PDF or images) | Package includes before/after, product specs, catalogue IDs, cost estimates |
| US-PM-004 | As a catalogue manager, I want to bulk-upload manufacturer products with assets | CSV/JSON import; asset validation (dimensions, format, colour profile); version tracking |

---

## 4. Functional Requirements

### 4.1 Category: Wall Colours

| Req ID | Requirement | Priority |
|--------|-------------|----------|
| FR-WC-001 | Automatically detect individual walls, number them and persist separate polygon masks for independent catalogue colour assignments | P0 |
| FR-WC-002 | Accept user selection of wall region (click or polygon refinement) | P0 |
| FR-WC-003 | Look up paint colour by manufacturer + product code (e.g., "Benjamin Moore HC-172") | P0 |
| FR-WC-004 | Render colour onto wall mask preserving original lighting, shadows, texture | P0 |
| FR-WC-005 | Support finish parameters: matte, eggshell, satin, semi-gloss, gloss | P1 |
| FR-WC-006 | Support opacity adjustment for semi-transparent glazes | P1 |
| FR-WC-007 | Output deterministic render: same inputs = pixel-identical output | P0 |
| FR-WC-008 | Validate catalogue colour exists in database before render | P0 |

### 4.2 Category: Flooring / Tiles / Textures

| Req ID | Requirement | Priority |
|--------|-------------|----------|
| FR-FT-001 | Detect floor surfaces; output polygon mask(s) with plane estimation | P0 |
| FR-FT-002 | Compute homography from image plane to floor plane | P0 |
| FR-FT-003 | Warp catalogue texture asset to floor perspective | P0 |
| FR-FT-004 | Tile texture seamlessly at specified scale (mm per pixel from catalogue) | P0 |
| FR-FT-005 | Support layout patterns: straight, diagonal (45°), herringbone, basket weave | P1 |
| FR-FT-006 | Render grout lines at specified width and colour | P1 |
| FR-FT-007 | Handle multiple floor regions with different materials | P1 |
| FR-FT-008 | Preserve baseboards, thresholds, transition strips at region boundaries | P2 |

### 4.3 Category: Lights and Hanging Items

| Req ID | Requirement | Priority |
|--------|-------------|----------|
| FR-LH-001 | Accept user placement click; project to room 3D plane (ceiling/wall) | P0 |
| FR-LH-002 | Load catalogue 3D asset (GLB/gltf) or 2D sprite with depth map | P0 |
| FR-LH-003 | Scale asset to real-world dimensions from catalogue spec | P0 |
| FR-LH-004 | Cast controlled fixture shadows on explicitly approved surfaces where applicable | P0 |
| FR-LH-005 | Toggle on/off for emitters with bounded emission or glow restricted to approved masks | P0 |
| FR-LH-006 | Support adjustable hanging height for suspended fixtures | P1 |
| FR-LH-007 | Support wall-mounted items with proper alignment and mounting | P1 |
| FR-LH-008 | Mirror/reflective surface rendering for mirrors, glass | P2 |

### 4.4 Cross-Category Platform Features

| Req ID | Requirement | Priority |
|--------|-------------|----------|
| FR-PL-001 | Project creation, listing, deletion, renaming | P0 |
| FR-PL-002 | Room photo upload (JPEG, PNG and WebP; max 50,000,000 bytes; HEIC and animated images explicitly unsupported until a separate approved decoder decision); EXIF orientation handling | P0 |
| FR-PL-003 | Immutable original storage; all edits reference original + mask + parameters | P0 |
| FR-PL-004 | Variant management: create, name, duplicate, delete, compare | P1 |
| FR-PL-005 | Export: single image (PNG, JPEG), presentation package (PDF) | P0 |
| FR-PL-006 | Catalogue browsing: search by brand, category, colour, price range | P0 |
| FR-PL-007 | Catalogue asset validation on upload (dimensions, format, colour space) | P1 |
| FR-PL-008 | User authentication (email/password; future: SSO) | P2 |
| FR-PL-009 | Role-based access: decorator (full), client (view-only), admin (catalogue) | P2 |

---

## 5. Non-Functional Requirements

The [quality gates](QUALITY_GATES.md) govern acceptance. Numeric detection, latency and concurrency goals here and in stories are provisional benchmarks. Local development uses one synthetic owner. Enforce private ownership from the outset and require authentication before real customer use. P2 identity features do not defer isolation.

Support photo-first and product-first flows, manual mask and perspective correction, immutable original bytes and deterministic replay of accepted geometry. Preserve independent category engines for later ordered composition. Local development requires no paid AI API.

### 5.1 Performance

| Metric | Target | Measurement |
|--------|--------|-------------|
| Wall detection latency | <3s (CPU), <1s (GPU) | 95th percentile on 12MP image |
| Floor detection latency | <5s (CPU), <2s (GPU) | 95th percentile |
| Single render (wall colour) | <500ms | End-to-end API call |
| Single render (floor texture) | <1s | Including homography + tiling |
| Single render (light fixture) | <2s | Including shadow map generation |
| Concurrent users (dev) | 10 | SQLite client load trial with one GPU job. Degradation tolerance pending evidence |
| Concurrent users (prod) | 100+ | Future PostgreSQL; horizontal scaling |

### 5.2 Reliability

| Requirement | Target |
|-------------|--------|
| Uptime (production) | 99.5% |
| Render determinism | 100% — identical manifests produce identical canonical PNG bytes under pinned runtime and encoder |
| Data durability | Zero data loss; daily backups; point-in-time recovery |
| Error rate | <0.1% for valid requests |

### 5.3 Security & Isolation

| Requirement | Target |
|-------------|--------|
| Project data isolation | Cryptographic separation; no cross-project queries possible |
| Asset access control | Signed URLs with 1-hour expiry; project-scoped |
| Audit logging | All renders, exports, catalogue access logged with user ID, timestamp, correlation ID |
| PII handling | No PII in logs; client names encrypted at rest |

### 5.4 Usability

| Requirement | Target |
|-------------|--------|
| Mobile responsive | Works on 375px width (iPhone SE) |
| Tablet optimized | Touch-friendly controls on 768px+ |
| Desktop full-featured | Keyboard shortcuts; multi-monitor support |
| Accessibility | WCAG 2.1 AA; keyboard navigation; screen reader labels |

### 5.5 Maintainability

| Requirement | Target |
|-------------|--------|
| Test coverage (contracts) | >80% |
| API contract versioning | Semantic versioning; backward compatible within MAJOR |
| Documentation freshness | Updated within same PR as code changes |
| Dependency freshness | Monthly audit; no critical CVEs >7 days |

---

## 6. Acceptance Criteria Summary

### Wall Colours — Minimum Viable
- [ ] Upload room photo → automatic wall detection with polygon masks
- [ ] Click wall → select from catalogue (brand + product code)
- [ ] Render → independent catalogue colours applied to masked region only
- [ ] Export → high-res PNG with metadata (catalogue ID, version, timestamp)

### Flooring / Tiles / Textures — Minimum Viable
- [ ] Upload room photo → automatic floor detection with plane estimation
- [ ] Select floor region → choose catalogue tile/texture
- [ ] Render → perspective-correct texture at real-world scale
- [ ] Export → high-res PNG with metadata

### Lights and Hanging Items — Minimum Viable
- [ ] Upload room photo → user clicks ceiling/wall position
- [ ] Select catalogue fixture → asset placed at correct scale
- [ ] Render → bounded shadows where applicable and on/off for emitters
- [ ] Export → high-res PNG with metadata

---

## 7. PENDING Decisions

### PENDING: Segmentation Model Selection
**Context**: Need to choose wall/floor detection model balancing accuracy, speed, and licensing.
**Options**: 
- SAM (Segment Anything Model) — high accuracy, Apache 2.0, ~2GB, slower
- YOLOv8-seg — faster, smaller, good accuracy, AGPL-3.0 (commercial concerns)
- Custom U-Net — full control, requires training data, fastest inference
- MediaPipe Selfie Segmentation — lightweight, mobile-optimized, limited to persons
**Decision**: 
**Blocked By**: Benchmark evaluation on interior photos; licensing review for commercial use

### PENDING: 3D Asset Format for Lights/Hanging Items
**Context**: Catalogue assets may come as GLB, OBJ, USDZ, or 2D sprites with depth maps.
**Options**:
- GLB/gltf (Khronos standard) — broad tool support, includes PBR materials
- USDZ — Apple ecosystem, ARKit native, limited web support
- 2D sprite + depth map — lightweight, web-friendly, limited viewing angles
- Custom format with LODs — optimal for web, requires pipeline investment
**Decision**: 
**Blocked By**: Catalogue partner format survey; web rendering performance tests

### Catalogue identity

Use (brand_id, product_id, asset_version) per Data contracts §5. Preserve exact manufacturer IDs within brands and verify bundle digests.

### PENDING: Rendering Engine — WebGL vs WebGPU vs Canvas2D
**Context**: Deterministic rendering requirement may favor Canvas2D; performance favors GPU.
**Options**:
- Canvas2D + OffscreenCanvas — deterministic, broad support, CPU-bound
- WebGL2 — good support, GPU-accelerated, floating-point non-determinism risks
- WebGPU — compute shaders, verify browser support
- Hybrid: Canvas2D for colours, WebGL for textures/3D — best of both, complex
**Decision**: 
**Blocked By**: Determinism validation across browsers/GPUs; performance benchmarks

### PENDING: Production persistence and migration from SQLite
**Context**: Phase 02 uses SQLite; production needs PostgreSQL-compatible.
**Options**:
- SQLite (dev) + PostgreSQL (prod) — parity risk, migration effort
- PostgreSQL compatibility testing via Docker — parity, heavier dev setup
- SQLite with pg-compatible dialect (e.g., pg(sqlite)) — compromise
**Decision**: 
**Blocked By**: Team Docker familiarity; CI/CD pipeline constraints

### Authentication Provider (resolved for Phase 03B.1)
**Context**: Email/password (P2) vs SSO (future); impacts user model, session management.
**Options**:
- NextAuth.js (Auth.js) — flexible, many providers, self-hosted
- Clerk — managed, generous free tier, vendor lock-in
- Supabase Auth — managed identity service with asymmetric JWKS tokens
- Custom JWT — full control, reinventing wheels
**Decision**: The owner approved Supabase Auth and Phase 03B.1 implements email/password registration, confirmation, sign-in, recovery and sign-out with independent FastAPI token verification (ADR-019). Application data stays in local SQLite; no Supabase PostgreSQL migration or paid services. Google OAuth remains unconfigured.
**Blocked By**: None for the provider choice. Live email delivery needs custom SMTP or a send-email hook because the free built-in email provider is restricted. Production deployment remains blocked by the security and hosting checkpoints.
**Alternative (PROPOSED, 25 December 2026)**: Firebase Authentication with Supabase PostgreSQL and Storage was assessed as a potential alternative (ADR-020, PROPOSED). It is not accepted and does not replace Supabase Auth. PB-02 was closed by owner approval on 26 December 2026; no authentication migration is initiated. PB-19 to PB-25 are conditional Firebase migration risks that activate only if Firebase is selected and do not block the accepted Supabase architecture. See [Production feasibility](PRODUCTION_FEASIBILITY.md) §12 for the comparison, secure provisioning and linking requirements, durable deletion workflow, migration effort and proof-of-concept criteria.

---

## 8. Out of Scope (MVP)

- AR/VR viewing modes
- Real-time collaborative editing
- AI-generated product suggestions ("you might also like")
- Automatic room layout detection (doors, windows, furniture)
- Video walkthrough generation
- Multi-room floor plan stitching
- Client portal, viewer tokens and public sharing. Advanced photometric simulation, ray tracing, full-room relighting and mixed-category composition are outside the mandatory MVP.
- Payment/billing integration
- Multi-language support
- Offline mode / PWA (future phase)

---

## 9. Success Metrics (Phase 01 → 02)

| Metric | Target |
|--------|--------|
| Documentation completeness | 11 governing and architecture documents |
| PENDING decisions documented | Evidence and decision checkpoints in the ADR register |
| Architecture review passed | Zero critical findings |
| User story coverage | All listed stories have acceptance criteria |
| Contract definitions | All contract families defined in DATA_CONTRACTS.md |

---

*Further phases require explicit owner approval.*