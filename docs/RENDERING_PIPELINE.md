# Rendering Pipeline — InteriorLens AI

**Version**: 1.0.0  
**Phase**: 01E.1 — Requirements & Architecture  
**Status** — Phase 01E.1 design specification only

---

## 1. Shared Pipeline Rules (All Categories)

| Rule | Requirement |
|------|-------------|
| **Deterministic Rendering** | Identical frozen inputs produce identical pixels and canonical PNG bytes with pinned execution and encoding |
| **Immutable Originals** | Room photographs are write-once, read-many; never modified in place |
| **Mask-Based Operations** | Pixels outside authorized masks remain exactly as in original |
| **No Invented Products** | Only exact catalogue IDs from validated catalogue database (DATA_CONTRACTS.md §5) |
| **Independent Engines** | Each category has its own rendering pipeline; no shared generative model |
| **Strict Isolation** | Projects, users, assets, masks, outputs — all isolated by projectId |
| **Explicit Validation** | Every AI input/output validated against Data contracts §§4,7 before use |
| **Versioned Everything** | Models, catalogue assets, rendering configs all carry version identifiers |
| **No Silent Fallbacks** | Fail loudly with actionable errors; never fabricate results |
| **Clear Error Reporting** | Errors include: what failed, why, recovery options, correlationId |

### 1.1 Composition and canonical verification

After authorization, verify the original file SHA-256, AssetPin tuples and hashes, mask revisions, geometry and configuration against the frozen RenderManifest. Resolve the project-private manifestHash per [Data contracts](DATA_CONTRACTS.md) §6.2. Recheck authorization and rights before every hit. No implicit segmentation, mutable latest references or model calls. Correction appends a revision. Replay starts from the original-derived lossless buffer with EXIF applied once and pinned colour conversion.

Process RenderSpec.operations in order using a separate engine per discriminator. Inputs are the manifest, operation and preceding buffer. Reject duplicate assignments, invalid dependencies and mixed categories for MVP. A later combined major orders walls, floors and objects back-to-front within the object layer. Later valid writes win only inside their own permissions. History selects frozen states, never edited exports.

Before each operation build the allowed set from visible surface or footprint plus independently approved guard, shadow and glow bitmaps. Intersect with the operation's permitted mask and remove protected pixels. Guard width defaults to zero. Nonzero widths require a versioned bitmap clipped to the approved surface. Clip each effect independently. Compare every channel outside that set to the preceding buffer and outside the cumulative union to the oriented source. Reject any change or dimension mismatch before publication.

Recheck the original byte hash. Verify lossless PNG decode against the computed full raster. For repeated runs compare all pixels and separately compare canonical PNG bytes under the same pinned runtime, encoder, settings, profile and metadata policy. Exclude volatile metadata. Timestamped exports and JPEG/PDF copies remain separate. No equivalence claim across unrelated hardware or encoders.


## 2. Wall Colours Pipeline

**Input**: `RenderOperation` with `category: "wall-colour"`, `parameters: WallColourParameters` (DATA_CONTRACTS.md §6.1)

**Stages**:
1. **Validate** — Verify `asset` (AssetPin) exists, category `wall-colour`; load `ColourData` (LAB, sRGB, finish)
2. **Load** — Resolve each numbered wallMask and asset independently. Preserve furniture holes and accepted boundaries.
3. **Colour Transform** — Convert catalogue LAB → working colour space; apply finish/opacity adjustments
4. **Blend** — Apply colour to masked region using `blendMode` (multiply/overlay/color/normal); preserve lighting/texture
5. **Output** — Deterministic layer and RenderMetadata with manifest, specHash, manifestHash and softwareVersions

**References**: US-WC-001–005, FR-WC-001–008, SYSTEM_ARCHITECTURE.md §4.1

---

## 3. Flooring Pipeline

**Input**: `RenderOperation` with `category: "floor-texture"`, `parameters: FloorTextureParameters`

**Stages**:
1. **Validate** — Verify `asset` (AssetPin) exists, category `floor-tile` or `floor-texture`; load `TextureData`, `GroutSpec`
2. **Load** — Original image, floor mask polygon, homography matrix, mmPerPixel scale
3. **Perspective Warp** — Map oriented image centres to rectified plane pixels and sample the texture using calibrated mmPerPixel.
4. **Tiling** — Tile at real-world scale (catalogue mm/px × `scaleFactor`); apply `layoutPattern` (straight/diagonal/herringbone/basket-weave)
5. **Grout** — Render grout lines at `grout.widthMm`, `grout.colourLab`
6. **Output** — Deterministic render + metadata

**References**: US-FT-001–005, FR-FT-001–007, SYSTEM_ARCHITECTURE.md §4.2

---

## 4. Lights & Hanging Items Pipeline

**Input**: `RenderOperation` with `category: "light-fixture"`, `parameters: LightFixtureParameters`

**Stages**:
1. **Validate** — Verify AssetPin for light-fixture or wall-mounted and resolve the catalogue 3D data or sprite with depth plus the exact mounting anchor.
2. **Load** — Map the manual normalized Point through the accepted plane per Data contracts §4.2. Load frozen depth and footprint.
3. **Placement** — Scale asset to catalogue dimensions; position at `mountingPointId`; apply `heightOffsetMm`, `rotationDeg`
4. **Shadows and cutout** — Composite controlled shadows behind the asset inside shadowRegion when enabled. Alpha-composite the scaled and rotated cutout within its footprint.
5. **Emission** — Apply bounded glow only inside glowRegion when on. Pin kernel, intensityScale and offsets. Off disables emission. Reject missing permissions. Basic effects are P0 where applicable. No photometric accuracy claim.
6. **Output** — Deterministic render (on/off variants) + metadata

**References**: US-LH-001–005, FR-LH-001–007, SYSTEM_ARCHITECTURE.md §4.3

---

## 5. PENDING Decisions

### PENDING: Rendering Engine — Canvas2D vs WebGL vs WebGPU
**Context**: Determinism vs performance trade-off per category
**Options**: Canvas2D (verify determinism), WebGL2 (GPU, FP non-determinism), WebGPU (modern, limited), Hybrid
**Blocked By**: Determinism validation across browsers/GPUs; perf benchmarks (SYSTEM_ARCHITECTURE.md §9)

### PENDING: Catalogue Asset Validation Pipeline
**Context**: Pre-render validation of asset dimensions, format, colour profile (FR-PL-007)
**Blocked By**: Asset ingestion workflow design

---

*Further phases require explicit owner approval.*