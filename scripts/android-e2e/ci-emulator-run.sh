#!/usr/bin/env bash
# Runs inside the emulator (android-emulator-runner). Records the screen (MP4 segments),
# captures logcat (full + crash), runs the instrumented tests, samples perf and extracts
# crash / network errors. Everything lands in $OUT.
set -uo pipefail

OUT="${OUT:-$PWD/e2e-artifacts}"
PKG="com.autamedica.android"
mkdir -p "$OUT"

adb logcat -b all -c || true
adb logcat -v threadtime -b all >"$OUT/logcat_full.txt" 2>&1 &
LOGCAT_PID=$!
adb logcat -v threadtime -b crash >"$OUT/logcat_crash.txt" 2>&1 &
CRASH_PID=$!

# screenrecord is capped at 180 s per file: record in a loop of segments
(
  i=0
  while true; do
    seg=$(printf "%03d" "$i")
    adb shell screenrecord --time-limit 170 --bit-rate 4000000 "/sdcard/seg_$seg.mp4" || break
    i=$((i + 1))
  done
) &
REC_PID=$!

adb shell dumpsys gfxinfo "$PKG" reset >/dev/null 2>&1 || true

cd apps/android
./gradlew connectedDebugAndroidTest -PfirebasePerformanceInstrumentationEnabled=false --console=plain
TEST_RC=$?
cd - >/dev/null

# perf sample
{
  echo "== gfxinfo =="; adb shell dumpsys gfxinfo "$PKG" | grep -E "Total frames|Janky frames|50th|90th|95th|99th" || true
  echo "== meminfo =="; adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL|Java Heap|Native Heap" || true
} >"$OUT/perf.txt" 2>&1

# stop recording cleanly (SIGINT lets screenrecord finalize the mp4)
kill "$REC_PID" 2>/dev/null || true
adb shell pkill -2 screenrecord 2>/dev/null || true
sleep 3
adb pull /sdcard/ "$OUT/videos_raw" >/dev/null 2>&1 || true
mkdir -p "$OUT/videos"
find "$OUT/videos_raw" -name 'seg_*.mp4' -exec mv {} "$OUT/videos/" \; 2>/dev/null || true
rm -rf "$OUT/videos_raw"
if command -v ffmpeg >/dev/null 2>&1 && ls "$OUT"/videos/seg_*.mp4 >/dev/null 2>&1; then
  for f in "$OUT"/videos/seg_*.mp4; do echo "file '$f'"; done >"$OUT/videos/list.txt"
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$OUT/videos/list.txt" -c copy "$OUT/screen_recording.mp4" || true
fi

kill "$LOGCAT_PID" "$CRASH_PID" 2>/dev/null || true

# per-app log, crash/ANR and network error extraction
grep -E "$PKG|AndroidRuntime|FATAL EXCEPTION|ANR in" "$OUT/logcat_full.txt" >"$OUT/logcat_app.txt" || true
grep -E "FATAL EXCEPTION|ANR in" "$OUT/logcat_full.txt" >"$OUT/crashes.txt" || true
grep -Ei "HTTP/1\.[01] [45][0-9][0-9]|PostgrestRestException|UnknownHostException|SocketTimeoutException|SSLException" \
  "$OUT/logcat_full.txt" >"$OUT/network_errors.txt" || true

FATAL=$(wc -l <"$OUT/crashes.txt" | tr -d ' ')
{
  echo "# Android emulator E2E summary"
  echo "- instrumented tests exit code: $TEST_RC"
  echo "- FATAL/ANR lines: $FATAL"
  echo "- network error lines: $(wc -l <"$OUT/network_errors.txt" | tr -d ' ')"
} >"$OUT/summary.md"
cat "$OUT/summary.md"

if [ "$TEST_RC" -ne 0 ] || [ "$FATAL" -gt 0 ]; then exit 1; fi
exit 0
