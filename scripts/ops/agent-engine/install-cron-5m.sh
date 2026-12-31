#!/usr/bin/env bash
# Idempotent installer for the 5-minute agent engine self-heal cron entry (Issue #1483).
# Preserves all existing crontab entries (phone-guard, device-health, etc.).
# Supports --dry-run and --uninstall.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNNER="${AGENT_SELF_HEAL_RUNNER:-$SCRIPT_DIR/run-self-heal-5m.sh}"
MARKER="# autamedica-agent-engine-self-heal-5m"
CRON_SCHEDULE="${AGENT_SELF_HEAL_CRON_SCHEDULE:-*/5 * * * *}"
CRON_LINE="$CRON_SCHEDULE bash $RUNNER >/dev/null 2>&1 $MARKER"

MODE="install"
for arg in "$@"; do
  case "$arg" in
    --dry-run) MODE="dry-run" ;;
    --uninstall) MODE="uninstall" ;;
    *)
      printf 'Uso: %s [--dry-run | --uninstall]\n' "$0" >&2
      exit 2
      ;;
  esac
done

if [[ ! -f "$RUNNER" ]]; then
  printf 'Error: no se encontro el runner en %s\n' "$RUNNER" >&2
  exit 1
fi

current_crontab="$(crontab -l 2>/dev/null || true)"
filtered_crontab="$(printf '%s\n' "$current_crontab" | grep -vF "$MARKER" | sed '/^[[:space:]]*$/d' || true)"

if [[ "$MODE" == "uninstall" ]]; then
  if [[ -z "$filtered_crontab" ]]; then
    crontab -r 2>/dev/null || true
  else
    printf '%s\n' "$filtered_crontab" | crontab -
  fi
  printf 'Entrada cron de autorreparacion eliminada (si existia).\n'
  exit 0
fi

next_crontab="$CRON_LINE"
if [[ -n "$filtered_crontab" ]]; then
  next_crontab="$(printf '%s\n%s\n' "$filtered_crontab" "$CRON_LINE")"
fi

if [[ "$MODE" == "dry-run" ]]; then
  printf '[dry-run] Crontab resultante:\n%s\n' "$next_crontab"
  exit 0
fi

printf '%s\n' "$next_crontab" | crontab -
printf 'Cron cada 5 min instalado: %s\n' "$CRON_LINE"
