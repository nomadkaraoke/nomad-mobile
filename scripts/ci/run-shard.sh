#!/usr/bin/env bash
# CI (.github/workflows/e2e.yml): one Maestro shard on the runner's simulator / emulator, after
# scripts/ci/setup-stacks.sh up. Installs the dev client, then runs scripts/e2e-local.sh with the shard's flows,
# writing JUnit reports and Maestro's debug output (screenshots, command logs) to OUT_DIR.
#
#   scripts/ci/run-shard.sh ios|android APP_PATH FLOWS OUT_DIR
#     APP_PATH  NomadKaraoke.app (iOS) or app-debug.apk (Android); FLOWS  comma-separated flow names
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# LANE: this job's ports (scripts/e2e-lane.sh; e2e-local.sh reads the same), e.g. the default launcher URL's Metro.
GEN_DIR="$ROOT/../karaoke-gen" DECIDE_DIR="$ROOT/../karaoke-decide"
# shellcheck source=../e2e-lane.sh
source "$ROOT/scripts/e2e-lane.sh"
export LANE
platform="$1"; app="$2"; flows="$3"; out="$4"
# A self-hosted runner keeps its workspace between jobs and actions/checkout only cleans the checkouts: start from an
# empty report dir, or a shard that fails before Maestro uploads the previous job's reports (an iOS shard once
# shipped the lane's earlier Android JUnit, so the iOS summary counted Android flows).
rm -rf "$out"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
# Maestro's XCTest driver install on a fresh lane simulator, under load, outran its default startup timeout.
export MAESTRO_DRIVER_STARTUP_TIMEOUT="${MAESTRO_DRIVER_STARTUP_TIMEOUT:-240000}"
export CI=true E2E_WARM_BUNDLE=1 E2E_LAUNCH_TIMEOUT="${E2E_LAUNCH_TIMEOUT:-240000}"
export MAESTRO_TEST_ARGS="--format junit --output $out/junit-{run}.xml --debug-output $out/debug-{run} --flatten-debug-output"

if [[ "$platform" == ios ]]; then
  # The flows are tuned on iOS 26 (sheet / accessibility quirks, CLAUDE.md § Tonight gotchas): use an iOS 26 device when
  # the machine has the runtime (the spare MacBook Pro also has iOS 27), else the newest. IOS_RUNTIME overrides (e.g. 27-0).
  # One simulator per lane: "iPhone 17 Pro" on lane 0, "iPhone 17 Pro lane N" beside it.
  model="iPhone 17 Pro"
  suffix=""; if (( LANE > 0 )); then suffix=" lane $LANE"; fi   # (a bare `(( … ))` that is false exits under set -e)
  name="${IOS_DEVICE:-$model$suffix}"
  runtimes="$(xcrun simctl list runtimes available | grep -oE 'com\.apple\.CoreSimulator\.SimRuntime\.iOS-[0-9-]+')"
  runtime="$(grep -E "iOS-${IOS_RUNTIME:-26-}" <<<"$runtimes" | tail -1 || true)"
  [[ -n "$runtime" ]] || runtime="$(tail -1 <<<"$runtimes")"
  udid="$(xcrun simctl list devices available -j | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const d = (JSON.parse(s).devices[process.argv[1]] ?? []).find((x) => x.name === process.argv[2]);
      console.log(d ? d.udid : "");
    });' "$runtime" "$name")"
  if [[ -z "$udid" ]]; then
    udid="$(xcrun simctl create "$name" "com.apple.CoreSimulator.SimDeviceType.${model// /-}" "$runtime")"
  fi
  echo "Simulator: $name on ${runtime##*.} ($udid)"
  # Room for the simulator first (scripts/ci/mem-gate.sh), unless it is already booted.
  if [[ "${RUNNER_ENVIRONMENT:-}" == self-hosted ]] && ! xcrun simctl list devices booted | grep -q "$udid"; then
    "$ROOT/scripts/ci/mem-gate.sh" 4000
  fi
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" -b >/dev/null
  # A fresh simulator's dev launcher has no last-opened server and its discovery never finds Metro on CI ("Searching
  # for development servers…"), so the flows' launch.yaml waited for a server row forever. Without a last server the
  # launcher opens DEV_CLIENT_DEFAULT_LAUNCHER_URL (expo-dev-launcher; simulators count as network-permitted): set it
  # in a copy of the app (the cached build stays as is).
  patched="$(mktemp -d)/$(basename "$app")"
  cp -R "$app" "$patched"
  /usr/libexec/PlistBuddy -c "Delete :DEV_CLIENT_DEFAULT_LAUNCHER_URL" "$patched/Info.plist" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :DEV_CLIENT_DEFAULT_LAUNCHER_URL string http://127.0.0.1:$METRO_PORT" "$patched/Info.plist"
  # The edit breaks the ad-hoc signature; re-sign the same way (the simulator reads entitlements, e.g. keychain access,
  # from the binary itself, so --sign - keeps them).
  codesign --force --sign - --timestamp=none "$patched" >/dev/null
  xcrun simctl install "$udid" "$patched"
  export IOS_DEVICE="$udid" E2E_POINT_DEV_CLIENT=1
else
  # The lane's own emulator (scripts/e2e-lane.sh): a self-hosted machine runs one per lane.
  export ANDROID_SERIAL
  if command -v timeout >/dev/null; then
    timeout 300 adb -s "$ANDROID_SERIAL" wait-for-device || { echo "no adb device $ANDROID_SERIAL within 300 s" >&2; exit 1; }
  else adb -s "$ANDROID_SERIAL" wait-for-device; fi
  adb -s "$ANDROID_SERIAL" install -r -g "$app" >/dev/null
  # e2e-local.sh's Android guard: reconnect / re-reverse always; on the self-hosted lanes (our own emulator,
  # scripts/ci/android-emulator.sh) also reboot a dead emulator and reinstall the app. Its events go in the report dir.
  export E2E_APP_APK="$(cd "$(dirname "$app")" && pwd)/$(basename "$app")" E2E_GUARD_LOG="$out/android-guard.log"
  if [[ "${RUNNER_ENVIRONMENT:-}" == self-hosted ]]; then export E2E_EMULATOR_RESTART=1; fi
fi

# Screen tours (dispatch input `screens`, scripts/ci/tour-plan.mjs): FLOWS is "screen:<tour>:<locale>,...". A tour that
# fails keeps the shots it took and the next one still runs. Shots are collected into $out/tours/<platform>/<tour>/<locale>/,
# shrunk to JPEG where sips exists; Maestro's debug output stays only for tours that failed.
if [[ "$flows" == screen:* ]]; then
  status=0
  cd "$ROOT"
  marker="$(mktemp)"
  for item in ${flows//,/ }; do
    IFS=: read -r _ tour locale <<<"$item"
    dest="$out/tours/$platform/$tour/$locale"
    mkdir -p "$dest"
    touch "$marker"
    echo "::group::$tour ($locale)"
    tour_status=0
    "$ROOT/scripts/e2e-local.sh" --platform "$platform" --locale "$locale" --screen "$tour" || tour_status=$?
    # A dead lane emulator isn't the tour's fault: boot it again and run the tour once more.
    if [[ "$tour_status" != 0 && "$platform" == android && "${RUNNER_ENVIRONMENT:-}" == self-hosted ]] &&
      ! adb -s "$ANDROID_SERIAL" shell true >/dev/null 2>&1; then
      echo "Lane emulator gone during $tour: booting it again"
      "$ROOT/scripts/ci/android-emulator.sh" stop
      if "$ROOT/scripts/ci/android-emulator.sh" start; then
        adb -s "$ANDROID_SERIAL" install -r -g "$app" >/dev/null
        rm -rf "$out"/debug-*
        tour_status=0
        "$ROOT/scripts/e2e-local.sh" --platform "$platform" --locale "$locale" --screen "$tour" || tour_status=$?
      fi
    fi
    echo "::endgroup::"
    # With --debug-output Maestro writes takeScreenshot's files under the debug dir, not the path the flow names.
    while IFS= read -r shot; do
      name="$(basename "$shot" .png)"
      if command -v sips >/dev/null; then
        sips -Z 1400 -s format jpeg -s formatOptions 70 "$shot" --out "$dest/$name.jpg" >/dev/null || cp "$shot" "$dest/"
      else cp "$shot" "$dest/"; fi
    done < <(find "$out" docs/screenshots docs/store/screenshots -type f -name '*.png' -newer "$marker" \
      \( -path '*/takeScreenshot/*' -o -path 'docs/*' \))
    echo "$platform $tour $locale exit=$tour_status shots=$(find "$dest" -type f | wc -l | tr -d ' ')" | tee -a "$out/tours/summary.txt"
    if [[ "$tour_status" == 0 ]]; then rm -rf "$out"/debug-*
    else
      status=1
      mkdir -p "$out/failed/$tour-$locale"
      mv "$out"/debug-* "$out/failed/$tour-$locale/" 2>/dev/null || true
    fi
  done
  rm -f "$marker"
  exit "$status"
fi

status=0
"$ROOT/scripts/e2e-local.sh" --platform "$platform" --flows "$flows" || status=$?
# Before a retry on a self-hosted lane: the emulator may have died with the run (android-emulator.sh ensure).
ensure_device() { [[ -z "${E2E_EMULATOR_RESTART:-}" ]] || "$ROOT/scripts/ci/android-emulator.sh" ensure "$app" || true; }
# One retry of the failed flows (CI runners are slower than a Mac, so timing-sensitive flows can flake). The retry's
# reports are junit-retry-<n>.xml; scripts/ci/e2e-report.mjs counts a flow that passed on retry as flaky, not failed,
# and the shard passes when every failed flow passed on retry.
if [[ "$status" != 0 && "${E2E_RETRY:-1}" == 1 ]]; then
  failed="$(node -e '
    const fs = require("fs"), dir = process.argv[1];
    const names = new Set();
    for (const f of fs.readdirSync(dir).filter((x) => /^junit-\d+\.xml$/.test(x))) {
      const xml = fs.readFileSync(`${dir}/${f}`, "utf8");
      for (const m of xml.matchAll(/<testcase\b[^>]*?name="([^"]+)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g))
        if (/status="(ERROR|FAILURE)"/.test(m[0]) || /<(failure|error)\b/.test(m[3] || "")) names.add(m[1]);
    }
    console.log([...names].join(","));' "$out")"
  # The offline group (tags offline-warmup / force-offline: discover-6a leaves the picks 6b reads, and the Metro restart
  # happens once per run) only works as a whole: retry all of this shard's group flows when one failed.
  group=""
  for f in ${flows//,/ }; do
    grep -qE '^\s*-\s*(force-offline|offline-warmup)\s*$' "$ROOT/maestro/flows/$f.yaml" 2>/dev/null && group+="${group:+,}$f"
  done
  if [[ -n "$group" ]] && grep -qE "(^|,)(${group//,/|})(,|$)" <<<"$failed"; then
    for f in ${group//,/ }; do [[ ",$failed," == *",$f,"* ]] || failed+=",$f"; done
  fi
  if [[ -n "$failed" ]]; then
    echo "Retrying the failed flows once: $failed"
    ensure_device
    status=0
    MAESTRO_TEST_ARGS="--format junit --output $out/junit-retry-{run}.xml --debug-output $out/debug-retry-{run} --flatten-debug-output" \
      "$ROOT/scripts/e2e-local.sh" --platform "$platform" --flows "$failed" || status=$?
  fi
  # A second retry only for flows whose retry died of the device, not of the app: the adb transport dropped
  # ("device offline" / "not found", Maestro's DeviceServerDied or "Unknown error"). Those say nothing about the app,
  # and on a loaded lane a retry could land on the next drop (tonight-2, 2026-10-31). The report still shows them.
  if [[ "$status" != 0 ]]; then
    infra="$(node -e '
      const fs = require("fs"), dir = process.argv[1], names = new Set();
      const infra = /device offline|device .{0,60}not found|DeviceServerDied|Unknown error|UNAVAILABLE/;
      for (const f of fs.readdirSync(dir).filter((x) => /^junit-retry-\d+\.xml$/.test(x))) {
        const xml = fs.readFileSync(`${dir}/${f}`, "utf8");
        for (const m of xml.matchAll(/<testcase\b[^>]*?name="([^"]+)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g))
          if (/<(failure|error)\b/.test(m[3] || "") && infra.test(m[3] || "")) names.add(m[1]);
      }
      console.log([...names].join(","));' "$out")"
    if [[ -n "$infra" ]]; then
      echo "Retrying flows that failed on the device, not the app, once more: $infra"
      ensure_device
      MAESTRO_TEST_ARGS="--format junit --output $out/junit-retry2-{run}.xml --debug-output $out/debug-retry2-{run} --flatten-debug-output" \
        "$ROOT/scripts/e2e-local.sh" --platform "$platform" --flows "$infra" && {
          # Passed now: the shard passes if nothing else failed in the first retry.
          rest="$(node -e '
            const fs = require("fs"), dir = process.argv[1], bad = new Set(), ok = new Set(process.argv[2].split(","));
            for (const f of fs.readdirSync(dir).filter((x) => /^junit-retry-\d+\.xml$/.test(x)))
              for (const m of fs.readFileSync(`${dir}/${f}`, "utf8").matchAll(/<testcase\b[^>]*?name="([^"]+)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g))
                if (/<(failure|error)\b/.test(m[3] || "") && !ok.has(m[1])) bad.add(m[1]);
            console.log([...bad].join(","));' "$out" "$infra")"
          [[ -n "$rest" ]] || status=0
        }
    fi
  fi
fi
# Simulator / emulator screenshots of where the last flow stopped, for a failed shard.
if [[ "$status" != 0 ]]; then
  if [[ "$platform" == ios ]]; then xcrun simctl io "$IOS_DEVICE" screenshot "$out/final.png" >/dev/null 2>&1 || true
  else adb -s "$ANDROID_SERIAL" exec-out screencap -p >"$out/final.png" 2>/dev/null || true; fi
fi
exit "$status"
