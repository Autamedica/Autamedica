"""Cursores opacos, versionados y autenticados para consultas keyset AR."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
from typing import Any, Mapping, Sequence


CURSOR_VERSION = 1
MIN_SIGNING_KEY_BYTES = 32
MAX_CURSOR_CHARS = 4096
_SORT_KEY_SIZE = 6


class CursorError(ValueError):
    """Cursor ausente, inválido, manipulado o incompatible con la consulta."""


def _require_signing_key(signing_key: bytes) -> bytes:
    if not isinstance(signing_key, bytes) or len(signing_key) < MIN_SIGNING_KEY_BYTES:
        raise CursorError("La clave de firma debe ser bytes aleatorios de al menos 32 bytes.")
    return signing_key


def _canonical_json(value: Any) -> bytes:
    try:
        return json.dumps(
            value,
            sort_keys=True,
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        ).encode("utf-8")
    except (TypeError, ValueError) as exc:
        raise CursorError("El contexto del cursor no es serializable de forma canónica.") from exc


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64decode(token: str) -> bytes:
    if not isinstance(token, str) or not token or len(token) > MAX_CURSOR_CHARS:
        raise CursorError("Formato o longitud de cursor inválidos.")
    try:
        return base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))
    except Exception as exc:
        raise CursorError("Base64 inválido en cursor.") from exc


def _scope_digest(scope_context: Mapping[str, Any]) -> str:
    return hashlib.sha256(_canonical_json(dict(scope_context))).hexdigest()


def _validate_sort_key(sort_key: Sequence[Any]) -> list[Any]:
    if not isinstance(sort_key, (list, tuple)) or len(sort_key) != _SORT_KEY_SIZE:
        raise CursorError("El cursor no contiene una clave keyset completa.")
    try:
        score = float(sort_key[0])
    except (TypeError, ValueError) as exc:
        raise CursorError("Score inválido en cursor.") from exc
    if not math.isfinite(score) or score > 0 or score < -1:
        raise CursorError("Score fuera de rango en cursor.")
    values: list[Any] = [score]
    for value in sort_key[1:]:
        if not isinstance(value, str) or len(value) > 512:
            raise CursorError("Componente textual inválido en cursor.")
        values.append(value)
    return values


def encode_keyset_cursor(
    *,
    direction: str,
    sort_key_tuple: Sequence[Any],
    scope_context: Mapping[str, Any],
    signing_key: bytes,
) -> str:
    """Codifica una posición y la vincula criptográficamente a filtros y query."""
    key = _require_signing_key(signing_key)
    if direction not in {"next", "prev"}:
        raise CursorError("Dirección de cursor no permitida.")
    payload = {
        "v": CURSOR_VERSION,
        "d": direction,
        "k": _validate_sort_key(sort_key_tuple),
        "s": _scope_digest(scope_context),
    }
    encoded = _b64encode(_canonical_json(payload))
    signature = hmac.new(key, encoded.encode("ascii"), hashlib.sha256).digest()
    token = encoded + "." + _b64encode(signature)
    if len(token) > MAX_CURSOR_CHARS:
        raise CursorError("El cursor generado excede el límite permitido.")
    return token


def decode_keyset_cursor(
    cursor: str,
    *,
    expected_scope_context: Mapping[str, Any],
    signing_key: bytes,
) -> dict[str, Any]:
    """Valida firma, versión, dirección, clave de orden y contexto de consulta."""
    key = _require_signing_key(signing_key)
    if not isinstance(cursor, str) or len(cursor) > MAX_CURSOR_CHARS:
        raise CursorError("Longitud de cursor inválida.")
    parts = cursor.split(".")
    if len(parts) != 2 or not all(parts):
        raise CursorError("Estructura de cursor inválida.")

    encoded, signature_text = parts
    try:
        encoded_bytes = encoded.encode("ascii", errors="strict")
    except UnicodeEncodeError as exc:
        raise CursorError("Caracteres no ASCII en cursor.") from exc
    supplied_signature = _b64decode(signature_text)
    expected_signature = hmac.new(key, encoded_bytes, hashlib.sha256).digest()
    if not hmac.compare_digest(supplied_signature, expected_signature):
        raise CursorError("Firma de cursor inválida o cursor manipulado.")

    raw_payload = _b64decode(encoded)
    if len(raw_payload) > 2048:
        raise CursorError("Payload de cursor demasiado grande.")
    try:
        payload = json.loads(raw_payload.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise CursorError("Payload JSON inválido en cursor.") from exc

    if not isinstance(payload, dict) or set(payload) != {"v", "d", "k", "s"}:
        raise CursorError("Estructura de payload no reconocida.")
    if type(payload["v"]) is not int or payload["v"] != CURSOR_VERSION:
        raise CursorError("Versión de cursor incompatible.")
    if not isinstance(payload["d"], str) or payload["d"] not in {"next", "prev"}:
        raise CursorError("Dirección de cursor inválida.")
    if not isinstance(payload["s"], str) or not hmac.compare_digest(
        payload["s"], _scope_digest(expected_scope_context)
    ):
        raise CursorError("El cursor pertenece a otra consulta o combinación de filtros.")

    return {
        "version": CURSOR_VERSION,
        "direction": payload["d"],
        "sort_key": _validate_sort_key(payload["k"]),
    }

\n