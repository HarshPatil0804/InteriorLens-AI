"""Operating-system memory guard and available-memory checks.

The decoder worker applies a hard memory limit to itself before importing the
image library. Windows uses a Job Object. Linux uses RLIMIT_AS. Any missing or
unsupported mechanism fails closed.
"""

from __future__ import annotations

import ctypes
import os
import sys
from pathlib import Path

from .limits import LIMITS

_JOB_HANDLE: int | None = None


class MemoryGuardError(RuntimeError):
    """Raised when the operating system memory guard cannot be applied."""


def available_memory_bytes() -> int | None:
    """Return currently available physical memory in bytes, or None if unknown."""
    if os.name == "nt":
        return _windows_available_memory()
    if sys.platform.startswith("linux"):
        return _linux_available_memory()
    return None


def _windows_available_memory() -> int | None:
    class MEMORYSTATUSEX(ctypes.Structure):
        _fields_ = [
            ("dwLength", ctypes.c_ulong),
            ("dwMemoryLoad", ctypes.c_ulong),
            ("ullTotalPhys", ctypes.c_ulonglong),
            ("ullAvailPhys", ctypes.c_ulonglong),
            ("ullTotalPageFile", ctypes.c_ulonglong),
            ("ullAvailPageFile", ctypes.c_ulonglong),
            ("ullTotalVirtual", ctypes.c_ulonglong),
            ("ullAvailVirtual", ctypes.c_ulonglong),
            ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
        ]

    try:
        status = MEMORYSTATUSEX()
        status.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.GlobalMemoryStatusEx.argtypes = [ctypes.POINTER(MEMORYSTATUSEX)]
        kernel32.GlobalMemoryStatusEx.restype = ctypes.c_int
        if not kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return None
        return int(status.ullAvailPhys)
    except (OSError, ValueError, AttributeError):
        return None


def _linux_available_memory() -> int | None:
    try:
        for line in Path("/proc/meminfo").read_text(encoding="ascii").splitlines():
            if line.startswith("MemAvailable:"):
                parts = line.split()
                if len(parts) >= 2:
                    return int(parts[1]) * 1024
    except (OSError, ValueError):
        return None
    return None


_UNSET = object()


def has_required_headroom(
    required_bytes: int | None = None,
    *,
    available: object = _UNSET,
) -> bool:
    """Return True only when measured free memory covers the worker and headroom."""
    needed = LIMITS.required_available_bytes if required_bytes is None else required_bytes
    free = available_memory_bytes() if available is _UNSET else available
    return isinstance(free, int) and not isinstance(free, bool) and free >= needed


def apply_memory_limit(limit_bytes: int | None = None) -> None:
    """Apply a hard memory ceiling to the current process. Fail closed."""
    limit = LIMITS.memory_limit_bytes if limit_bytes is None else limit_bytes
    if isinstance(limit, bool) or not isinstance(limit, int) or limit <= 0:
        raise MemoryGuardError("Invalid memory limit.")
    if os.name == "nt":
        _apply_windows_job_limit(limit)
        return
    if sys.platform.startswith("linux"):
        _apply_linux_address_limit(limit)
        return
    raise MemoryGuardError("No supported memory guard for this operating system.")


def _apply_linux_address_limit(limit_bytes: int) -> None:
    try:
        import resource
    except ImportError as exc:  # pragma: no cover - Linux always has resource
        raise MemoryGuardError("Linux resource limits are unavailable.") from exc
    try:
        soft, hard = resource.getrlimit(resource.RLIMIT_AS)
        if hard != resource.RLIM_INFINITY and hard < limit_bytes:
            limit_bytes = hard
        resource.setrlimit(resource.RLIMIT_AS, (limit_bytes, limit_bytes))
    except (OSError, ValueError) as exc:
        raise MemoryGuardError("Address-space limit could not be applied.") from exc


def _apply_windows_job_limit(limit_bytes: int) -> None:
    global _JOB_HANDLE

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [
            ("ReadOperationCount", ctypes.c_ulonglong),
            ("WriteOperationCount", ctypes.c_ulonglong),
            ("OtherOperationCount", ctypes.c_ulonglong),
            ("ReadTransferCount", ctypes.c_ulonglong),
            ("WriteTransferCount", ctypes.c_ulonglong),
            ("OtherTransferCount", ctypes.c_ulonglong),
        ]

    class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [
            ("PerProcessUserTimeLimit", ctypes.c_longlong),
            ("PerJobUserTimeLimit", ctypes.c_longlong),
            ("LimitFlags", ctypes.c_ulong),
            ("MinimumWorkingSetSize", ctypes.c_size_t),
            ("MaximumWorkingSetSize", ctypes.c_size_t),
            ("ActiveProcessLimit", ctypes.c_ulong),
            ("Affinity", ctypes.c_size_t),
            ("PriorityClass", ctypes.c_ulong),
            ("SchedulingClass", ctypes.c_ulong),
        ]

    class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [
            ("BasicLimitInformation", JOBOBJECT_BASIC_LIMIT_INFORMATION),
            ("IoInfo", IO_COUNTERS),
            ("ProcessMemoryLimit", ctypes.c_size_t),
            ("JobMemoryLimit", ctypes.c_size_t),
            ("PeakProcessMemoryUsed", ctypes.c_size_t),
            ("PeakJobMemoryUsed", ctypes.c_size_t),
        ]

    JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x00000100
    JOB_OBJECT_LIMIT_JOB_MEMORY = 0x00000200
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000
    JobObjectExtendedLimitInformation = 9

    try:
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.GetCurrentProcess.argtypes = []
        kernel32.GetCurrentProcess.restype = ctypes.c_void_p
        kernel32.CreateJobObjectW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p]
        kernel32.CreateJobObjectW.restype = ctypes.c_void_p
        kernel32.SetInformationJobObject.argtypes = [
            ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong,
        ]
        kernel32.SetInformationJobObject.restype = ctypes.c_int
        kernel32.AssignProcessToJobObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        kernel32.AssignProcessToJobObject.restype = ctypes.c_int
        kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
        kernel32.CloseHandle.restype = ctypes.c_int

        job = kernel32.CreateJobObjectW(None, None)
        if not job:
            raise MemoryGuardError("Memory job could not be created.")
        info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
        info.BasicLimitInformation.LimitFlags = (
            JOB_OBJECT_LIMIT_PROCESS_MEMORY
            | JOB_OBJECT_LIMIT_JOB_MEMORY
            | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        )
        info.ProcessMemoryLimit = limit_bytes
        info.JobMemoryLimit = limit_bytes
        if not kernel32.SetInformationJobObject(
            job,
            JobObjectExtendedLimitInformation,
            ctypes.byref(info),
            ctypes.sizeof(info),
        ):
            kernel32.CloseHandle(job)
            raise MemoryGuardError("Memory job limits could not be set.")
        if not kernel32.AssignProcessToJobObject(job, kernel32.GetCurrentProcess()):
            kernel32.CloseHandle(job)
            raise MemoryGuardError("Worker could not join the memory job.")
        _JOB_HANDLE = int(job)
    except (OSError, ValueError, AttributeError, TypeError) as exc:
        raise MemoryGuardError("Windows memory guard is unavailable.") from exc
