"""Private storage security and integrity tests using synthetic bytes only."""

from __future__ import annotations

import hashlib
import io
import os
import stat
import subprocess
from pathlib import Path
from uuid import uuid4

import pytest

from backend.app.storage.errors import (
    InvalidStorageReferenceError,
    StorageConfigError,
    StorageConflictError,
    StorageIntegrityError,
    StorageLimitError,
    StorageObjectNotFoundError,
)
from backend.app.storage.service import PrivateStorage, StorageArea, StorageSettings, load_storage_settings


def _project_id() -> str:
    return str(uuid4())


def _junction(source: Path, target: Path) -> bool:
    """Create a Windows directory junction. Returns False when unsupported."""
    try:
        import _winapi  # type: ignore[attr-defined]

        _winapi.CreateJunction(str(source), str(target))
        return True
    except (ImportError, AttributeError, OSError):
        pass
    try:
        completed = subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(target), str(source)],
            capture_output=True,
            timeout=15,
        )
        return completed.returncode == 0 and target.exists()
    except (OSError, subprocess.SubprocessError):
        return False


def test_root_rejects_unc_relative_and_empty_configuration(tmp_path: Path) -> None:
    windows_unc = r"\\server\share\storage"
    if os.name == "nt":
        with pytest.raises(StorageConfigError):
            load_storage_settings(environ={"INTERIORLENS_STORAGE_ROOT": windows_unc}, project_root=tmp_path)
    else:
        # On POSIX, backslashes are ordinary filename characters; the path must stay under the project root.
        confined = load_storage_settings(environ={"INTERIORLENS_STORAGE_ROOT": windows_unc}, project_root=tmp_path)
        assert confined.root.is_relative_to(tmp_path.resolve())
    with pytest.raises(StorageConfigError):
        load_storage_settings(environ={"INTERIORLENS_STORAGE_ROOT": "//server/share/storage"}, project_root=tmp_path)
    with pytest.raises(StorageConfigError):
        load_storage_settings(environ={"INTERIORLENS_STORAGE_ROOT": ""}, project_root=tmp_path)
    with pytest.raises(StorageConfigError):
        load_storage_settings(environ={"INTERIORLENS_STORAGE_ROOT": "storage\x00x"}, project_root=tmp_path)
    default = load_storage_settings(environ={}, project_root=tmp_path)
    assert default.root == (tmp_path / "storage").resolve()
    local = load_storage_settings(environ={"INTERIORLENS_STORAGE_ROOT": "var/private"}, project_root=tmp_path)
    assert local.root == (tmp_path / "var" / "private").resolve()
    with pytest.raises(ValueError):
        StorageSettings(root=Path("relative/path"))
    with pytest.raises(ValueError):
        StorageSettings(root=Path(r"\\server\share\private"))


def test_scoped_write_and_read_with_digest(storage: PrivateStorage, storage_root: Path) -> None:
    project = _project_id()
    payload = b"synthetic room bytes \x00\x01\x02" * 100
    stored = storage.put_original(project, payload)
    assert stored.project_id == project
    assert stored.area == "originals"
    assert len(stored.file_id) == 32
    assert stored.sha256 == hashlib.sha256(payload).hexdigest()
    assert stored.size_bytes == len(payload)
    on_disk = storage_root / "projects" / project / "originals" / stored.file_id
    assert on_disk.is_file()
    assert on_disk.read_bytes() == payload
    assert storage.read_object(project, StorageArea.ORIGINALS, stored.file_id, expected_sha256=stored.sha256) == payload
    assert list(storage_root.rglob("*.part")) == []
    assert list((storage_root / "projects" / project / "tmp").iterdir()) == []


def test_project_namespaces_are_isolated(storage: PrivateStorage) -> None:
    first, second = _project_id(), _project_id()
    stored = storage.put_original(first, b"first project only")
    assert storage.read_object(first, "originals", stored.file_id) == b"first project only"
    with pytest.raises(StorageObjectNotFoundError):
        storage.read_object(second, "originals", stored.file_id)
    assert not (storage.root / "projects" / second).exists()


def test_integrity_verification_detects_tampering(storage: PrivateStorage) -> None:
    project = _project_id()
    stored = storage.put_original(project, b"original bytes")
    with pytest.raises(StorageIntegrityError):
        storage.read_object(project, "originals", stored.file_id, expected_sha256="0" * 64)
    path = storage.root / "projects" / project / "originals" / stored.file_id
    path.write_bytes(b"tampered")
    with pytest.raises(StorageIntegrityError):
        storage.read_object(project, "originals", stored.file_id, expected_sha256=stored.sha256)


def test_originals_are_immutable_and_duplicates_get_new_references(storage: PrivateStorage, monkeypatch: pytest.MonkeyPatch) -> None:
    project = _project_id()
    payload = b"same bytes"
    first = storage.put_original(project, payload)
    second = storage.put_original(project, payload)
    assert first.file_id != second.file_id
    assert first.sha256 == second.sha256

    with pytest.raises(InvalidStorageReferenceError):
        storage.put_object(project, "originals", payload)
    with pytest.raises(InvalidStorageReferenceError):
        storage.put_object(project, StorageArea.ORIGINALS, payload)

    original = storage.root / "projects" / project / "originals" / first.file_id
    assert original.read_bytes() == payload

    # Force an identifier collision to prove an immutable reference cannot be overwritten.
    import backend.app.storage.service as service_module

    class _FixedSecrets:
        @staticmethod
        def token_hex(length: int) -> str:
            return first.file_id

    monkeypatch.setattr(service_module, "secrets", _FixedSecrets)
    with pytest.raises(StorageConflictError):
        storage.put_original(project, b"other bytes")
    assert original.read_bytes() == payload
    assert list((storage.root / "projects" / project / "tmp").iterdir()) == []


def test_per_call_size_limit_cannot_exceed_configured_cap(storage_root: Path) -> None:
    limited = PrivateStorage(storage_root, max_object_bytes=10)
    project = _project_id()
    with pytest.raises(StorageLimitError):
        limited.put_original(project, b"x" * 11, max_bytes=10**9)
    with pytest.raises(StorageLimitError):
        limited.put_object(project, "renders", b"y" * 11, max_bytes=10**9)
    stored = limited.put_original(project, b"1234567890")
    with pytest.raises(StorageLimitError):
        limited.read_object(project, "originals", stored.file_id, max_bytes=5)
    assert limited.read_object(project, "originals", stored.file_id, max_bytes=10**9) == b"1234567890"
    for bad_limit in (True, 0, -1, 1.5):
        with pytest.raises(InvalidStorageReferenceError):
            limited.put_original(project, b"z", max_bytes=bad_limit)  # type: ignore[arg-type]
        with pytest.raises(InvalidStorageReferenceError):
            limited.read_object(project, "originals", stored.file_id, max_bytes=bad_limit)  # type: ignore[arg-type]
    originals = storage_root / "projects" / project / "originals"
    assert [entry.name for entry in originals.iterdir()] == [stored.file_id]
    assert list((storage_root / "projects" / project / "renders").iterdir()) == []
    assert list((storage_root / "projects" / project / "tmp").iterdir()) == []
    # A file placed on disk above the configured cap cannot be read with a larger per-call limit.
    oversized = originals / ("f" * 32)
    oversized.write_bytes(b"z" * 11)
    with pytest.raises(StorageLimitError):
        limited.read_object(project, "originals", oversized.name, max_bytes=10**9)


def test_derived_areas_allow_atomic_publication(storage: PrivateStorage) -> None:
    project = _project_id()
    for area in ("working", "masks", "renders"):
        stored = storage.put_object(project, area, b"derived " + area.encode())
        assert storage.read_object(project, area, stored.file_id) == b"derived " + area.encode()
    stream = io.BytesIO(b"streamed bytes")
    stored = storage.put_object(project, "renders", stream)
    assert storage.read_object(project, "renders", stored.file_id) == b"streamed bytes"


@pytest.mark.parametrize(
    "hostile_project",
    [
        "",
        "../outside",
        "..\\..\\outside",
        "a/b",
        "a\\b",
        "/etc/passwd",
        "C:/Windows",
        "C:\\Windows",
        r"\\server\share",
        "//server/share",
        r"\\?\C:\Windows",
        "projects/../../outside",
        "0" * 31,
        "0" * 33,
        "A" * 8 + "-" + "A" * 4 + "-" + "A" * 4 + "-" + "A" * 4 + "-" + "A" * 12,
        "00000000-0000-0000-0000-00000000000\n",
        "00000000-0000-0000-0000-000000000000\x00",
        "00000000-0000-0000-0000-000000000000 ",
        "00000000-0000-0000-0000-000000000000:stream",
    ],
)
def test_hostile_project_references_are_rejected(storage: PrivateStorage, hostile_project: str) -> None:
    with pytest.raises(InvalidStorageReferenceError):
        storage.put_original(hostile_project, b"data")
    with pytest.raises(InvalidStorageReferenceError):
        storage.read_object(hostile_project, "originals", "a" * 32)


@pytest.mark.parametrize(
    "hostile_file",
    [
        "",
        "../outside",
        "..\\..\\outside",
        "C:\\Windows\\win.ini",
        "C:/Windows/win.ini",
        r"\\server\share\file",
        "//server/share/file",
        r"\\?\C:\Windows\win.ini",
        "a" * 31,
        "a" * 33,
        "A" * 32,
        "a" * 32 + "/..",
        "a" * 32 + ":stream",
        "file.txt",
        "%2e%2e",
        "a" * 31 + "\x00",
    ],
)
def test_hostile_file_references_are_rejected(storage: PrivateStorage, hostile_file: str) -> None:
    project = _project_id()
    stored = storage.put_original(project, b"safe")
    with pytest.raises(InvalidStorageReferenceError):
        storage.read_object(project, "originals", hostile_file)
    assert storage.read_object(project, "originals", stored.file_id) == b"safe"


@pytest.mark.parametrize(
    "hostile_area",
    ["", "../originals", "originals/..", "originals/../renders", "C:\\Windows", r"\\server\share", "tmp", "originals\x00", "ORIGINALS"],
)
def test_hostile_area_references_are_rejected(storage: PrivateStorage, hostile_area: str) -> None:
    project = _project_id()
    with pytest.raises(InvalidStorageReferenceError):
        storage.put_object(project, hostile_area, b"data")
    with pytest.raises(InvalidStorageReferenceError):
        storage.read_object(project, hostile_area, "a" * 32)


def test_windows_drive_and_unc_references_leave_filesystem_untouched(storage: PrivateStorage, tmp_path: Path, storage_root: Path) -> None:
    sentinel = tmp_path / "sentinel"
    sentinel.mkdir()
    hostile_target = tmp_path / "escaped.txt"
    for hostile in (
        str(hostile_target),
        "C:\\Windows\\System32\\drivers\\etc\\hosts",
        "C:/Windows/win.ini",
        r"\\localhost\c$\Windows\win.ini",
        "//localhost/c$/Windows/win.ini",
        "..\\..\\..\\escaped.txt",
    ):
        with pytest.raises(InvalidStorageReferenceError):
            storage.put_original(hostile, b"should not write")
        with pytest.raises(InvalidStorageReferenceError):
            storage.read_object(_project_id(), "originals", hostile)
    assert not hostile_target.exists()
    assert list(tmp_path.iterdir()) == [sentinel]
    assert list(storage_root.iterdir()) == []


def test_junction_in_area_is_rejected(storage: PrivateStorage, storage_root: Path, tmp_path: Path) -> None:
    project = _project_id()
    baseline = storage.put_original(project, b"baseline")
    originals = storage_root / "projects" / project / "originals"
    outside = tmp_path / "outside"
    outside.mkdir()
    secret_file = outside / (baseline.file_id)
    secret_file.write_bytes(b"outside secret")
    (originals / baseline.file_id).unlink()
    originals.rmdir()
    if not _junction(outside, originals):
        pytest.skip("junction creation is not available on this host")
    try:
        with pytest.raises(InvalidStorageReferenceError):
            storage.read_object(project, "originals", baseline.file_id)
        with pytest.raises(InvalidStorageReferenceError):
            storage.put_original(project, b"escape attempt")
        assert secret_file.read_bytes() == b"outside secret"
        assert {p.name for p in outside.iterdir()} == {baseline.file_id}
    finally:
        os.rmdir(originals)


def test_junction_in_tmp_is_rejected_and_cleanup_is_scoped(storage: PrivateStorage, storage_root: Path, tmp_path: Path) -> None:
    project = _project_id()
    stored = storage.put_original(project, b"data")
    tmp_dir = storage_root / "projects" / project / "tmp"
    outside = tmp_path / "outside-tmp"
    outside.mkdir()
    sentinel = outside / "keep.txt"
    sentinel.write_text("keep", encoding="utf-8")
    tmp_dir.rmdir()
    if not _junction(outside, tmp_dir):
        pytest.skip("junction creation is not available on this host")
    try:
        with pytest.raises(InvalidStorageReferenceError):
            storage.cleanup_staging(project)
        with pytest.raises(InvalidStorageReferenceError):
            storage.put_original(project, b"escape")
        assert sentinel.read_text(encoding="utf-8") == "keep"
        assert storage.read_object(project, "originals", stored.file_id) == b"data"
    finally:
        os.rmdir(tmp_dir)


def test_symlink_escape_is_rejected(storage: PrivateStorage, storage_root: Path, tmp_path: Path) -> None:
    project = _project_id()
    baseline = storage.put_original(project, b"baseline")
    originals = storage_root / "projects" / project / "originals"
    outside = tmp_path / "symlink-outside"
    outside.mkdir()
    target = outside / baseline.file_id
    target.write_bytes(b"outside data")
    (originals / baseline.file_id).unlink()
    originals.rmdir()
    try:
        os.symlink(outside, originals, target_is_directory=True)
    except (OSError, NotImplementedError):
        originals.mkdir(exist_ok=True)
        pytest.skip("symlink creation requires Developer Mode or administrator rights on Windows")
    try:
        with pytest.raises(InvalidStorageReferenceError):
            storage.read_object(project, "originals", baseline.file_id)
        with pytest.raises(InvalidStorageReferenceError):
            storage.put_original(project, b"escape")
        assert target.read_bytes() == b"outside data"
    finally:
        if os.name == "nt":
            os.rmdir(originals)
        else:
            originals.unlink()


def test_failed_writes_clean_staging(storage: PrivateStorage, storage_root: Path) -> None:
    project = _project_id()
    with pytest.raises(StorageLimitError):
        storage.put_original(project, b"x" * 11, max_bytes=10)
    with pytest.raises(StorageLimitError):
        storage.put_object(project, "renders", io.BytesIO(b"y" * 64), max_bytes=10)

    class _BrokenReader:
        def __init__(self) -> None:
            self.calls = 0

        def read(self, size: int) -> bytes:
            self.calls += 1
            if self.calls == 1:
                return b"partial"
            raise OSError("simulated stream failure")

    with pytest.raises(OSError):
        storage.put_original(project, _BrokenReader(), max_bytes=1024)
    project_dir = storage_root / "projects" / project
    assert list((project_dir / "originals").iterdir()) == []
    assert list((project_dir / "tmp").iterdir()) == []
    assert list((project_dir / "renders").iterdir()) == []


def test_abandoned_staging_cleanup_is_project_scoped(storage: PrivateStorage, storage_root: Path) -> None:
    project = _project_id()
    neighbour = _project_id()
    storage.put_original(project, b"kept")
    neighbour_stored = storage.put_original(neighbour, b"neighbour")
    tmp_dir = storage_root / "projects" / project / "tmp"
    abandoned_dir = tmp_dir / ("c" * 32)
    abandoned_dir.mkdir()
    (abandoned_dir / "upload.part").write_bytes(b"partial")
    unexpected = tmp_dir / "notes.txt"
    unexpected.write_text("not a staging name", encoding="utf-8")
    assert storage.cleanup_staging(project) == 1
    assert not abandoned_dir.exists()
    assert unexpected.exists()
    assert storage.read_object(neighbour, "originals", neighbour_stored.file_id) == b"neighbour"


def test_missing_project_namespace_is_a_clean_failure(storage: PrivateStorage) -> None:
    project = _project_id()
    with pytest.raises(StorageObjectNotFoundError):
        storage.read_object(project, "originals", "a" * 32)
    with pytest.raises(StorageObjectNotFoundError):
        storage.cleanup_staging(project)


def test_stored_objects_are_regular_files(storage: PrivateStorage) -> None:
    project = _project_id()
    stored = storage.put_object(project, "working", b"derived")
    assert storage.read_object(project, "working", stored.file_id) == b"derived"
    assert stat.S_ISREG(os.stat(storage.root / "projects" / project / "working" / stored.file_id).st_mode)
