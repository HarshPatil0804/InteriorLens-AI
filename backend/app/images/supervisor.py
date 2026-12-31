"""Parent-side worker supervisor: wall-clock kill and safe result parsing."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from ..db.config import PROJECT_ROOT
from .errors import WorkerFailed, WorkerRejected, WorkerTimeout
from .limits import LIMITS

_MAX_WORKER_OUTPUT_BYTES = 65_536


def _kill(process: subprocess.Popen[str]) -> None:
    if process.poll() is not None:
        return
    try:
        if os.name == "posix":
            os.killpg(os.getpgid(process.pid), 9)
        else:
            process.kill()
    except (OSError, ProcessLookupError):
        try:
            process.kill()
        except OSError:
            pass


def run_decode_worker(
    input_path: Path,
    output_path: Path,
    declared_mime: str,
    *,
    timeout_seconds: float | None = None,
    command: list[str] | None = None,
) -> dict:
    """Run one worker under a hard parent timeout. Kill it on timeout."""
    timeout = LIMITS.timeout_seconds if timeout_seconds is None else timeout_seconds
    cmd = command or [
        sys.executable,
        "-m",
        "backend.app.images.worker",
        "--input",
        str(input_path),
        "--output",
        str(output_path),
        "--mime",
        declared_mime,
    ]
    env = {
        "PATH": os.environ.get("PATH", ""),
        "SYSTEMROOT": os.environ.get("SYSTEMROOT", ""),
        "PYTHONIOENCODING": "utf-8",
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    process = subprocess.Popen(
        cmd,
        cwd=str(PROJECT_ROOT),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        encoding="utf-8",
        errors="replace",
        start_new_session=(os.name == "posix"),
    )
    try:
        stdout, _ = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        _kill(process)
        try:
            process.communicate(timeout=2)
        except (subprocess.TimeoutExpired, OSError):
            pass
        raise WorkerTimeout() from None
    except Exception:
        _kill(process)
        try:
            process.wait(timeout=2)
        except (subprocess.TimeoutExpired, OSError):
            pass
        raise WorkerFailed("Worker communication failed.") from None

    output = (stdout or "")[-_MAX_WORKER_OUTPUT_BYTES:].strip()
    if len(stdout or "") > _MAX_WORKER_OUTPUT_BYTES:
        raise WorkerFailed("Worker output was too large.")
    try:
        lines = output.splitlines()
        payload = json.loads(lines[-1]) if lines else None
    except (ValueError, json.JSONDecodeError):
        payload = None
    if not isinstance(payload, dict):
        raise WorkerFailed("Worker returned no valid result.")
    if process.returncode == 2 and payload.get("ok") is False and isinstance(payload.get("code"), str):
        raise WorkerRejected(payload["code"])
    if process.returncode != 0 or payload.get("ok") is not True:
        raise WorkerFailed("Worker failed.")
    return payload
