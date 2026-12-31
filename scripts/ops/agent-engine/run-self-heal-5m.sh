#!/usr/bin/env bash
# 5-minute self-healing runner for the 6-layer AutaMedica agent engine (Issue #1483).
# Idempotent, single-instance lock with orphan recovery, material-change-only output.
# Never prints or exports credential values.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENGINE_JS="${AGENT_SELF_HEAL_ENGINE:-$SCRIPT_DIR/self-heal-engine.mjs}"
TERMUX_HOME="${TERMUX_HOME:-/data/data/com.termux/files/home}"
STATE_DIR="${AGENT_SELF_HEAL_STATE_DIR:-$TERMUX_HOME/.local/state/autamedica-agent-engine}"
LOCK_DIR="$STATE_DIR/self-heal.lock"
LOG_FILE="$STATE_DIR/self-heal.log"
LAST_REPORT_FILE="$STATE_DIR/last-material-report.md"
NOTIFY_CMD="${AGENT_SELF_HEAL_NOTIFY_CMD:-}"
NODE_BIN="${NODE_BIN:-node}"

mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR" 2>/dev/null || true

rotate_log() {
  if [[ -f "$LOG_FILE" ]]; then
    local size
    size="$(stat -c%s "$LOG_FILE" 2>/dev/null || wc -c <"$LOG_FILE" 2>/dev/null || echo 0)"
    if [[ "$size" -gt 1048576 ]]; then
      mv -f "$LOG_FILE" "$LOG_FILE.1"
    fi
  fi
}

acquire_lock() {
  if mkdir "$LOCK_DIR" 2>/dev/null; then
    printf '%s\n' "$$" >"$LOCK_DIR/pid"
    return 0
  fi

  local old_pid
  old_pid="$(cat "$LOCK_DIR/pid" 2>/dev/null || true)"
  if [[ -n "$old_pid" ]] && kill -0 "$old_pid" 2>/dev/null; then
    if [[ -r "/proc/$old_pid/cmdline" ]] && tr '\0' ' ' <"/proc/$old_pid/cmdline" 2>/dev/null | grep -q 'run-self-heal-5m\.sh'; then
      return 1
    fi
  fi

  printf '%s lock huerfano pid=%s, reclamando\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "${old_pid:-sin-pid}" >>"$LOG_FILE"
  rm -f "$LOCK_DIR/pid" 2>/dev/null || true
  rmdir "$LOCK_DIR" 2>/dev/null || return 1
  mkdir "$LOCK_DIR" 2>/dev/null || return 1
  printf '%s\n' "$$" >"$LOCK_DIR/pid"
  return 0
}

cleanup_lock() {
  if [[ "$(cat "$LOCK_DIR/pid" 2>/dev/null || true)" == "$$" ]]; then
    rm -f "$LOCK_DIR/pid" 2>/dev/null || true
    rmdir "$LOCK_DIR" 2>/dev/null || true
  fi
}

rotate_log
acquire_lock || exit 0
trap cleanup_lock EXIT INT TERM

if [[ ! -f "$ENGINE_JS" ]]; then
  printf '%s error: no existe %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$ENGINE_JS" >>"$LOG_FILE"
  exit 1
fi

# Pass through explicit flags (e.g. --status, --force-report, --drill funnel-zombie)
if [[ "$#" -gt 0 ]]; then
  exec "$NODE_BIN" "$ENGINE_JS" "$@"
fi

report_md="$("$NODE_BIN" "$ENGINE_JS" --once --format markdown)"

# Material-change-only reporting: empty output means 0 material changes.
if [[ -n "$report_md" ]]; then
  umask 077
  printf '%s\n' "$report_md" >"$LAST_REPORT_FILE"
  {
    printf '=== %s ===\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    printf '%s\n' "$report_md"
  } >>"$LOG_FILE"

  if [[ -n "$NOTIFY_CMD" ]]; then
    printf '%s\n' "$report_md" | bash -lc "$NOTIFY_CMD" >>"$LOG_FILE" 2>&1 || true
  fi
fi
