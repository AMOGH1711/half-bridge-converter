#!/usr/bin/env node
/* Package the macOS app for Apple Silicon and Intel with @electron/packager, re-sign it ad hoc and zip it.
   This runs on Linux or Windows too, where electron-builder refuses macOS targets. On a Mac you can use
   `npm run dist:mac` instead (electron-builder, which also makes a .dmg and can sign with a Developer ID).

   Usage:  node scripts/build-mac.mjs [arm64,x64]
   Needs rcodesign (https://github.com/indygreg/apple-platform-rs) on PATH or in RCODESIGN, unless on a Mac,
   where the system codesign is used. */
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const electronVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
const archs = (process.argv[2] || 'arm64,x64').split(',');
const out = path.join(ROOT, 'dist', 'mac');
const NAME = pkg.productName;
const LABEL = { arm64: 'Apple Silicon', x64: 'Intel' };

const paths = await packager({
  dir: ROOT, out, overwrite: true, platform: 'darwin', arch: archs, electronVersion,
  name: NAME, executableName: NAME, appVersion: pkg.version, buildVersion: pkg.version,
  appBundleId: pkg.build.appId, appCategoryType: pkg.build.mac.category, appCopyright: pkg.build.copyright,
  icon: path.join(ROOT, 'build', 'icon.icns'), asar: true, darwinDarkModeSupport: true, prune: true,
  ignore: [/^\/(src|scripts|test|dist|build|tools)(\/|$)/, /^\/node_modules(\/|$)/, /^\/[^/]+\.md$/, /^\/\.[^/]+/],
  extendInfo: {
    CFBundleDocumentTypes: [{
      CFBundleTypeName: `${NAME} project`, CFBundleTypeRole: 'Editor', LSHandlerRank: 'Owner',
      LSItemContentTypes: ['com.hbsim.project'], CFBundleTypeIconFile: 'electron.icns',
    }],
    UTExportedTypeDeclarations: [{
      UTTypeIdentifier: 'com.hbsim.project', UTTypeDescription: `${NAME} project`,
      UTTypeConformsTo: ['public.json', 'public.data'], UTTypeIconFile: 'electron.icns',
      UTTypeTagSpecification: { 'public.filename-extension': ['hbsim'] },
    }],
  },
});

for (const dir of paths) {
  const arch = archs.find((a) => dir.endsWith(`-${a}`));
  const app = path.join(dir, `${NAME}.app`);
  if (process.platform === 'darwin') {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  } else {
    execFileSync(process.env.RCODESIGN || 'rcodesign', ['sign', app], { stdio: ['ignore', 'ignore', 'inherit'] });
  }
  const zip = path.join(ROOT, 'dist', `${NAME} ${pkg.version} macOS ${LABEL[arch] || arch}.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync('zip', ['-r', '-y', '-9', '-q', zip, `${NAME}.app`], { cwd: dir, stdio: 'inherit' });
  console.log(`${path.basename(zip)}: ${(fs.statSync(zip).size / 1e6).toFixed(1)} MB`);
}
