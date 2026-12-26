#!/usr/bin/env bash
# Self-hosted runner (.github/workflows/e2e.yml): the lane's Android emulator, headless. Hosted Linux runners use
# reactivecircus/android-emulator-runner instead.
#
#   scripts/ci/android-emulator.sh start   # create AVD nomad_lane<LANE> if missing, boot it on the lane's port, wait
#   scripts/ci/android-emulator.sh stop    # `adb emu kill` that emulator, else kill its qemu process (never
#                                          # `adb kill-server`: other lanes and sessions share the adb server)
#   scripts/ci/android-emulator.sh alive   # exit 0 when the lane's emulator process is running
#   scripts/ci/android-emulator.sh ensure [APK]   # before a retry: wait for a reboot already in progress, boot the
#                                          # emulator if it isn't up, install APK if the app isn't there
#
# start waits for memory first (scripts/ci/mem-gate.sh: a boot while another lane's xcodebuild ran froze QEMU), bounds
# every wait (an unbounded `adb wait-for-device` hung two shards for 73 min) and retries a boot that doesn't finish once.
#
# AVD: Pixel 8, system-images;android-35;google_apis;arm64-v8a (the image the flows were written on), 4 cores, booted
# with 3 GB RAM (EMULATOR_RAM_MB; three lanes share 36 GB), ANR / crash dialogs hidden. Each lane is isolated from the
# others: its own netsimd and TMPDIR (see LANE_TMP) and a software GPU
# (EMULATOR_GPU; with -gpu host, headless emulators preempted each other's GL contexts).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
GEN_DIR="$ROOT/../karaoke-gen" DECIDE_DIR="$ROOT/../karaoke-decide"
# shellcheck source=../e2e-lane.sh
source "$ROOT/scripts/e2e-lane.sh"
SDK="${ANDROID_HOME:?ANDROID_HOME}"
AVD="nomad_lane$LANE"
IMAGE="system-images;android-35;google_apis;arm64-v8a"
# netsimd (the emulator's Bluetooth and Wi-Fi daemon) is found through $TMPDIR/netsim.ini, and the emulator reads that
# file whatever `--instance` its own daemon got. With a shared TMPDIR every lane booted after lane 0 attached its
# Bluetooth to lane 0's daemon, so lane 0 stopping aborted their qemu within 2 s (std::bad_function_call while
# PacketStreamerTransport reconnects): the 2026-12-19, 20, 23, 24 and 25 nightlies. One TMPDIR per lane keeps them apart.
LANE_TMP="${EMULATOR_TMP_ROOT:-/tmp}/nomad-emulator-lane$LANE"
START_PID="$LANE_TMP/start.pid"
APP_ID=com.nomadkaraoke.mobile
adb_() { "$SDK/platform-tools/adb" -s "$ANDROID_SERIAL" "$@"; }

# The lane's qemu process (adb can't stop an emulator whose transport is offline).
qemu_pid() { pgrep -f "qemu-system.*-avd $AVD( |$)" 2>/dev/null | head -1 || true; }
# -feature -WiFiPacketStream: with netsim's Wi-Fi stream on, one lane's emulator stopping aborted the other lanes' qemu
# in the same second (std::bad_function_call in a gRPC callback; crash reports 2026-11-05 00:40:25 and 00:53:25).
# Not a full fix: the same abort recurred with the flag on (2026-11-05 11:18:49 UTC, docs/TESTING.md § Lane health).
# The lane's own netsimd (-netsim-args --instance=LANE+1). After an emulator crash (SIGSEGV mid-shard, 2026-10-31) both
# reboots on that lane froze at once ("hanging thread 'QEMU2 CPU0 thread'"), the same symptom as the frozen boots of
# 2026-10-30: something the dead emulator left behind wedges the next boot. stop clears the lane's netsimd and the
# AVD's lock files; a failed boot prints what was still around (diagnose).
netsim_pids() { pgrep -f "netsim.*instance[= ]$((LANE + 1))( |$)" 2>/dev/null || true; }
diagnose() {
  echo "--- emulator $AVD diagnostics" >&2
  pgrep -fl "netsim|qemu-system" 2>/dev/null | cut -c1-220 >&2 || true
  ls -la "$HOME/.android/avd/$AVD.avd/"*.lock 2>/dev/null >&2 || echo "(no AVD lock files)" >&2
  vm_stat 2>/dev/null | head -6 >&2 || true
}
# AVD config keys, set (not appended: the older script appended a second hw.ramSize to the avdmanager default).
set_cfg() {
  local cfg="$HOME/.android/avd/$AVD.avd/config.ini" k="$1" v="$2"
  if grep -q "^$k=" "$cfg"; then sed -i '' -e "/^$k=/d" "$cfg" 2>/dev/null || sed -i -e "/^$k=/d" "$cfg"; fi
  echo "$k=$v" >>"$cfg"
}

boot() { # -> 0 when booted within BOOT_S
  local log="${EMULATOR_TMP_ROOT:-/tmp}/emulator-$AVD.log"
  # A reboot must not overwrite the log of the emulator that died (setup-stacks.sh logs puts both in the artifact).
  [[ ! -f "$log" ]] || mv -f "$log" "${log%.log}.prev.log"
  TMPDIR="$LANE_TMP/" nohup "$SDK/emulator/emulator" -avd "$AVD" -port "$EMULATOR_PORT" -no-window -no-audio -no-boot-anim \
    -no-snapshot -wipe-data -memory "${EMULATOR_RAM_MB:-3072}" -gpu "${EMULATOR_GPU:-swiftshader_indirect}" \
    -netsim-args "--instance=$((LANE + 1))" -feature -WiFiPacketStream -log-detailed >"$log" 2>&1 &
  # The launcher's own pid: qemu starts a moment after it, so "no qemu yet" isn't "exited".
  local launcher=$! deadline=$((SECONDS + ${BOOT_S:-300}))
  until [[ "$(adb_ get-state 2>/dev/null)" == device ]]; do
    if (( SECONDS >= deadline )) || { ! kill -0 "$launcher" 2>/dev/null && [[ -z "$(qemu_pid)" ]]; }; then
      echo "emulator $AVD: no adb device within ${BOOT_S:-300} s (or it exited)" >&2; tail -15 "$log" >&2; return 1
    fi
    sleep 3
  done
  until [[ "$(adb_ shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; do
    (( SECONDS < deadline )) || { echo "emulator $AVD didn't finish booting within ${BOOT_S:-300} s" >&2; tail -15 "$log" >&2; return 1; }
    sleep 3
  done
}

start() {
  mkdir -p "$LANE_TMP"
  # For `ensure`: a start already running. The Android guard's outlives the e2e-local.sh run that launched it.
  echo $$ >"$START_PID"
  trap 'rm -f "$START_PID"' EXIT
  if ! "$SDK/emulator/emulator" -list-avds | grep -qx "$AVD"; then
    echo no | "$SDK/cmdline-tools/latest/bin/avdmanager" create avd -n "$AVD" -k "$IMAGE" -d pixel_8 --force >/dev/null
  fi
  set_cfg hw.ramSize "${EMULATOR_RAM_MB:-3072}"; set_cfg hw.cpu.ncore 4; set_cfg disk.dataPartition.size 6G
  set_cfg hw.keyboard yes
  # A leftover emulator on this port from a cancelled job: stop it first.
  stop
  "$ROOT/scripts/ci/mem-gate.sh"
  local try
  for try in 1 2; do
    boot && break
    echo "emulator $AVD: boot attempt $try failed; killing it" >&2
    diagnose
    stop
    (( try == 2 )) && exit 1
    "$ROOT/scripts/ci/mem-gate.sh"
  done
  for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb_ shell settings put global "$k" 0; done
  # Three lanes' emulators at once are memory-tight: the Pixel Launcher could miss its ANR deadline right after boot
  # and its "isn't responding" dialog covered the app for a whole shard (19/20 flows failed at launch). Never show
  # ANR / crash dialogs, and let the launcher settle before the shard starts.
  adb_ shell settings put global hide_error_dialogs 1
  adb_ shell settings put secure anr_show_background 0
  local settle=$((SECONDS + 90))
  until adb_ shell dumpsys window 2>/dev/null | grep -q "mCurrentFocus=.*[Ll]auncher"; do
    (( SECONDS < settle )) || { echo "warning: the launcher didn't take focus within 90 s" >&2; break; }
    adb_ shell input keyevent KEYCODE_HOME >/dev/null 2>&1 || true
    sleep 3
  done
  adb_ shell input keyevent 82 >/dev/null 2>&1 || true
  echo "emulator $AVD up as $ANDROID_SERIAL"
}

stop() {
  adb_ emu kill >/dev/null 2>&1 || true
  local pid i
  for i in $(seq 1 10); do pid="$(qemu_pid)"; [[ -n "$pid" ]] || break; sleep 1; done
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true; sleep 3
    pid="$(qemu_pid)"; [[ -z "$pid" ]] || kill -9 "$pid" 2>/dev/null || true
  fi
  # This lane's netsimd and the AVD's locks (see netsim_pids): never another lane's.
  for pid in $(netsim_pids); do kill "$pid" 2>/dev/null || true; done
  sleep 1
  for pid in $(netsim_pids); do kill -9 "$pid" 2>/dev/null || true; done
  rm -f "$HOME/.android/avd/$AVD.avd/"*.lock 2>/dev/null || true
}

booted() { [[ -n "$(qemu_pid)" && "$(adb_ get-state 2>/dev/null)" == device && "$(adb_ shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; }

# An emulator that died near the end of a run left the retry without one: the guard that reboots it ends with its run
# (2026-12-19 and 20: "no adb device within 300 s"; 2026-12-24: the retry raced a half-booted one).
ensure() {
  local apk="${1:-}" deadline=$((SECONDS + ${ENSURE_WAIT_S:-900})) pid
  while pid="$(cat "$START_PID" 2>/dev/null)" && [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; do
    (( SECONDS < deadline )) || { echo "emulator $AVD: a start (pid $pid) is still running; going on" >&2; break; }
    sleep 1
  done
  # A dropped adb transport comes back within seconds; only an emulator that stays away is booted again.
  local i
  for i in $(seq 1 10); do booted && break; [[ -n "$(qemu_pid)" ]] || break; sleep 3; done
  if ! booted; then echo "emulator $AVD isn't up: booting it"; ( start ); fi
  if [[ -n "$apk" ]] && ! adb_ shell pm path "$APP_ID" 2>/dev/null | grep -q '^package:'; then adb_ install -r -g "$apk" >/dev/null; fi
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  alive) [[ -n "$(qemu_pid)" ]] ;;
  ensure) ensure "${2:-}" ;;
  *) sed -n '2,16p' "$0"; exit 2 ;;
esac
