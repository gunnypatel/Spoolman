"""Image processing utilities for photo extraction feature.

This module provides in-memory image processing with optional Pillow support.
- Basic mode (no dependencies): Pass-through for web-native formats (JPEG, PNG, WebP)
- Enhanced mode (with Pillow): Image resizing, format conversion, advanced validation
"""

import logging
from io import BytesIO

logger = logging.getLogger(__name__)

# Try importing Pillow for enhanced features
try:
    from PIL import Image

    PILLOW_AVAILABLE = True
    logger.info("Pillow available - enhanced image processing enabled")
except ImportError:
    PILLOW_AVAILABLE = False
    logger.info("Pillow not installed - using basic image processing")


# MIME type validation
ALLOWED_MIME_TYPES_BASIC = {
    "image/jpeg",
    "image/png",
    "image/webp",
}

ALLOWED_MIME_TYPES_ENHANCED = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
}

# Note: HEIC/HEIF not needed - iOS Safari and modern browsers automatically
# convert HEIC photos to JPEG when uploading through web file inputs


def is_supported_format(mime_type: str) -> bool:
    """Check if the image format is supported.

    Args:
        mime_type: The MIME type of the image

    Returns:
        bool: True if supported

    """
    if PILLOW_AVAILABLE:
        return mime_type in ALLOWED_MIME_TYPES_ENHANCED
    return mime_type in ALLOWED_MIME_TYPES_BASIC


async def process_image_for_llm(file_bytes: bytes, mime_type: str) -> bytes:
    """Process uploaded image for LLM API.

    If Pillow is available: Resize large images, convert to optimal format
    If not available: Pass through with basic validation

    All processing happens in memory - no filesystem interaction.

    Args:
        file_bytes: Raw uploaded file bytes
        mime_type: MIME type from upload header

    Returns:
        bytes: Processed JPEG bytes ready for base64 encoding

    Raises:
        ValueError: If image format is unsupported or invalid

    """
    if PILLOW_AVAILABLE:
        return await _process_with_pillow(file_bytes, mime_type)
    return await _process_basic(file_bytes, mime_type)


async def _process_basic(file_bytes: bytes, mime_type: str) -> bytes:
    """Basic processing - no Pillow required.

    Only accepts web-native formats that LLM APIs support directly.
    Validates magic bytes for security.

    Args:
        file_bytes: Raw file bytes
        mime_type: MIME type from upload

    Returns:
        bytes: Original file bytes (validated)

    Raises:
        ValueError: If format unsupported or invalid

    """
    # Check if format is supported
    if mime_type not in ALLOWED_MIME_TYPES_BASIC:
        raise ValueError(
            f"Unsupported format: {mime_type}. "
            f"Supported: {', '.join(ALLOWED_MIME_TYPES_BASIC)}. "
            "Install Pillow for additional format support: pip install spoolman[photo]"
        )

    # Validate magic bytes for security (prevent MIME type spoofing)
    if mime_type == "image/jpeg":
        if not file_bytes.startswith(b"\xff\xd8\xff"):
            raise ValueError("Invalid JPEG file - magic bytes mismatch")
    elif mime_type == "image/png":
        if not file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid PNG file - magic bytes mismatch")
    elif mime_type == "image/webp":
        if not (file_bytes[0:4] == b"RIFF" and file_bytes[8:12] == b"WEBP"):
            raise ValueError("Invalid WebP file - magic bytes mismatch")

    logger.info("Basic image processing: %s, %d bytes", mime_type, len(file_bytes))
    return file_bytes


async def _process_with_pillow(file_bytes: bytes, mime_type: str) -> bytes:
    """Enhanced processing with Pillow.

    Supports additional formats, resizes large images, converts to optimal JPEG format
    for LLM processing.

    Note: HEIC/HEIF not explicitly supported as modern browsers (iOS Safari, Chrome, etc.)
    automatically convert HEIC photos to JPEG when uploading through web file inputs.

    Args:
        file_bytes: Raw file bytes
        mime_type: MIME type from upload

    Returns:
        bytes: Processed JPEG bytes optimized for LLM

    Raises:
        ValueError: If format unsupported or image invalid

    """
    # Check if format is supported
    if mime_type not in ALLOWED_MIME_TYPES_ENHANCED:
        raise ValueError(
            f"Unsupported format: {mime_type}. "
            f"Supported: {', '.join(ALLOWED_MIME_TYPES_ENHANCED)}"
        )

    try:
        # Load image from memory
        image = Image.open(BytesIO(file_bytes))

        # Verify it's actually an image (will raise if corrupt)
        image.verify()

        # Re-open for processing (verify() closes the file)
        image = Image.open(BytesIO(file_bytes))

        # Convert to RGB if needed (handles RGBA, grayscale, etc)
        if image.mode not in ("RGB", "L"):
            image = image.convert("RGB")

        # Resize if too large (saves API costs and speeds up processing)
        # Most LLM APIs handle images up to 2048px well
        max_dimension = 2048
        if max(image.size) > max_dimension:
            logger.info("Resizing image from %dx%d to fit %dpx", image.width, image.height, max_dimension)
            # Calculate new size maintaining aspect ratio
            ratio = max_dimension / max(image.size)
            new_size = tuple(int(dim * ratio) for dim in image.size)
            image = image.resize(new_size, Image.Resampling.LANCZOS)

        # Convert to JPEG for optimal LLM processing
        output = BytesIO()
        image.save(output, "JPEG", quality=90, optimize=True)
        processed_bytes = output.getvalue()

        logger.info(
            "Enhanced image processing: %s → JPEG, %d → %d bytes (%.1f%% of original)",
            mime_type,
            len(file_bytes),
            len(processed_bytes),
            (len(processed_bytes) / len(file_bytes)) * 100,
        )

        return processed_bytes

    except Exception as e:
        raise ValueError(f"Failed to process image: {e!s}") from e
