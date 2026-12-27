// Builds the Android app (android/) with the tools Android Studio installs: no Gradle, no downloads, no packages.
//   node scripts/apk.js             dist/Benchroom-<version>.apk, signed with your release key
//   node scripts/apk.js --unsigned  only checks that it builds
// The first signed build makes the key (keytool asks you for a password) and every build asks for it to sign.
// Keep the key file and its password: without them an installed app can never be updated.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const sdk = process.env.ANDROID_HOME || join(homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const jdk = process.env.JAVA_HOME || 'C:\\Program Files\\Android\\Android Studio\\jbr';
const newest = dir => readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
const tools = join(sdk, 'build-tools', newest(join(sdk, 'build-tools')));
const platform = join(sdk, 'platforms', newest(join(sdk, 'platforms')), 'android.jar');
const java = name => join(jdk, 'bin', win ? `${name}.exe` : name);
const tool = name => join(tools, win ? `${name}.exe` : name);
const run = (file, args, more) => execFileSync(file, args, { stdio: 'inherit', ...more });
// d8 and apksigner are .bat files on Windows; their jars are run directly, so nothing goes through a shell
const jar = (name, main, args) => run(java('java'), main ? ['-cp', join(tools, 'lib', name), main, ...args] : ['-jar', join(tools, 'lib', name), ...args]);

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const code = String(version.split('.').reduce((n, part) => n * 100 + Number(part), 0));
const app = join(root, 'android');
const out = join(root, 'dist', 'android');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'classes'), { recursive: true });

console.log(`Building Benchroom ${version} for Android…`);
run(tool('aapt2'), ['compile', '--dir', join(app, 'res'), '-o', join(out, 'res.zip')]);
run(tool('aapt2'), ['link', '-o', join(out, 'unaligned.apk'), '-I', platform, '--manifest', join(app, 'AndroidManifest.xml'),
  '--min-sdk-version', '26', '--target-sdk-version', '36', '--version-code', code, '--version-name', version, join(out, 'res.zip')]);
run(java('javac'), ['-nowarn', '--release', '11', '-classpath', platform, '-d', join(out, 'classes'), join(app, 'src', 'app', 'benchroom', 'twa', 'Launcher.java')]);
const classes = join(out, 'classes', 'app', 'benchroom', 'twa');
jar('d8.jar', 'com.android.tools.r8.D8', ['--release', '--min-api', '26', '--lib', platform, '--output', out, ...readdirSync(classes).map(f => join(classes, f))]);
run(java('jar'), ['--update', '--file', join(out, 'unaligned.apk'), '-C', out, 'classes.dex']);
const aligned = join(out, 'unsigned.apk');
run(tool('zipalign'), ['-f', '4', join(out, 'unaligned.apk'), aligned]);

if (process.argv.includes('--unsigned')) {
  console.log(`Built, not signed: ${aligned}`);
} else {
  const key = process.env.BENCHROOM_KEY || join(homedir(), '.android', 'benchroom-release.p12');
  if (!existsSync(key)) {
    console.log(`\nMaking your release key, ${key}.\nChoose a password (6 characters or more) and keep it somewhere safe.\n`);
    mkdirSync(dirname(key), { recursive: true });
    run(java('keytool'), ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-alias', 'benchroom', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Benchroom']);
  }
  const apk = join(root, 'dist', `Benchroom-${version}.apk`);
  console.log('\nSigning. Type your key password:');
  jar('apksigner.jar', null, ['sign', '--ks', key, '--ks-key-alias', 'benchroom', '--out', apk, aligned]);

  // the site names the app, so the browser shows it without an address bar (the certificate's fingerprint is public)
  const certs = execFileSync(java('java'), ['-jar', join(tools, 'lib', 'apksigner.jar'), 'verify', '--print-certs', apk], { encoding: 'utf8' });
  const print = certs.match(/certificate SHA-256 digest: ([0-9a-f]{64})/i)[1].toUpperCase().match(/../g).join(':');
  const links = join(root, 'web', '.well-known', 'assetlinks.json');
  mkdirSync(dirname(links), { recursive: true });
  writeFileSync(links, JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'app.benchroom.twa', sha256_cert_fingerprints: [print] } }], null, 2) + '\n');
  console.log(`\nDone: ${apk}\nPush web/.well-known/assetlinks.json so the app opens without an address bar.`);
}
