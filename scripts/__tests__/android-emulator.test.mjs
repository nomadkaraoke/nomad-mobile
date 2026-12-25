// node --test 'scripts/__tests__/*.test.mjs'  (CI: .github/workflows/ci.yml)
// scripts/ci/android-emulator.sh against a stub SDK: no emulator, adb or netsimd is started.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '../ci/android-emulator.sh');
const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** A fake SDK whose `emulator` logs its TMPDIR and stays up (as qemu-system… -avd NAME), and whose adb reports a booted
 *  device while $STATE/booted exists. No lane number a real machine uses. */
function sandbox(lane) {
  const root = mkdtempSync(join(tmpdir(), 'emu-test-'));
  dirs.push(root);
  const bin = (path, body) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `#!/bin/bash\n${body}\n`);
    chmodSync(path, 0o755);
  };
  const sdk = join(root, 'sdk');
  mkdirSync(join(root, `home/.android/avd/nomad_lane${lane}.avd`), { recursive: true });
  writeFileSync(join(root, `home/.android/avd/nomad_lane${lane}.avd/config.ini`), '');
  bin(join(sdk, 'emulator/emulator'), `
if [[ "$1" == -list-avds ]]; then echo nomad_lane${lane}; exit 0; fi
echo "TMPDIR=$TMPDIR args=$*" >>"${root}/emulator.log"
touch "${root}/booted"
exec -a "qemu-system-stub -avd nomad_lane${lane} " sleep 60`);
  bin(join(sdk, 'platform-tools/adb'), `
echo "$*" >>"${root}/adb.log"
[[ -f "${root}/booted" ]] || { [[ "$*" == *get-state* ]] && exit 1; }
case "$*" in
  *get-state*) echo device ;;
  *"emu kill"*) rm -f "${root}/booted"; pkill -f "qemu-system-stub -avd nomad_lane${lane} " ;;
  *sys.boot_completed*) echo 1 ;;
  *"dumpsys window"*) echo "mCurrentFocus=Launcher" ;;
  *"pm path"*) [[ -f "${root}/installed" ]] && echo package:/data/app.apk ;;
  *" install "*) touch "${root}/installed" ;;
esac
exit 0`);
  const env = {
    ...process.env, HOME: join(root, 'home'), ANDROID_HOME: sdk, LANE: String(lane), E2E_MIN_FREE_MB: '0',
    EMULATOR_TMP_ROOT: join(root, 'tmp'),
  };
  for (const k of ['ANDROID_SERIAL', 'EMULATOR_PORT', 'GEN_PORT', 'METRO_PORT']) delete env[k];
  return {
    root,
    env,
    run: (...args) => spawnSync('bash', [SCRIPT, ...args], { env, encoding: 'utf8', timeout: 60_000 }),
    read: (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : ''),
  };
}

test('each lane\'s emulator gets its own TMPDIR, where netsimd is discovered', () => {
  const seen = [8, 9].map((lane) => {
    const s = sandbox(lane);
    const started = s.run('start');
    assert.equal(started.status, 0, started.stderr);
    s.run('stop');
    return { root: s.root, tmp: /TMPDIR=(\S+)/.exec(s.read('emulator.log'))[1] };
  });
  assert.ok(/lane8\/?$/.test(seen[0].tmp), seen[0].tmp);
  assert.ok(/lane9\/?$/.test(seen[1].tmp), seen[1].tmp);
});

test('ensure leaves a healthy emulator with the app alone', () => {
  const s = sandbox(8);
  s.run('start');
  writeFileSync(join(s.root, 'installed'), '');
  const r = s.run('ensure', '/tmp/app.apk');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.read('emulator.log').trim().split('\n').length, 1);
  assert.doesNotMatch(s.read('adb.log'), / install /);
  s.run('stop');
});

test('ensure boots a dead emulator and installs the app again', () => {
  const s = sandbox(8);
  const r = s.run('ensure', '/tmp/app.apk');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.read('emulator.log').trim().split('\n').length, 1);
  assert.match(s.read('adb.log'), / install -r -g \/tmp\/app\.apk/);
  s.run('stop');
});

test('ensure waits for a reboot already in progress instead of starting a second emulator', () => {
  const s = sandbox(8);
  // The Android guard's `start`, orphaned by the end of its e2e-local.sh run.
  const other = spawn('bash', [SCRIPT, 'start'], { env: s.env, stdio: 'ignore' });
  const pidFile = join(s.root, 'tmp/nomad-emulator-lane8/start.pid');
  const until = Date.now() + 10_000;
  while (!existsSync(pidFile) && Date.now() < until) spawnSync('sleep', ['0.05']);
  assert.ok(existsSync(pidFile), 'start did not record its pid');
  const r = s.run('ensure', '/tmp/app.apk');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.read('emulator.log').trim().split('\n').length, 1, s.read('emulator.log'));
  assert.match(s.read('adb.log'), / install -r -g/);
  other.kill();
  s.run('stop');
});

test('a reboot keeps the log of the emulator that died', () => {
  const s = sandbox(8);
  s.run('start');
  writeFileSync(join(s.root, 'tmp/emulator-nomad_lane8.log'), 'last words');
  s.run('stop');
  s.run('ensure', '/tmp/app.apk');
  assert.equal(s.read('tmp/emulator-nomad_lane8.prev.log'), 'last words');
  s.run('stop');
});
