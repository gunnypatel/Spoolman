"""LLM extraction service for filament label photos.

Supports multiple LLM providers:
- OpenAI (GPT-4 Vision, GPT-4o)
- Anthropic (Claude 3 Sonnet, Opus, Haiku)
- OpenAI-compatible APIs (Ollama, LM Studio, vLLM, LocalAI)

All extraction happens via async HTTP calls with rate limiting.
"""

import asyncio
import base64
import json
import logging
from datetime import datetime, timezone
from typing import Optional

import httpx

from spoolman import env

logger = logging.getLogger(__name__)

# Rate limiting semaphore (initialized on first use)
_extraction_semaphore: Optional[asyncio.Semaphore] = None


def _get_semaphore() -> asyncio.Semaphore:
    """Get or create the rate limiting semaphore."""
    global _extraction_semaphore
    if _extraction_semaphore is None:
        max_concurrent = env.get_llm_max_concurrent_requests()
        _extraction_semaphore = asyncio.Semaphore(max_concurrent)
        logger.info("Initialized LLM rate limiting: max %d concurrent requests", max_concurrent)
    return _extraction_semaphore


# Extraction prompt template
EXTRACTION_PROMPT = """You are analyzing a photo of a 3D printer filament spool label.

Extract the following information and return it as a JSON object:

{
  "vendor": "string (brand/manufacturer name)",
  "filament_name": "string (product name or model)",
  "material": "string (PLA, PETG, ABS, TPU, etc.)",
  "diameter": "number (in mm, usually 1.75 or 2.85)",
  "color": "string (color name)",
  "weight": "number (filament weight in grams, e.g., 1000 for 1kg)",
  "spool_weight": "number (empty spool weight in grams)",
  "price": "number (price without currency symbol)",
  "currency": "string (ISO 4217 code like USD, EUR, GBP)",
  "confidence": {
    "vendor": 0.0-1.0,
    "material": 0.0-1.0,
    "diameter": 0.0-1.0,
    "color": 0.0-1.0
  }
}

Rules:
- Only include fields you can actually see in the label
- If a field is unclear or not visible, omit it from the JSON
- For diameter: convert inches to mm if needed (e.g., 0.07" = 1.75mm)
- For weight: convert to grams (1kg = 1000g, 1lb = 453.6g)
- For confidence: estimate how certain you are about each field (0.0 = very uncertain, 1.0 = completely certain)
- Return ONLY the JSON object, no additional text
"""


async def extract_from_photo_bytes(photo_bytes: bytes) -> dict:
    """Extract filament data from photo using LLM vision API.

    Args:
        photo_bytes: JPEG image bytes (already processed/resized)

    Returns:
        dict: Extraction result with fields like vendor, material, diameter, etc.

    Raises:
        ValueError: If provider is unsupported or API call fails
        asyncio.TimeoutError: If API call exceeds timeout

    """
    provider = env.get_llm_provider()

    # Rate limit concurrent requests
    async with _get_semaphore():
        logger.info("Starting LLM extraction with provider: %s", provider)

        if provider == "openai":
            return await _extract_openai(photo_bytes)
        if provider == "anthropic":
            return await _extract_anthropic(photo_bytes)
        if provider == "openai-compatible":
            return await _extract_openai_compatible(photo_bytes)

        raise ValueError(f"Unsupported LLM provider: {provider}")


async def _extract_openai(photo_bytes: bytes) -> dict:
    """Extract using OpenAI GPT-4 Vision API.

    Args:
        photo_bytes: JPEG bytes

    Returns:
        dict: Extracted data

    """
    api_key = env.get_llm_api_key()
    if not api_key:
        raise ValueError("SPOOLMAN_LLM_API_KEY not set for OpenAI provider")

    model = env.get_llm_model()
    base64_image = base64.b64encode(photo_bytes).decode("utf-8")

    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            response = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": EXTRACTION_PROMPT},
                                {
                                    "type": "image_url",
                                    "image_url": {"url": f"data:image/jpeg;base64,{base64_image}"},
                                },
                            ],
                        }
                    ],
                    "max_tokens": 500,
                    "temperature": 0.1,  # Low temperature for consistent extraction
                },
            )
            response.raise_for_status()
            result = response.json()

            # Extract the JSON from the response
            content = result["choices"][0]["message"]["content"]
            extracted_data = _parse_llm_response(content)

            logger.info("OpenAI extraction successful: %d fields extracted", len(extracted_data))
            return _enrich_extraction_result(extracted_data)

        except httpx.HTTPStatusError as e:
            logger.error("OpenAI API error: %s - %s", e.response.status_code, e.response.text)
            raise ValueError(f"OpenAI API error: {e.response.status_code}") from e
        except Exception as e:
            logger.error("OpenAI extraction failed: %s", e)
            raise


async def _extract_anthropic(photo_bytes: bytes) -> dict:
    """Extract using Anthropic Claude 3 Vision API.

    Args:
        photo_bytes: JPEG bytes

    Returns:
        dict: Extracted data

    """
    api_key = env.get_llm_api_key()
    if not api_key:
        raise ValueError("SPOOLMAN_LLM_API_KEY not set for Anthropic provider")

    model = env.get_llm_model()
    base64_image = base64.b64encode(photo_bytes).decode("utf-8")

    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            response = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 1024,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": EXTRACTION_PROMPT},
                                {
                                    "type": "image",
                                    "source": {
                                        "type": "base64",
                                        "media_type": "image/jpeg",
                                        "data": base64_image,
                                    },
                                },
                            ],
                        }
                    ],
                },
            )
            response.raise_for_status()
            result = response.json()

            # Extract the JSON from the response
            content = result["content"][0]["text"]
            extracted_data = _parse_llm_response(content)

            logger.info("Anthropic extraction successful: %d fields extracted", len(extracted_data))
            return _enrich_extraction_result(extracted_data)

        except httpx.HTTPStatusError as e:
            logger.error("Anthropic API error: %s - %s", e.response.status_code, e.response.text)
            raise ValueError(f"Anthropic API error: {e.response.status_code}") from e
        except Exception as e:
            logger.error("Anthropic extraction failed: %s", e)
            raise


async def _extract_openai_compatible(photo_bytes: bytes) -> dict:
    """Extract using OpenAI-compatible API (Ollama, LM Studio, vLLM, etc).

    Args:
        photo_bytes: JPEG bytes

    Returns:
        dict: Extracted data

    """
    base_url = env.get_llm_base_url()
    if not base_url:
        raise ValueError("SPOOLMAN_LLM_BASE_URL not set for openai-compatible provider")

    api_key = env.get_llm_api_key() or "not-needed"  # Some local APIs don't require keys
    model = env.get_llm_model()
    base64_image = base64.b64encode(photo_bytes).decode("utf-8")

    # Construct full URL (handle base_url with/without trailing slash)
    url = base_url.rstrip("/") + "/chat/completions"

    async with httpx.AsyncClient(timeout=60.0) as client:  # Longer timeout for local inference
        try:
            response = await client.post(
                url,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": EXTRACTION_PROMPT},
                                {
                                    "type": "image_url",
                                    "image_url": {"url": f"data:image/jpeg;base64,{base64_image}"},
                                },
                            ],
                        }
                    ],
                    "max_tokens": 500,
                    "temperature": 0.1,
                },
            )
            response.raise_for_status()
            result = response.json()

            # Extract the JSON from the response
            content = result["choices"][0]["message"]["content"]
            extracted_data = _parse_llm_response(content)

            logger.info("OpenAI-compatible extraction successful: %d fields extracted", len(extracted_data))
            return _enrich_extraction_result(extracted_data)

        except httpx.HTTPStatusError as e:
            logger.error("Local LLM API error: %s - %s", e.response.status_code, e.response.text)
            raise ValueError(f"Local LLM API error: {e.response.status_code}") from e
        except Exception as e:
            logger.error("Local LLM extraction failed: %s", e)
            raise


def _parse_llm_response(content: str) -> dict:
    """Parse LLM response content to extract JSON.

    Handles cases where LLM returns JSON wrapped in markdown code blocks.

    Args:
        content: Raw LLM response content

    Returns:
        dict: Parsed extraction data

    Raises:
        ValueError: If JSON parsing fails

    """
    # Try to find JSON in the response
    # Handle markdown code blocks: ```json\n{...}\n```
    content = content.strip()

    if content.startswith("```"):
        # Extract JSON from code block
        lines = content.split("\n")
        content = "\n".join(lines[1:-1])  # Remove first and last lines (``` markers)

    try:
        return json.loads(content)
    except json.JSONDecodeError as e:
        logger.error("Failed to parse LLM response as JSON: %s", content[:200])
        raise ValueError(f"LLM returned invalid JSON: {e!s}") from e


def _enrich_extraction_result(data: dict) -> dict:
    """Enrich extraction result with metadata.

    Args:
        data: Raw extracted data from LLM

    Returns:
        dict: Enriched extraction result

    """
    # Add timestamp
    data["extraction_timestamp"] = datetime.now(timezone.utc).isoformat()

    # Ensure confidence dict exists
    if "confidence" not in data:
        data["confidence"] = {}

    # Add default confidence scores if missing
    for field in ["vendor", "material", "diameter", "color"]:
        if field in data and field not in data["confidence"]:
            data["confidence"][field] = 0.8  # Default confidence

    return data
