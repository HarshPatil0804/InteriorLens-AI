"""Safe rejection types for decoding and room uploads."""

from __future__ import annotations


class ImageRejection(Exception):
    """Raised by the decoder worker for an input that must not be accepted."""

    def __init__(self, code: str, message: str) -> None:
        self.code = code
        self.message = message
        super().__init__(message)


class UploadError(Exception):
    """A handled upload failure that maps directly to a Room API error."""

    def __init__(self, status_code: int, code: str, message: str, *, recoverable: bool) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        self.recoverable = recoverable
        super().__init__(message)


class WorkerTimeout(Exception):
    """The supervisor killed the decoder worker at the wall-clock limit."""


class WorkerRejected(Exception):
    """The worker rejected the image with a safe reason code."""

    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__(code)


class WorkerFailed(Exception):
    """The worker exited unexpectedly or returned invalid output."""


class DecoderBusy(Exception):
    """One decoder is already active."""


class InsufficientMemory(Exception):
    """Available system memory does not meet the required headroom."""
