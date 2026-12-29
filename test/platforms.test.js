import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pack } from '../src/pack.js';

function project(t, names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepack-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of names) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), 'x');
  }
  return dir;
}
const packed = (dir, platforms, options) =>
  pack({ target: '.', cwd: dir, platforms, ...options }).files.map((f) => f.path).sort();

test('native Android app', (t) => {
  const wanted = [
    'app/build.gradle.kts', 'app/proguard-rules.pro', 'app/src/main/AndroidManifest.xml',
    'app/src/main/cpp/CMakeLists.txt', 'app/src/main/cpp/a.cpp',
    'app/src/main/java/com/x/ios/B.java', 'app/src/main/java/com/x/web/A.kt',
    'app/src/main/res/drawable/button.xml', 'app/src/main/res/layout/main.xml',
    'gradle.properties', 'gradle/libs.versions.toml',
  ];
  const dir = project(t, [
    ...wanted, 'README.md', 'gradlew', 'gradlew.bat', 'local.properties', 'app/google-services.json',
    'app/src/main/res/drawable/ic_home.xml', 'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    'app/build/x.java', 'app/.cxx/a.json',
  ]);
  assert.deepEqual(packed(dir, ['android']), wanted.sort());
  assert.deepEqual(packed(dir, ['android'], { only: ['java'] }), ['app/src/main/java/com/x/ios/B.java']);
});

test('native iOS app', (t) => {
  const wanted = [
    'App/App.swift', 'App/App.entitlements', 'App/Base.lproj/Main.storyboard', 'App/Info.plist',
    'App/Old.m', 'App/en.lproj/Localizable.strings', 'Package.swift', 'Podfile',
  ];
  const dir = project(t, [
    ...wanted, 'README.md', 'Pods/A/A.swift', 'App/Assets.xcassets/Contents.json',
    'App.xcodeproj/project.pbxproj', 'App.xcodeproj/a.plist', 'GoogleService-Info.plist', 'Podfile.lock',
  ]);
  assert.deepEqual(packed(dir, ['ios']), wanted.sort());
});

test('Flutter and React Native: shared code plus one platform', (t) => {
  const dir = project(t, [
    'pubspec.yaml', 'lib/main.dart', 'lib/web/a.dart', 'src/B.tsx', 'src/B.ios.tsx', 'src/B.android.tsx',
    'android/app/M.kt', 'ios/Runner/A.swift', 'ios/Runner/A.h', 'windows/runner/m.cpp', 'web/index.html',
  ]);
  const shared = ['lib/main.dart', 'lib/web/a.dart', 'pubspec.yaml', 'src/B.tsx'];
  const android = ['android/app/M.kt', 'src/B.android.tsx'];
  const ios = ['ios/Runner/A.h', 'ios/Runner/A.swift', 'src/B.ios.tsx'];
  assert.deepEqual(packed(dir, ['android']), [...shared, ...android].sort());
  assert.deepEqual(packed(dir, ['ios']), [...shared, ...ios].sort());
  assert.deepEqual(packed(dir, ['android', 'ios']), [...shared, ...android, ...ios].sort());
});

test('Kotlin Multiplatform', (t) => {
  const dir = project(t, [
    'shared/src/commonMain/kotlin/A.kt', 'shared/src/androidMain/kotlin/B.kt',
    'shared/src/iosMain/kotlin/C.kt', 'androidApp/D.kt', 'iosApp/E.swift', 'iosApp/F.h',
  ]);
  assert.deepEqual(packed(dir, ['android']),
    ['androidApp/D.kt', 'shared/src/androidMain/kotlin/B.kt', 'shared/src/commonMain/kotlin/A.kt']);
  assert.deepEqual(packed(dir, ['ios']),
    ['iosApp/E.swift', 'iosApp/F.h', 'shared/src/commonMain/kotlin/A.kt', 'shared/src/iosMain/kotlin/C.kt']);
});

test('apps made with other tools', (t) => {
  const files = [
    'A.cs', 'A.fs', 'A.xaml', 'a.gd', 'a.go', 'a.hx', 'a.kv', 'a.lua', 'a.pas', 'a.py', 'a.qml', 'a.rs',
    'a.vue', 'buildozer.spec',
  ];
  const dir = project(t, [...files, 'notes.md', 'run.sh']);
  assert.deepEqual(packed(dir, ['android']), files);
  assert.deepEqual(packed(dir, ['ios']), files);
});

test('every option works with one dash', (t) => {
  const dir = project(t, ['a.js', 'b.ts']);
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const args = ['-only', 'js', '-output=o.txt', '-max-size', '5', '-keep-blank-lines', '-no-tree', '-no-copy', '-nocom'];
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'o.txt'), 'utf8'), '//a.js\nx\n');
});

test('command line spellings', (t) => {
  const dir = project(t, ['a.java', 'b.m']);
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const run = (flag) => {
    const result = spawnSync(process.execPath, [cli, flag, '--no-tree', '--no-copy'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return fs.readFileSync(path.join(dir, 'codepack.txt'), 'utf8');
  };
  for (const flag of ['-android', '--android', '-andriod', '--andriod']) assert.equal(run(flag), '//a.java\nx\n');
  for (const flag of ['-ios', '--ios']) assert.equal(run(flag), '//b.m\nx\n');
});
