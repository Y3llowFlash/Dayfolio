// Only the explicitly enumerated files below belong in Firebase Hosting.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const emulator = process.argv.includes('--emulator');
const preview = process.argv.includes('--preview');
if (preview && emulator) throw Error('Choose either the guest preview or the account emulator build.');
const testFirestorePort = emulator ? Number(process.env.DAYFOLIO_TEST_FIRESTORE_PORT || 8080) : 8080;
if (!Number.isInteger(testFirestorePort) || testFirestorePort < 1 || testFirestorePort > 65535) throw Error('Invalid test Firestore port');
const out = path.join(root, preview ? 'dist-preview' : emulator ? 'dist-emulator' : 'dist');
const assets = path.join(out, 'assets');
await rm(out, {recursive:true, force:true});
await mkdir(assets, {recursive:true});
const css = ['base','sections','today','plan','focus','motion'];
const scripts = ['engine','recurrence','data','sections','projects','today','plan','focus','motion','app'];
const read = file => readFile(path.join(root, file), 'utf8');
const copy = (file, dest) => cp(path.join(root, file), path.join(out, dest));
for (const name of css) {
  const style = (await read(name + '.css')).replaceAll('url("assets/fonts/', 'url("fonts/');
  await writeFile(path.join(assets, name + '.css'), style);
}
for (const name of scripts) await copy(name + '.js', 'assets/' + name + '.js');
await cp(path.join(root,'assets/fonts'), path.join(assets,'fonts'), {recursive:true});
await copy('web/account.css', 'assets/account.css');
if (!preview) await build({
  entryPoints:[path.join(root,'web/start.mjs')], outfile:path.join(assets,'start.js'),
  bundle:true, minify:true, format:'esm', platform:'browser', target:'es2022',
  external:['/assets/app.js'], define:{DAYFOLIO_EMULATOR:String(emulator), DAYFOLIO_TEST_FIRESTORE_PORT:String(testFirestorePort)},
  legalComments:'eof'
});

const template = (await read('index.html'))
  .replace(/<script src="standalone-examples\.js"><\/script>\s*/, '')
  .replace(/(href|src)="([a-z-]+\.(?:js|css))"/g, '$1="/assets/$2"');
const account = template
  .replace('<html lang="en"', '<html lang="en" data-mode="account"')
  .replace('<title>Dayfolio · Today</title>', '<title>Your workspace · Dayfolio</title>')
  .replace('</head>', '<link rel="stylesheet" href="/assets/account.css">\n</head>')
  .replace('<body>', '<body><div class="account-links"><a href="/">Dayfolio</a><a href="/privacy/">Privacy</a></div><section id="dayfolio-account" class="workspace-gate" aria-label="Your account"><p>Opening Dayfolio…</p></section><div id="dayfolio-planner" hidden>')
  .replace('<script src="/assets/engine.js">','</div><script src="/assets/engine.js">')
  .replace('<script src="/assets/app.js"></script>', '<script type="module" src="/assets/start.js"></script>');
await mkdir(path.join(out,'app'));
if (preview) await copy('web/preview.html','app/index.html');
else await writeFile(path.join(out,'app/index.html'), account);
await mkdir(path.join(out,'demo'));
await mkdir(path.join(out,'privacy'));
for (const name of ['demo.js','public.js','public.css']) {
  await copy('web/' + name, 'assets/' + name);
}
const demo = template
  .replace('<html lang="en"', '<html lang="en" data-mode="demo"' + (preview ? ' data-design-preview' : ''))
  .replace('<title>Dayfolio · Today</title>', '<title>Guest demo · Dayfolio</title>')
  .replace('</head>', '<link rel="stylesheet" href="/assets/public.css">\n</head>')
  .replace('<script src="/assets/app.js">','<script src="/assets/demo.js"></script>\n<script src="/assets/app.js">');
await writeFile(path.join(out,'demo/index.html'), demo);
if (preview) {
  const landing = (await read('web/landing.html')).replaceAll('Open your workspace','About this preview').replaceAll('Open workspace','About this preview');
  await writeFile(path.join(out,'index.html'), landing);
  // Preview-channel deploys use this Hosting-only config from the repository root.
  const {hosting} = JSON.parse(await read('firebase.json'));
  delete hosting.predeploy;
  hosting.public = 'dist-preview';
  const headers = hosting.headers[0].headers;
  const policy = headers.find(header => header.key === 'Content-Security-Policy');
  policy.value = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'none'; frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
  await writeFile(path.join(root,'.dayfolio-preview.json'), JSON.stringify({hosting},null,2));
} else await copy('web/landing.html', 'index.html');
await copy('web/privacy.html', 'privacy/index.html');
console.log('Built ' + path.basename(out) + (emulator ? ' for local emulator tests' : ' for Firebase Hosting'));
