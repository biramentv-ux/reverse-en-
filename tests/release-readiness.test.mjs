import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('signed Windows and iOS releases require protected manual approval and cannot silently fall back',async()=>{
  const [win,ios,mac,sign,pack]=await Promise.all([
    read('.github/workflows/windows-signed-release.yml'),
    read('.github/workflows/ios-signed-release.yml'),
    read('.github/workflows/macos-signed-release.yml'),
    read('apps/vector-dj/scripts/sign-windows-release.ps1'),
    read('apps/vector-dj/scripts/package-macos.mjs')
  ]);
  for(const src of [win,ios,mac]){
    assert.match(src,/workflow_dispatch/);
    assert.match(src,/environment: production-signing/);
    assert.match(src,/github.ref == 'refs\/heads\/main'/);
    assert.doesNotMatch(src,/pull_request:/);
  }
  assert.match(win,/VECTOR_SIGNING_PFX_BASE64/);
  assert.match(win,/Get-AuthenticodeSignature/);
  assert.match(sign,/verify-windows-package\.mjs/);
  assert.match(sign,/signtool sign \/sha1/);
  assert.match(sign,/signtool verify \/pa \/all/);
  assert.match(ios,/VECTOR_APPLE_DISTRIBUTION_P12_BASE64/);
  assert.match(ios,/CODE_SIGN_STYLE=Manual/);
  assert.match(ios,/codesign --verify/);
  assert.match(mac,/notarytool submit/);
  assert.match(mac,/stapler staple/);
  assert.match(mac,/Developer ID Application/);
  assert.match(pack,/platform:'darwin'/);
});
test('iOS project bundles exact offline studio assets via restricted scheme and denies native media permission',async()=>{
  const [swift,project,manifest,bundle,sim]=await Promise.all([
    read('apps/vector-dj/mobile/ios/VectorMobile/VectorMobileApp.swift'),
    read('apps/vector-dj/mobile/ios/VectorMobile.xcodeproj/project.pbxproj'),
    read('apps/vector-dj/mobile/ios/VectorMobile/Info.plist'),
    read('apps/vector-dj/scripts/build-ios-assets.mjs'),
    read('.github/workflows/ios-mobile.yml')
  ]);
  assert.match(swift,/WKURLSchemeHandler/);
  assert.match(swift,/url\.host == "app"/);
  assert.match(swift,/decisionHandler\(\.deny\)/);
  assert.doesNotMatch(swift,/evaluateJavaScript\(/);
  assert.match(project,/PBXResourcesBuildPhase/);
  assert.match(project,/www/);
  assert.match(manifest,/CFBundleIdentifier/);
  assert.match(bundle,/buildPages/);
  assert.match(bundle,/141/);
  assert.match(sim,/CODE_SIGNING_ALLOWED=NO/);
  assert.match(sim,/iOS Simulator/);
});
