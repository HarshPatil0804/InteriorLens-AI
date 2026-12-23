"""Storage error types. Messages never include caller-supplied paths or data."""


class StorageError(Exception):
    """Base class for storage failures."""


class StorageConfigError(StorageError):
    """Raised when storage configuration is invalid or unsafe."""


class InvalidStorageReferenceError(StorageError):
    """Raised when a project, area or file reference is malformed or unsafe."""


class StorageObjectNotFoundError(StorageError):
    """Raised when a referenced object does not exist in the authorized scope."""


class StorageLimitError(StorageError):
    """Raised when an object exceeds the configured byte limit."""


class StorageIntegrityError(StorageError):
    """Raised when stored bytes do not match the expected SHA-256 digest."""


class StorageConflictError(StorageError):
    """Raised when an immutable object reference already exists."""
