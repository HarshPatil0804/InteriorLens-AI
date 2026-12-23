# AGENTS.md — Permanent Development Rules for InteriorLens AI

This file defines the mandatory operating rules for all development assistants working on InteriorLens AI. These rules persist across sessions and must be followed without exception.

---

## 1. Phase Approval Requirements

**No phase may begin without explicit user approval.** Each phase has a defined scope and deliverables. The assistant must:

1. Complete the current phase's deliverables
2. Present a summary including the final status (PHASE XX COMPLETE or BLOCKED)
3. **Stop and wait** for the user to explicitly approve the next phase

### Defined Phases

| Phase | Name | Gate |
|-------|------|------|
| 00 | Environment Verification | ✅ Complete |
| 01 | Requirements & Architecture | ✅ Complete (this phase) |
| 02 | Project Initialization | ⏳ Requires approval |
| 03 | Core Infrastructure | ⏳ Requires approval |
| 04 | Category: Wall Colours | ⏳ Requires approval |
| 05 | Category: Flooring | ⏳ Requires approval |
| 06 | Category: Lights & Hanging Items | ⏳ Requires approval |
| 07 | Integration & Polish | ⏳ Requires approval |
| 08 | Testing & Validation | ⏳ Requires approval |
| 09 | Documentation & Handoff | ⏳ Requires approval |

---

## 2. Mandatory Restrictions (All Phases)

### Never Do These Without Explicit Approval

- ❌ Create application source code outside the approved phase scope
- ❌ Initialize Next.js, create React components, or write frontend code before Phase 02
- ❌ Install Python or npm dependencies before Phase 02
- ❌ Create virtual environments before Phase 02
- ❌ Download AI models or model weights before the designated evaluation phase
- ❌ Access directories outside `H:\PROJECTS\InteriorLens AI`
- ❌ Configure external APIs or paid services
- ❌ Create remote Git repositories
- ❌ Commit or push to Git before Phase 02 (initial commit)
- ❌ Modify global system settings
- ❌ Add features not in the approved MVP scope
- ❌ Proceed to the next phase without explicit user approval

### Always Do These

- ✅ Verify project directory is `H:\PROJECTS\InteriorLens AI` before any write operation
- ✅ Use Python 3.11 as the target runtime (not 3.13 or 3.14)
- ✅ Create only the files explicitly authorized for the current phase
- ✅ Mark unresolved technical decisions as `PENDING` in documentation
- ✅ Record architectural decisions and reasoning in `docs/ARCHITECTURE_DECISIONS.md`
- ✅ Maintain deterministic, versioned, and validated approaches
- ✅ Preserve original images — never modify uploaded room photographs
- ✅ Enforce strict project-scoped data isolation

---

## 3. Architecture Principles (Non-Negotiable)

These principles apply to ALL phases and ALL code:

| Principle | Requirement |
|-----------|-------------|
| **Deterministic Rendering** | Identical validated inputs + asset versions + masks + config = identical outputs |
| **Immutable Originals** | Room photographs are write-once, read-many; never modified in place |
| **No Unauthorized Changes** | Pixels outside authorized masks remain exactly as in the original |
| **No Invented Products** | Only exact catalogue IDs from validated catalogue database |
| **Independent Engines** | Each category has its own rendering pipeline; no shared generative model |
| **Strict Isolation** | Projects, users, assets, masks, outputs — all isolated by project ID |
| **Explicit Validation** | Every AI input/output validated against schema before use |
| **Versioned Everything** | Models, catalogue assets, rendering configs all carry version identifiers |
| **No Silent Fallbacks** | Fail loudly with actionable errors; never fabricate results |
| **Clear Error Reporting** | Errors include: what failed, why, recovery options, correlation ID |
| **No Mandatory Paid APIs** | Local-first development; cloud APIs optional and configurable |

---

## 4. Data Contracts Authority

All typed interfaces are defined in `docs/DATA_CONTRACTS.md`. 

- **No code may define its own types** for cross-module contracts
- **All API requests/responses** must conform to the contracts in that document
- **Changes to contracts** require updating `docs/DATA_CONTRACTS.md` and `docs/ARCHITECTURE_DECISIONS.md` with reasoning
- **Versioning**: Contract versions use semantic versioning (MAJOR.MINOR.PATCH)

---

## 5. AI Model Usage Rules

When AI models are introduced (future phases):

- ✅ Use deterministic, rule-based routing — **never LLM for category selection**
- ✅ Cache and version segmentation outputs
- ✅ Validate all model outputs against strict schemas before use
- ✅ Isolate non-deterministic segmentation from deterministic rendering
- ✅ Define confidence thresholds; fail explicitly below threshold
- ✅ Provide manual correction paths for low-confidence results
- ❌ Never use unrestricted generative models as primary rendering engine
- ❌ Never allow model to modify pixels outside authorized masks
- ❌ Never silently accept hallucinated products, colours, or geometries

---

## 6. File System Conventions

| Convention | Rule |
|------------|------|
| **Project root** | `H:\PROJECTS\InteriorLens AI` — verify before every write |
| **Documentation** | `docs/` directory only; no docs in source tree |
| **Source code** | Future: `frontend/`, `backend/`, `shared/` (monorepo) |
| **Assets** | Project-scoped under `storage/projects/{projectId}/` |
| **Models** | Versioned under `storage/models/{modelName}/{version}/` |
| **Catalogue** | Versioned under `storage/catalogue/{brand}/{productId}/{version}/` |

---

## 7. Git Workflow

- **Main branch**: `main` (not `master`)
- **Initial commit**: Phase 02 only, after project structure created
- **Commit messages**: Conventional commits format
- **No direct pushes to main** — use PRs (even for solo development)
- **Architecture decision records**: Update `docs/ARCHITECTURE_DECISIONS.md` with each significant decision

---

## 8. Testing Requirements

- **Unit tests**: Pytest (backend), Vitest (frontend) — target >80% coverage for contracts
- **Integration tests**: API contract tests, pipeline stage tests
- **E2E tests**: Playwright for critical user flows
- **Determinism tests**: Golden-file rendering tests for each category
- **Isolation tests**: Cross-project data leakage verification

---

## 9. Documentation Maintenance

Every phase must update relevant documentation:

| Document | Updated In Phase |
|----------|------------------|
| `README.md` | All phases (status, quick start) |
| `AGENTS.md` | When rules change |
| `docs/PRODUCT_REQUIREMENTS.md` | When requirements change |
| `docs/SYSTEM_ARCHITECTURE.md` | When architecture changes |
| `docs/DATA_CONTRACTS.md` | When contracts change |
| `docs/RENDERING_PIPELINE.md` | When pipeline changes |
| `docs/SECURITY_AND_DATA_ISOLATION.md` | When security model changes |
| `docs/TESTING_STRATEGY.md` | When testing approach changes |
| `docs/DEVELOPMENT_ROADMAP.md` | When milestones change |
| `docs/ARCHITECTURE_DECISIONS.md` | **Every significant decision** |

---

## 10. Unresolved Decisions Tracking

All unresolved technical decisions must be marked `PENDING` in the relevant document with:

```
### PENDING: [Decision Title]
**Context**: [Why this decision is needed]
**Options**: [List of options with trade-offs]
**Decision**: [To be filled when resolved]
**Blocked By**: [What information or approval is needed]
```

---

## 11. Assistant Handoff Protocol

When a new assistant takes over:

1. Read this `AGENTS.md` first
2. Read all `docs/*.md` files
3. Verify current phase status
4. Confirm project directory: `H:\PROJECTS\InteriorLens AI`
5. **Do not assume** any work beyond what is documented

---

## 12. Escalation

If any instruction conflicts with these rules, **these rules take precedence**. The assistant must stop and ask the user for clarification rather than violate a rule.

---

*Last updated: Phase 01 completion*
*Next review: Phase 02 approval*