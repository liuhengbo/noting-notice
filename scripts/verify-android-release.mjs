import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const [apk, previousApk] = process.argv.slice(2);
assert(apk, 'Usage: node scripts/verify-android-release.mjs <release.apk> [previous.apk]');
const androidHome = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
assert(androidHome, 'Set ANDROID_HOME to the Android SDK directory');
const tools = join(androidHome, 'build-tools', '37.0.0');
const config = JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).expo;
const packageVersion = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url)),
).version;
const fingerprint = process.env.REMINDER_SIGNER_SHA256?.trim().replaceAll(':', '').toLowerCase();
assert(
  /^[a-f\d]{64}$/.test(fingerprint ?? ''),
  'REMINDER_SIGNER_SHA256 must contain the release certificate fingerprint',
);
assert.equal(config.version, packageVersion, 'Expo and npm versions must agree');

function readApk(path) {
  const output = execFileSync(join(tools, 'apksigner'), ['verify', '--print-certs', path], {
    encoding: 'utf8',
  });
  assert(
    !/certificate DN:.*\bCN=Android Debug(?:[,/]|$)/im.test(output),
    'Android Debug signing certificate is not permitted',
  );
  const signers = new Set(
    [...output.matchAll(/certificate SHA-256 digest: ([a-f\d]{64})\s*$/gim)].map((match) =>
      match[1].toLowerCase(),
    ),
  );
  assert.deepEqual(
    [...signers],
    [fingerprint],
    'APK signer does not match the expected release certificate',
  );
  const badging = execFileSync(join(tools, 'aapt2'), ['dump', 'badging', path], {
    encoding: 'utf8',
  });
  const pkg = /^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m.exec(badging);
  assert(pkg, 'Cannot read APK package and version');
  return { packageId: pkg[1], versionCode: Number(pkg[2]), versionName: pkg[3], badging };
}

const release = readApk(apk);
assert.equal(release.packageId, config.android.package, 'Unexpected APK package name');
assert.equal(release.versionCode, config.android.versionCode, 'Unexpected APK versionCode');
assert.equal(release.versionName, config.version, 'Unexpected APK versionName');
assert(/^targetSdkVersion:'36'$/m.test(release.badging), 'Unexpected target SDK');
assert(!/android\.permission\.INTERNET/.test(release.badging), 'Release must run offline');
if (previousApk) {
  const previous = readApk(previousApk);
  assert.equal(release.packageId, previous.packageId, 'Package must stay stable across upgrades');
  assert(release.versionCode > previous.versionCode, 'Version code must increase across upgrades');
  console.log(`Verified upgrade metadata from versionCode ${previous.versionCode}`);
}
console.log(
  `Verified ${release.packageId} ${release.versionName} (versionCode ${release.versionCode})`,
);
