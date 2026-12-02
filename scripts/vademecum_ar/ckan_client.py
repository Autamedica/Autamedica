"""Cliente CKAN de solo lectura con HTTPS estricto desde el primer request y anti-SSRF."""

from __future__ import annotations

from dataclasses import dataclass
import json
import math
import random
import time
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urljoin, urlparse, urlunparse
from urllib.request import (
    HTTPRedirectHandler,
    HTTPSHandler,
    ProxyHandler,
    Request,
    build_opener,
)

from .config import (
    ALLOWED_PAMI_HOST,
    ALLOWED_SCHEMES,
    BACKOFF_BASE_SECONDS,
    CKAN_API_BASE_URL,
    DEFAULT_TIMEOUT_SECONDS,
    DEFAULT_USER_AGENT,
    MAX_DOWNLOAD_BYTES,
    MAX_REDIRECT_HOPS,
    MAX_TRANSIENT_RETRIES,
)


class PamiIngestionError(RuntimeError):
    """Error controlado durante consulta CKAN, validacion o descarga efimera."""


class TransientFetchError(PamiIngestionError):
    """Error transitorio (HTTP 429/5xx o red) elegible para reintento acotado."""


@dataclass(frozen=True)
class HttpDownloadResult:
    """Resultado de una peticion HTTPS con trazabilidad de cabeceras."""

    requested_url: str
    final_url: str
    status_code: int
    headers: dict[str, str]
    body_bytes: bytes


def validate_timeout_seconds(timeout_seconds: float) -> float:
    """Valida que timeout_seconds sea finito y estrictamente mayor a 0."""
    if isinstance(timeout_seconds, bool) or not isinstance(timeout_seconds, (int, float)):
        raise PamiIngestionError(f"Timeout invalido: {timeout_seconds!r}")
    val = float(timeout_seconds)
    if not math.isfinite(val) or val <= 0.0:
        raise PamiIngestionError(
            f"Timeout invalido ({timeout_seconds!r}): debe ser un numero finito > 0"
        )
    return val


def normalize_pami_https_url(url: str) -> str:
    """Normaliza http://datos.pami.org.ar/... a https://... o exige HTTPS estricto en host oficial."""
    if not isinstance(url, str) or not url.strip():
        raise PamiIngestionError("URL vacia o invalida")
    raw = url.strip()
    parsed = urlparse(raw)
    scheme = (parsed.scheme or "").lower()
    if parsed.username is not None or parsed.password is not None:
        raise PamiIngestionError("URL con userinfo rechazada por politica de seguridad")
    host = (parsed.hostname or "").lower()
    if host != ALLOWED_PAMI_HOST:
        raise PamiIngestionError(
            f"Host no autorizado: {host!r}; se exige exactamente {ALLOWED_PAMI_HOST}"
        )
    if parsed.port is not None:
        allowed_port = 80 if scheme == "http" else 443
        if scheme not in {"http", "https"} or parsed.port != allowed_port:
            raise PamiIngestionError(
                f"Puerto no autorizado ({parsed.port}) para esquema {scheme!r}"
            )
    if scheme == "http":
        upgraded = parsed._replace(scheme="https", netloc=ALLOWED_PAMI_HOST)
        return urlunparse(upgraded)
    if scheme not in ALLOWED_SCHEMES:
        raise PamiIngestionError(f"Esquema de URL no permitido: {scheme!r}; se exige https")
    return parsed._replace(scheme="https", netloc=ALLOWED_PAMI_HOST).geturl()


def validate_pami_https_url(url: str) -> str:
    """Exige URL estrictamente HTTPS apuntando a datos.pami.org.ar sin userinfo ni puerto no estandar."""
    if not isinstance(url, str) or not url.strip():
        raise PamiIngestionError("URL vacia o invalida")
    parsed = urlparse(url.strip())
    scheme = (parsed.scheme or "").lower()
    if scheme not in ALLOWED_SCHEMES:
        raise PamiIngestionError(f"Esquema no permitido ({scheme!r}); se exige HTTPS estricto")
    if parsed.username is not None or parsed.password is not None:
        raise PamiIngestionError("URL con userinfo rechazada por politica de seguridad")
    if parsed.port is not None and parsed.port != 443:
        raise PamiIngestionError(
            f"Puerto no autorizado ({parsed.port}) para HTTPS; se exige 443 o ausente"
        )
    host = (parsed.hostname or "").lower()
    if host != ALLOWED_PAMI_HOST:
        raise PamiIngestionError(
            f"Host no autorizado: {host!r}; se exige exactamente {ALLOWED_PAMI_HOST}"
        )
    return parsed.geturl()


class SameHostStrictRedirectHandler(HTTPRedirectHandler):
    """Subclase de HTTPRedirectHandler que exige HTTPS y host exacto datos.pami.org.ar en cada salto."""

    max_redirections = MAX_REDIRECT_HOPS
    max_repeats = MAX_REDIRECT_HOPS

    def redirect_request(
        self,
        req: Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> Request | None:
        if code not in {301, 302, 303, 307, 308}:
            raise PamiIngestionError(f"Codigo de redireccion HTTP no soportado: {code}")

        location_hdr = headers.get("Location") if headers is not None else None
        raw_target = (str(location_hdr).strip() if location_hdr else str(newurl or "").strip())
        if not raw_target:
            raise PamiIngestionError(
                f"Redireccion HTTP {code} sin cabecera Location desde {req.full_url}"
            )

        visited: dict[str, int] = dict(getattr(req, "redirect_dict", {}))
        if len(visited) >= MAX_REDIRECT_HOPS:
            raise PamiIngestionError(
                f"Limite maximo de redirecciones ({MAX_REDIRECT_HOPS}) excedido desde {req.full_url}"
            )

        resolved_target = urljoin(req.full_url, raw_target)
        validated_target = validate_pami_https_url(resolved_target)

        new_headers = {
            k: v
            for k, v in req.header_items()
            if k.lower() not in {"content-length", "content-type"}
        }
        next_req = Request(
            validated_target,
            headers=new_headers,
            origin_req_host=req.origin_req_host,
            unverifiable=True,
            method="GET",
        )
        visited[validated_target] = visited.get(validated_target, 0) + 1
        next_req.redirect_dict = visited  # type: ignore[attr-defined]
        return next_req


def build_pami_opener():
    """Construye opener solo con HTTPSHandler (sin HTTPHandler) y SameHostStrictRedirectHandler."""
    return build_opener(ProxyHandler({}), HTTPSHandler(), SameHostStrictRedirectHandler())


def fetch_url_bytes(
    url: str,
    *,
    accept: str = "application/json",
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    user_agent: str = DEFAULT_USER_AGENT,
    max_retries: int = MAX_TRANSIENT_RETRIES,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
) -> HttpDownloadResult:
    """Normaliza a HTTPS inicial y descarga bytes en memoria con validacion estricta anti-SSRF."""
    valid_timeout = validate_timeout_seconds(timeout_seconds)
    normalized_url = normalize_pami_https_url(url)
    validated_url = validate_pami_https_url(normalized_url)
    attempt = 0

    while True:
        opener = build_pami_opener()
        req = Request(
            validated_url,
            headers={
                "User-Agent": user_agent,
                "Accept": accept,
            },
            method="GET",
        )
        try:
            with opener.open(req, timeout=valid_timeout) as resp:
                raw_headers = {k.lower(): v for k, v in resp.headers.items()}
                status_code = int(getattr(resp, "status", 200))
                final_url = validate_pami_https_url(resp.geturl() or validated_url)
                if status_code != 200:
                    raise PamiIngestionError(
                        f"Respuesta HTTP inesperada ({status_code}) en {final_url}; se exige 200"
                    )
                cl_hdr = raw_headers.get("content-length")
                if cl_hdr is not None and cl_hdr.strip() != "":
                    try:
                        declared = int(cl_hdr.strip())
                    except ValueError as exc:
                        raise PamiIngestionError(
                            f"Cabecera Content-Length invalida ({cl_hdr!r}) en {final_url}"
                        ) from exc
                    if declared > max_bytes:
                        raise PamiIngestionError(
                            f"Recurso excede limite de tamano ({declared} > {max_bytes} bytes) en {final_url}"
                        )
                body = resp.read(max_bytes + 1)
                if len(body) > max_bytes:
                    raise PamiIngestionError(
                        f"Cuerpo descargado excede limite maximo ({max_bytes} bytes) en {final_url}"
                    )
                return HttpDownloadResult(
                    requested_url=validated_url,
                    final_url=final_url,
                    status_code=status_code,
                    headers=raw_headers,
                    body_bytes=body,
                )
        except PamiIngestionError:
            raise
        except HTTPError as exc:
            status = int(exc.code)
            if status in {301, 302, 303, 307, 308}:
                raise PamiIngestionError(
                    f"Redireccion HTTP {status} no resuelta o invalida en {validated_url}"
                ) from exc
            if status == 429 or status >= 500:
                if attempt >= max_retries:
                    raise TransientFetchError(
                        f"Error transitorio HTTP {status} tras {attempt + 1} intento(s) en {validated_url}"
                    ) from exc
                sleep_s = BACKOFF_BASE_SECONDS * (2**attempt) + random.uniform(0.0, 0.25)
                time.sleep(sleep_s)
                attempt += 1
                continue
            raise PamiIngestionError(
                f"Error HTTP permanente {status} al solicitar {validated_url}"
            ) from exc
        except URLError as exc:
            if isinstance(exc.reason, PamiIngestionError):
                raise exc.reason
            if attempt >= max_retries:
                raise PamiIngestionError(
                    f"Fallo de red tras {attempt + 1} intento(s) en {validated_url}: {exc.reason}"
                ) from exc
            sleep_s = BACKOFF_BASE_SECONDS * (2**attempt) + random.uniform(0.0, 0.25)
            time.sleep(sleep_s)
            attempt += 1


def fetch_ckan_package_show(
    package_id: str,
    *,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    user_agent: str = DEFAULT_USER_AGENT,
) -> tuple[HttpDownloadResult, dict[str, Any]]:
    """Consulta package_show en CKAN sobre HTTPS y devuelve respuesta y payload JSON."""
    valid_timeout = validate_timeout_seconds(timeout_seconds)
    encoded_id = quote(package_id.strip(), safe="")
    endpoint_url = f"{CKAN_API_BASE_URL}/package_show?id={encoded_id}"
    http_res = fetch_url_bytes(
        endpoint_url,
        accept="application/json",
        timeout_seconds=valid_timeout,
        user_agent=user_agent,
    )
    try:
        payload = json.loads(http_res.body_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PamiIngestionError(
            f"Respuesta CKAN no es JSON UTF-8 valido para {package_id}: {exc}"
        ) from exc

    if not isinstance(payload, dict) or payload.get("success") is not True:
        raise PamiIngestionError(
            f"CKAN package_show devolvio success!=true para {package_id}"
        )
    result_obj = payload.get("result")
    if not isinstance(result_obj, dict):
        raise PamiIngestionError(
            f"CKAN package_show sin objeto result valido para {package_id}"
        )
    return http_res, result_obj
