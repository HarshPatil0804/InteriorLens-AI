"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  parseCreateProjectResponse,
  parseProjectDetailResponse,
  parseProjectErrorEnvelope,
  parseProjectListResponse,
  type ProjectDetailResponse,
  type ProjectListResponse,
  type ProjectStatus,
} from "@/lib/projects/contract";
import {
  MAX_UPLOAD_FILE_BYTES,
  UPLOAD_MEDIA_TYPES,
  parseRoomErrorEnvelope,
  parseUploadRoomResponse,
} from "@/lib/rooms/contract";

const PAGE_SIZE = 12;
const SESSION_EXPIRED_HREF = "/sign-in?next=%2Fworkspace&reason=session-expired";

function hasControl(value: string, allowWhitespace = false): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code === 127 || (code < 32 && !(allowWhitespace && (char === "\n" || char === "\r" || char === "\t")))) {
      return true;
    }
  }
  return false;
}

type ListState =
  | { status: "loading" }
  | { status: "ready"; data: ProjectListResponse }
  | { status: "error"; message: string; sessionExpired: boolean };

type DetailState =
  | { status: "loading" }
  | { status: "ready"; data: ProjectDetailResponse }
  | { status: "error"; message: string; sessionExpired: boolean };

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; sessionExpired: boolean };

function safeMessage(
  status: number,
  envelope: unknown,
  scope: "project" | "room" = "project",
): { message: string; sessionExpired: boolean } {
  if (status === 401) {
    return { message: "Your session has expired. Sign in again to continue.", sessionExpired: true };
  }
  if (scope === "room") {
    const parsed = parseRoomErrorEnvelope(envelope);
    if (status >= 500) {
      return {
        message: parsed?.error.message ?? "The project service is temporarily unavailable. Try again shortly.",
        sessionExpired: false,
      };
    }
    return {
      message: parsed?.error.message ?? "The upload could not be completed. Try again.",
      sessionExpired: false,
    };
  }
  const parsed = parseProjectErrorEnvelope(envelope, { allowServiceUnavailable: true });
  if (status >= 500) {
    return { message: "The project service is temporarily unavailable. Try again shortly.", sessionExpired: false };
  }
  return {
    message: parsed?.error.message ?? "The request could not be completed. Try again.",
    sessionExpired: false,
  };
}

async function apiRequest<T>(
  url: string,
  init: RequestInit,
  parse: (value: unknown) => T | null,
  signal?: AbortSignal,
  errorScope: "project" | "room" = "project",
): Promise<ApiResult<T>> {
  try {
    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    const response = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body && !isFormData ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      signal,
    });
    const text = await response.text();
    if (text.length > 1_048_576) {
      return { ok: false, message: "The project service returned an unexpected response.", sessionExpired: false };
    }
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }
    if (response.status === 204) {
      const parsed = parse(body);
      return parsed
        ? { ok: true, data: parsed }
        : { ok: false, message: "The request could not be completed. Try again.", sessionExpired: false };
    }
    if (!response.ok) {
      const safe = safeMessage(response.status, body, errorScope);
      return { ok: false, ...safe };
    }
    const parsed = parse(body);
    if (parsed === null) {
      return { ok: false, message: "The project service returned an unexpected response.", sessionExpired: false };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      message: "Could not reach the project service. Check your connection and try again.",
      sessionExpired: false,
    };
  }
}

function validateName(value: string): string | null {
  if (value.trim().length === 0) return "Enter a project name.";
  if (value.length > 120) return "Project name must be 120 characters or fewer.";
  if (hasControl(value)) return "Project name cannot contain control characters.";
  return null;
}

function validateDescription(value: string): string | null {
  if (value.length > 2000) return "Description must be 2000 characters or fewer.";
  if (hasControl(value, true)) return "Description contains unsupported characters.";
  return null;
}

function validateRoomName(value: string): string | null {
  if (value.trim().length === 0) return "Enter a room name.";
  if (value.length > 120) return "Room name must be 120 characters or fewer.";
  if (hasControl(value)) return "Room name cannot contain control characters.";
  return null;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function roomLabel(count: number): string {
  return count === 1 ? "1 room" : `${count} rooms`;
}

function StatusPill({ status }: { status: ProjectStatus | "ready" | "processing" | "failed" | "draft" | "rendering" }) {
  return <span className="status-pill" data-status={status}>{status}</span>;
}

function RoomPreview({
  projectId,
  roomId,
  roomName,
  variant,
}: {
  projectId: string;
  roomId: string;
  roomName: string;
  variant: "card" | "detail";
}) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    setState("loading");
  }, [projectId, roomId]);

  if (state === "error") {
    return (
      <div className={`room-preview-fallback room-preview-fallback-${variant}`} role="status">
        <span>Photograph unavailable</span>
        <span className="field-hint">The room photograph could not be loaded.</span>
      </div>
    );
  }

  return (
    <div className={`room-preview room-preview-${variant}`} data-state={state}>
      {/* Protected previews use cookie auth and must bypass the Next.js image optimizer cache. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/projects/${projectId}/rooms/${roomId}/preview`}
        alt={`${roomName} room photograph`}
        loading={variant === "detail" ? "eager" : "lazy"}
        decoding="async"
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
      />
      {state === "loading" ? (
        <span className="room-preview-loading" role="status">
          <span className="loading-line" aria-hidden="true" />
          Loading photograph…
        </span>
      ) : null}
    </div>
  );
}

export function ProjectDashboard({ user }: { user: { id: string; email: string | null } }) {
  const [listState, setListState] = useState<ListState>({ status: "loading" });
  const [detailState, setDetailState] = useState<DetailState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "archived">("");
  const [sortValue, setSortValue] = useState("updatedAt-desc");
  const [page, setPage] = useState(1);

  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "archived">("active");
  const [editError, setEditError] = useState("");
  const [editNotice, setEditNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [notice, setNotice] = useState("");

  const [uploadName, setUploadName] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [uploadErrorExpired, setUploadErrorExpired] = useState(false);
  const [uploadNotice, setUploadNotice] = useState("");
  const [uploading, setUploading] = useState(false);

  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const createNameRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusDetail = useRef(false);
  const previousUserId = useRef(user.id);

  const [sortBy, sortOrder] = useMemo(() => sortValue.split("-") as ["updatedAt" | "createdAt" | "name", "asc" | "desc"], [sortValue]);

  const loadProjects = useCallback(
    async (signal?: AbortSignal) => {
      setListState({ status: "loading" });
      const query = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
        sortBy,
        sortOrder,
      });
      if (appliedSearch) query.set("search", appliedSearch);
      if (statusFilter) query.set("status", statusFilter);
      const result = await apiRequest(`/api/projects?${query.toString()}`, { method: "GET" }, parseProjectListResponse, signal);
      if (signal?.aborted) return;
      if (result.ok) setListState({ status: "ready", data: result.data });
      else setListState({ status: "error", message: result.message, sessionExpired: result.sessionExpired });
    },
    [appliedSearch, page, sortBy, sortOrder, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadProjects(controller.signal);
    return () => controller.abort();
  }, [loadProjects, refreshKey]);

  // Clear all account-scoped UI state and preview images when the verified
  // account changes in the same browser, even before the new list loads.
  useEffect(() => {
    if (previousUserId.current === user.id) return;
    previousUserId.current = user.id;
    setSelectedId(null);
    setDetailState(null);
    setSelectedRoomId(null);
    setListState({ status: "loading" });
    setNotice("");
    setShowCreate(false);
    setCreateError("");
    setUploadName("");
    setUploadFile(null);
    setUploadError("");
    setUploadErrorExpired(false);
    setUploadNotice("");
    setPage(1);
    setAppliedSearch("");
    setSearchInput("");
    setStatusFilter("");
    setSortValue("updatedAt-desc");
    setRefreshKey((key) => key + 1);
  }, [user.id]);

  useEffect(() => {
    if (!selectedId) {
      setDetailState(null);
      return;
    }
    const controller = new AbortController();
    setDetailState({ status: "loading" });
    setConfirmDelete(false);
    setDeleteError("");
    setEditError("");
    setEditNotice("");
    void apiRequest(`/api/projects/${selectedId}`, { method: "GET" }, parseProjectDetailResponse, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) {
        setDetailState({ status: "ready", data: result.data });
        setSelectedRoomId((current) =>
          current && result.data.rooms.some((room) => room.id === current)
            ? current
            : result.data.rooms[0]?.id ?? null,
        );
        setEditName(result.data.project.name);
        setEditDescription(result.data.project.description ?? "");
        setEditStatus(result.data.project.status === "archived" ? "archived" : "active");
        if (shouldFocusDetail.current) {
          shouldFocusDetail.current = false;
          detailHeadingRef.current?.focus();
        }
      } else {
        setDetailState({ status: "error", message: result.message, sessionExpired: result.sessionExpired });
      }
    });
    return () => controller.abort();
  }, [selectedId, detailRefreshKey]);

  useEffect(() => {
    if (showCreate) createNameRef.current?.focus();
  }, [showCreate]);

  useEffect(() => {
    setSelectedRoomId(null);
    setUploadName("");
    setUploadFile(null);
    setUploadError("");
    setUploadErrorExpired(false);
    setUploadNotice("");
  }, [selectedId]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setPage(1);
    setAppliedSearch(searchInput.trim());
    setRefreshKey((key) => key + 1);
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError("");
    const nameProblem = validateName(createName);
    if (nameProblem) {
      setCreateError(nameProblem);
      return;
    }
    const descriptionProblem = validateDescription(createDescription);
    if (descriptionProblem) {
      setCreateError(descriptionProblem);
      return;
    }
    setCreating(true);
    setNotice("");
    const payload: Record<string, unknown> = { name: createName };
    if (createDescription.trim().length > 0) payload.description = createDescription;
    const result = await apiRequest("/api/projects", { method: "POST", body: JSON.stringify(payload) }, parseCreateProjectResponse);
    setCreating(false);
    if (!result.ok) {
      setCreateError(result.sessionExpired ? "Your session has expired. Sign in again to create a project." : result.message);
      return;
    }
    setShowCreate(false);
    setCreateName("");
    setCreateDescription("");
    setNotice("Project created.");
    setPage(1);
    shouldFocusDetail.current = true;
    setSelectedId(result.data.project.id);
    setRefreshKey((key) => key + 1);
  }

  function openProject(projectId: string) {
    setNotice("");
    setDeleteError("");
    shouldFocusDetail.current = true;
    if (projectId === selectedId) {
      setDetailRefreshKey((key) => key + 1);
    } else {
      setSelectedId(projectId);
    }
  }

  function closeDetail() {
    setSelectedId(null);
    setSelectedRoomId(null);
    setConfirmDelete(false);
    setDeleteError("");
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || detailState?.status !== "ready") return;
    setEditError("");
    setEditNotice("");
    const nameProblem = validateName(editName);
    if (nameProblem) {
      setEditError(nameProblem);
      return;
    }
    const descriptionProblem = validateDescription(editDescription);
    if (descriptionProblem) {
      setEditError(descriptionProblem);
      return;
    }
    const payload: Record<string, unknown> = {};
    if (editName !== detailState.data.project.name) payload.name = editName;
    if (editDescription !== (detailState.data.project.description ?? "")) {
      payload.description = editDescription.length === 0 ? null : editDescription;
    }
    if (editStatus !== detailState.data.project.status) payload.status = editStatus;
    if (Object.keys(payload).length === 0) {
      setEditNotice("No changes to save.");
      return;
    }
    setSaving(true);
    setNotice("");
    const result = await apiRequest(
      `/api/projects/${selectedId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      parseProjectDetailResponse,
    );
    setSaving(false);
    if (!result.ok) {
      setEditError(result.sessionExpired ? "Your session has expired. Sign in again to save changes." : result.message);
      return;
    }
    setDetailState({ status: "ready", data: result.data });
    setEditName(result.data.project.name);
    setEditDescription(result.data.project.description ?? "");
    setEditStatus(result.data.project.status === "archived" ? "archived" : "active");
    setNotice("Changes saved.");
    setRefreshKey((key) => key + 1);
  }

  async function submitUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || uploading) return;
    setUploadError("");
    setUploadErrorExpired(false);
    setUploadNotice("");
    const nameProblem = validateRoomName(uploadName);
    if (nameProblem) {
      setUploadError(nameProblem);
      return;
    }
    if (!uploadFile) {
      setUploadError("Choose a photograph to upload.");
      return;
    }
    if (!(UPLOAD_MEDIA_TYPES as readonly string[]).includes(uploadFile.type)) {
      setUploadError("Choose a JPEG, PNG or WebP image. HEIC and animated images are not supported.");
      return;
    }
    if (uploadFile.size === 0) {
      setUploadError("The selected file is empty.");
      return;
    }
    if (uploadFile.size > MAX_UPLOAD_FILE_BYTES) {
      setUploadError("Choose a photograph that is 50 MB or smaller.");
      return;
    }
    const projectId = selectedId;
    const formData = new FormData();
    formData.append("name", uploadName);
    formData.append("file", uploadFile, uploadFile.name);
    setUploading(true);
    setNotice("");
    const result = await apiRequest(
      `/api/projects/${projectId}/rooms`,
      { method: "POST", body: formData },
      parseUploadRoomResponse,
      undefined,
      "room",
    );
    setUploading(false);
    if (!result.ok) {
      setUploadError(
        result.sessionExpired
          ? "Your session has expired. Sign in again to upload a photograph."
          : result.message,
      );
      setUploadErrorExpired(result.sessionExpired);
      return;
    }
    const room = result.data.room;
    setDetailState((previous) => {
      if (!previous || previous.status !== "ready" || previous.data.project.id !== projectId) {
        return previous;
      }
      const exists = previous.data.rooms.some((item) => item.id === room.id);
      const rooms = exists
        ? previous.data.rooms.map((item) => (item.id === room.id ? { id: room.id, name: room.name, status: room.status } : item))
        : [...previous.data.rooms, { id: room.id, name: room.name, status: room.status }];
      const metadata = {
        ...previous.data.project.metadata,
        roomCount: previous.data.project.metadata.roomCount + (exists ? 0 : 1),
      };
      return {
        status: "ready",
        data: {
          ...previous.data,
          project: { ...previous.data.project, metadata },
          rooms,
        },
      };
    });
    setSelectedRoomId(room.id);
    setUploadName("");
    setUploadFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploadNotice("Room added from photograph.");
    setRefreshKey((key) => key + 1);
  }

  async function deleteProject() {
    if (!selectedId) return;
    setDeleting(true);
    setDeleteError("");
    setNotice("");
    const result = await apiRequest(`/api/projects/${selectedId}`, { method: "DELETE" }, () => true);
    setDeleting(false);
    if (!result.ok) {
      setDeleteError(result.sessionExpired ? "Your session has expired. Sign in again to delete this project." : result.message);
      return;
    }
    setSelectedId(null);
    setDetailState(null);
    setSelectedRoomId(null);
    setConfirmDelete(false);
    setNotice("Project deleted.");
    setRefreshKey((key) => key + 1);
  }

  const listData = listState.status === "ready" ? listState.data : null;
  const totalPages = listData ? Math.max(1, Math.ceil(listData.total / listData.pageSize)) : 1;
  const selectedRoom = detailState?.status === "ready"
    ? detailState.data.rooms.find((room) => room.id === selectedRoomId) ?? null
    : null;

  return (
    <div className="dashboard">
      <section className="studio-bar" aria-labelledby="workspace-title">
        <div className="studio-bar-copy">
          <p className="eyebrow">Project studio</p>
          <h1 id="workspace-title">Your workspace</h1>
          <p className="studio-bar-lede">
            Organize client projects and validated room photographs in one private workspace.
          </p>
        </div>
        <div className="studio-bar-actions">
          <button type="button" className="button button-primary" onClick={() => { setNotice(""); setShowCreate(true); setCreateError(""); }}>
            New project
          </button>
        </div>
      </section>

      {showCreate ? (
        <section className="panel create-panel" aria-labelledby="create-project-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">New project</p>
              <h2 id="create-project-title">Start with the room and the client brief.</h2>
            </div>
            <button type="button" className="text-button" onClick={() => { setShowCreate(false); setCreateError(""); }}>
              Cancel
            </button>
          </div>
          <form className="project-form" onSubmit={submitCreate} noValidate>
            {createError ? <p className="auth-message auth-message-error" role="alert">{createError}</p> : null}
            <div className="field">
              <label htmlFor="create-project-name">Project name</label>
              <input
                id="create-project-name"
                ref={createNameRef}
                className="input"
                type="text"
                value={createName}
                maxLength={120}
                required
                autoComplete="off"
                placeholder="Living room refresh"
                onChange={(event) => setCreateName(event.target.value)}
                aria-invalid={createError ? "true" : undefined}
              />
              <p className="field-hint">Up to 120 characters. Use a name that is easy to recognise later.</p>
            </div>
            <div className="field">
              <label htmlFor="create-project-description">Description <span className="optional">Optional</span></label>
              <textarea
                id="create-project-description"
                className="input textarea"
                rows={3}
                value={createDescription}
                maxLength={2000}
                placeholder="Warm neutrals, walnut floor, forest accents."
                onChange={(event) => setCreateDescription(event.target.value)}
              />
            </div>
            <div className="form-actions">
              <button type="submit" className="button button-primary" disabled={creating}>
                {creating ? "Creating project…" : "Create project"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {notice ? <p className="dashboard-notice" role="status">{notice}</p> : null}

      <section className="panel projects-panel" aria-labelledby="projects-title">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Projects</p>
            <h2 id="projects-title">Client rooms in progress</h2>
          </div>
          {listData ? (
            <p className="result-count" role="status">
              {listData.total} {listData.total === 1 ? "project" : "projects"}
            </p>
          ) : null}
        </div>

        <div className="project-toolbar">
          <form className="search-form" onSubmit={submitSearch} role="search">
            <div className="field">
              <label htmlFor="project-search">Search projects</label>
              <div className="search-row">
                <input
                  id="project-search"
                  className="input"
                  type="search"
                  value={searchInput}
                  maxLength={200}
                  placeholder="Search by project name"
                  onChange={(event) => setSearchInput(event.target.value)}
                />
                <button type="submit" className="button button-secondary">Search</button>
                {appliedSearch ? (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => { setSearchInput(""); setAppliedSearch(""); setPage(1); setRefreshKey((key) => key + 1); }}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>
          </form>
          <div className="filter-row">
            <div className="field">
              <label htmlFor="project-status-filter">Status</label>
              <select
                id="project-status-filter"
                className="input"
                value={statusFilter}
                onChange={(event) => { setPage(1); setStatusFilter(event.target.value as "" | "active" | "archived"); }}
              >
                <option value="">All projects</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="project-sort">Sort by</label>
              <select
                id="project-sort"
                className="input"
                value={sortValue}
                onChange={(event) => { setPage(1); setSortValue(event.target.value); }}
              >
                <option value="updatedAt-desc">Recently updated</option>
                <option value="createdAt-desc">Newest first</option>
                <option value="name-asc">Name A–Z</option>
                <option value="name-desc">Name Z–A</option>
              </select>
            </div>
          </div>
        </div>

        {listState.status === "loading" ? (
          <div className="loading-state" role="status" aria-live="polite">
            <span className="loading-line" aria-hidden="true" />
            <p>Loading projects…</p>
          </div>
        ) : null}

        {listState.status === "error" ? (
          <div className="empty-state" role="alert">
            <h3>Projects could not be loaded</h3>
            <p>{listState.message}</p>
            {listState.sessionExpired ? (
              <a className="button button-primary" href={SESSION_EXPIRED_HREF}>Sign in again</a>
            ) : (
              <button type="button" className="button button-primary" onClick={() => setRefreshKey((key) => key + 1)}>
                Try again
              </button>
            )}
          </div>
        ) : null}

        {listState.status === "ready" && listState.data.projects.length === 0 ? (
          <div className="empty-state">
            <p className="eyebrow">A quiet start</p>
            <h3>{appliedSearch || statusFilter ? "No projects match this view" : "No projects yet"}</h3>
            <p>
              {appliedSearch || statusFilter
                ? "Try a different search or clear the status filter."
                : "Create your first project to begin organising client rooms and briefs."}
            </p>
            {appliedSearch || statusFilter ? (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => { setSearchInput(""); setAppliedSearch(""); setStatusFilter(""); setPage(1); setRefreshKey((key) => key + 1); }}
              >
                Reset filters
              </button>
            ) : (
              <button type="button" className="button button-primary" onClick={() => { setShowCreate(true); setCreateError(""); }}>
                Create your first project
              </button>
            )}
          </div>
        ) : null}

        {listState.status === "ready" && listState.data.projects.length > 0 ? (
          <>
            <ul className="project-grid">
              {listState.data.projects.map((project) => (
                <li key={project.id}>
                  <article className="project-card" data-selected={selectedId === project.id ? "true" : undefined}>
                    <div className="card-palette" aria-hidden="true"><span /><span /><span /></div>
                    <div className="card-topline">
                      <StatusPill status={project.status} />
                      <span className="card-rooms">{roomLabel(project.metadata.roomCount)}</span>
                    </div>
                    <h3>{project.name}</h3>
                    <p className="card-description">{project.description?.trim() ? project.description : "No description yet."}</p>
                    <dl className="card-meta">
                      <div>
                        <dt>Updated</dt>
                        <dd><time dateTime={project.updatedAt}>{formatDate(project.updatedAt)}</time></dd>
                      </div>
                      <div>
                        <dt>Created</dt>
                        <dd><time dateTime={project.createdAt}>{formatDate(project.createdAt)}</time></dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      className="button button-secondary card-open"
                      onClick={() => openProject(project.id)}
                      aria-label={`Open project ${project.name}`}
                    >
                      Open project
                    </button>
                  </article>
                </li>
              ))}
            </ul>
            {listData && listData.total > listData.pageSize ? (
              <nav className="pagination" aria-label="Project pages">
                <button type="button" className="button button-secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                  Previous
                </button>
                <span>Page {page} of {totalPages}</span>
                <button type="button" className="button button-secondary" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                  Next
                </button>
              </nav>
            ) : null}
          </>
        ) : null}
      </section>

      {selectedId ? (
        <section className="panel project-detail" aria-labelledby="project-detail-title">
          {detailState?.status === "loading" ? (
            <div className="loading-state" role="status" aria-live="polite">
              <span className="loading-line" aria-hidden="true" />
              <p>Loading project…</p>
            </div>
          ) : null}

          {detailState?.status === "error" ? (
            <div className="empty-state" role="alert">
              <h3>Project could not be opened</h3>
              <p>{detailState.message}</p>
              <div className="form-actions">
                {detailState.sessionExpired ? (
                  <a className="button button-primary" href={SESSION_EXPIRED_HREF}>Sign in again</a>
                ) : (
                  <button type="button" className="button button-primary" onClick={() => setDetailRefreshKey((key) => key + 1)}>
                    Try again
                  </button>
                )}
                <button type="button" className="button button-secondary" onClick={closeDetail}>Back to projects</button>
              </div>
            </div>
          ) : null}

          {detailState?.status === "ready" ? (
            <>
              <div className="panel-heading detail-heading">
                <div>
                  <p className="eyebrow">Selected project</p>
                  <div className="detail-title-row">
                    <h2 id="project-detail-title" ref={detailHeadingRef} tabIndex={-1}>{detailState.data.project.name}</h2>
                    <StatusPill status={detailState.data.project.status} />
                  </div>
                  <p className="detail-meta">
                    Created <time dateTime={detailState.data.project.createdAt}>{formatDate(detailState.data.project.createdAt)}</time>
                    <span aria-hidden="true"> · </span>
                    Updated <time dateTime={detailState.data.project.updatedAt}>{formatDate(detailState.data.project.updatedAt)}</time>
                  </p>
                </div>
                <button type="button" className="text-button" onClick={closeDetail}>Close project</button>
              </div>

              <div className="detail-grid">
                <section className="detail-section" aria-labelledby="edit-project-title">
                  <h3 id="edit-project-title">Project details</h3>
                  <form className="project-form" onSubmit={submitEdit} noValidate>
                    {editError ? <p className="auth-message auth-message-error" role="alert">{editError}</p> : null}
                    {editNotice ? <p className="field-hint" role="status">{editNotice}</p> : null}
                    <div className="field">
                      <label htmlFor="edit-project-name">Project name</label>
                      <input
                        id="edit-project-name"
                        className="input"
                        type="text"
                        value={editName}
                        maxLength={120}
                        required
                        onChange={(event) => setEditName(event.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="edit-project-description">Description</label>
                      <textarea
                        id="edit-project-description"
                        className="input textarea"
                        rows={4}
                        value={editDescription}
                        maxLength={2000}
                        onChange={(event) => setEditDescription(event.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="edit-project-status">Project status</label>
                      <select
                        id="edit-project-status"
                        className="input"
                        value={editStatus}
                        onChange={(event) => setEditStatus(event.target.value as "active" | "archived")}
                      >
                        <option value="active">Active</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                    <div className="form-actions">
                      <button type="submit" className="button button-primary" disabled={saving}>
                        {saving ? "Saving changes…" : "Save changes"}
                      </button>
                    </div>
                  </form>
                </section>

                <div className="detail-side">
                  <section className="detail-section" aria-labelledby="rooms-title">
                    <h3 id="rooms-title">Rooms</h3>
                    {detailState.data.rooms.length > 0 ? (
                      <>
                        <ul className="room-list">
                          {detailState.data.rooms.map((room) => (
                            <li key={room.id}>
                              <article
                                className="room-card"
                                data-selected={selectedRoomId === room.id ? "true" : undefined}
                              >
                                <div className="room-card-media">
                                  {room.status === "ready" && selectedId ? (
                                    <RoomPreview
                                      key={`${selectedId}-${room.id}-card`}
                                      projectId={selectedId}
                                      roomId={room.id}
                                      roomName={room.name}
                                      variant="card"
                                    />
                                  ) : (
                                    <div className="room-preview-fallback room-preview-fallback-card" role="status">
                                      <span>{room.status === "processing" ? "Preview pending" : "No preview available"}</span>
                                    </div>
                                  )}
                                </div>
                                <div className="room-card-body">
                                  <h4>{room.name}</h4>
                                  <div className="room-card-footer">
                                    <StatusPill status={room.status} />
                                    <button
                                      type="button"
                                      className="text-button room-card-open"
                                      onClick={() => setSelectedRoomId(room.id)}
                                      aria-pressed={selectedRoomId === room.id}
                                      aria-label={`View room ${room.name}`}
                                    >
                                      View room
                                    </button>
                                  </div>
                                </div>
                              </article>
                            </li>
                          ))}
                        </ul>
                        <section className="room-detail" aria-labelledby="room-detail-title">
                          {selectedRoom && selectedId ? (
                            <>
                              <div className="room-detail-heading">
                                <div>
                                  <p className="eyebrow">Room detail</p>
                                  <h4 id="room-detail-title">{selectedRoom.name}</h4>
                                </div>
                                <StatusPill status={selectedRoom.status} />
                              </div>
                              {selectedRoom.status === "ready" ? (
                                <div className="room-detail-media">
                                  <RoomPreview
                                    key={`${selectedId}-${selectedRoom.id}-detail`}
                                    projectId={selectedId}
                                    roomId={selectedRoom.id}
                                    roomName={selectedRoom.name}
                                    variant="detail"
                                  />
                                </div>
                              ) : (
                                <div className="room-preview-fallback room-preview-fallback-detail" role="status">
                                  <span>{selectedRoom.status === "processing" ? "Preview pending" : "No preview available"}</span>
                                  <span className="field-hint">A larger preview appears when this room is ready.</span>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="rooms-empty">
                              <p>Choose a room card to see its larger preview.</p>
                            </div>
                          )}
                        </section>
                      </>
                    ) : (
                      <div className="rooms-empty">
                        <p>No rooms yet.</p>
                        <p className="field-hint">Add the first room photograph below.</p>
                      </div>
                    )}
                    <form className="room-upload" onSubmit={submitUpload} noValidate aria-busy={uploading ? "true" : undefined}>
                      <div>
                        <h4>Add a room photograph</h4>
                        <p className="field-hint">
                          JPEG, PNG or WebP, up to 50 MB and 8,000 px on the longest edge. HEIC and animated images are not supported.
                        </p>
                      </div>
                      {uploadError ? (
                        <p className="auth-message auth-message-error" role="alert">
                          {uploadError}{" "}
                          {uploadErrorExpired ? (
                            <a className="text-link room-upload-link" href={SESSION_EXPIRED_HREF}>Sign in again</a>
                          ) : null}
                        </p>
                      ) : null}
                      {uploadNotice ? <p className="auth-message auth-message-success" role="status">{uploadNotice}</p> : null}
                      <div className="field">
                        <label htmlFor="room-upload-name">Room name</label>
                        <input
                          id="room-upload-name"
                          className="input"
                          type="text"
                          value={uploadName}
                          maxLength={120}
                          required
                          autoComplete="off"
                          placeholder="Reading corner"
                          disabled={uploading}
                          onChange={(event) => { setUploadName(event.target.value); setUploadError(""); setUploadErrorExpired(false); }}
                          aria-describedby="room-upload-name-hint"
                          aria-invalid={uploadError ? "true" : undefined}
                        />
                        <p id="room-upload-name-hint" className="field-hint">Up to 120 characters. Give each room a name you will recognise later.</p>
                      </div>
                      <div className="field">
                        <label htmlFor="room-upload-file">Photograph</label>
                        <input
                          id="room-upload-file"
                          ref={fileInputRef}
                          className="input file-input"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          required
                          disabled={uploading}
                          onChange={(event) => {
                            setUploadFile(event.target.files?.[0] ?? null);
                            setUploadError("");
                            setUploadErrorExpired(false);
                          }}
                          aria-describedby="room-upload-file-hint"
                          aria-invalid={uploadError ? "true" : undefined}
                        />
                        <p id="room-upload-file-hint" className="field-hint">
                          Choose one JPEG, PNG or WebP image. The original stays unchanged; the working preview removes camera and location metadata.
                        </p>
                      </div>
                      <div className="form-actions">
                        <button type="submit" className="button button-primary" disabled={uploading}>
                          {uploading ? "Uploading photograph…" : "Add room"}
                        </button>
                      </div>
                      {uploading ? (
                        <div className="room-upload-progress" role="status" aria-live="polite">
                          <span className="room-upload-progress-bar" aria-hidden="true" />
                          <span>Uploading and processing photograph.</span>
                        </div>
                      ) : null}
                    </form>
                  </section>

                  <section className="detail-section" aria-labelledby="materials-title">
                    <h3 id="materials-title">Materials and renders</h3>
                    <p className="field-hint">
                      Wall colour, flooring and lighting previews arrive with their category phases. This project keeps the brief ready for them.
                    </p>
                  </section>

                  <section className="detail-section danger-zone" aria-labelledby="delete-project-title">
                    <h3 id="delete-project-title">Delete project</h3>
                    {deleteError ? <p className="auth-message auth-message-error" role="alert">{deleteError}</p> : null}
                    {!confirmDelete ? (
                      <>
                        <p className="field-hint">Delete hides this project and its rooms from your workspace.</p>
                        <button type="button" className="button button-danger" onClick={() => setConfirmDelete(true)}>
                          Delete project
                        </button>
                      </>
                    ) : (
                      <div className="confirm-box" role="group" aria-labelledby="delete-confirm-title">
                        <h4 id="delete-confirm-title">Delete this project?</h4>
                        <p className="field-hint">
                          It will disappear from your project list and reads. Stored rows are removed only by the future retention process (PB-13).
                        </p>
                        <div className="form-actions">
                          <button type="button" className="button button-danger" disabled={deleting} onClick={() => void deleteProject()}>
                            {deleting ? "Deleting…" : "Confirm delete"}
                          </button>
                          <button type="button" className="button button-secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>
                            Keep project
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      <p className="sr-only" aria-live="polite">Signed in as {user.email ?? "verified account"}</p>
    </div>
  );
}
