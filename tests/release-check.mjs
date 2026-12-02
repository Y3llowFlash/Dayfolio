// Read-only, anonymous release checks. Run with Node 22+.
// node tests/release-check.mjs [https://dayfolio.web.app | http://127.0.0.1:5000]
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const project = 'dayfolio-ad355';
const appId = '1:496922899389:web:c870972cc675b85ff598d4';
const base = new URL(process.argv[2] || 'https://dayfolio.web.app');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
const production = ['https://dayfolio.web.app', 'https://dayfolio.firebaseapp.com'].includes(base.origin);
const preview = /^https:\/\/dayfolio--phase-2e-[a-z0-9-]+\.web\.app$/.test(base.origin);
assert((production || preview || (local && base.protocol === 'http:')) && base.href === base.origin + '/',
  'Choose the Dayfolio production origin or an HTTP loopback origin without a path, credentials or query.');

const redirects = new Set([301, 302, 303, 307, 308]);
async function get(path) {
  let url = new URL(path, base);
  for (let i = 0; i <= 4; i++) {
    assert.equal(url.origin, base.origin, 'Unexpected cross-origin resource or redirect');
    const res = await fetch(url, {redirect:'manual', credentials:'omit', signal:AbortSignal.timeout(20000)});
    if (!redirects.has(res.status)) return {res, path:url.pathname};
    const location = res.headers.get('location');
    assert(location, 'Redirect missing Location for ' + url.pathname);
    await res.body?.cancel();
    url = new URL(location, url);
  }
  throw Error('Too many redirects');
}

const resources = new Map();
function record(ref, parent) {
  if (ref.startsWith('data:') || ref.startsWith('#')) return;
  const url = new URL(ref, new URL(parent, base));
  assert.equal(url.origin, base.origin, 'Unexpected external page resource');
  assert(url.pathname.startsWith('/assets/'), 'Unexpected public asset location: ' + url.pathname);
  resources.set(url.pathname, null);
}
function headerChecks(res, path) {
  const csp = res.headers.get('content-security-policy') || '';
  const directive = key => csp.split(';').map(v=>v.trim().split(/\s+/)).find(([name])=>name === key)?.slice(1);
  assert.deepEqual(directive('frame-ancestors'), ["'none'"], path + ' must block framing');
  assert.deepEqual(directive('object-src'), ["'none'"], path + ' must disable embedded objects');
  assert.deepEqual(new Set(directive('script-src')), new Set(preview ? ["'self'"] : ["'self'", 'https://apis.google.com', 'https://www.gstatic.com']),
    path + ' must limit scripts to the expected hosts');
  if (preview) {
    assert.deepEqual(directive('connect-src'), ["'none'"], 'The design preview must not connect to cloud accounts');
    assert.match(res.headers.get('x-robots-tag') || '', /\bnoindex\b/i);
  }
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', path + ' referrer policy');
  assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups', path + ' sign-in popup policy');
  assert.equal(res.headers.get('x-frame-options')?.toLowerCase(), 'deny', path + ' must deny framing');
  assert.equal(res.headers.get('x-content-type-options')?.toLowerCase(), 'nosniff', path + ' must disable MIME sniffing');
  assert(directive('default-src')?.includes("'self'"), path + ' lacks a same-origin CSP default');
  assert.match(res.headers.get('cache-control') || '', /\b(?:no-store|no-cache|max-age=0)\b/i, path + ' HTML needs revalidation');
}

const pages = new Map();
for (const path of ['/', '/app/', '/demo/', '/privacy/']) {
  const {res, path:resolved} = await get(path);
  assert.equal(res.status, 200, path);
  assert.equal(resolved, path, 'Unexpected destination for ' + path);
  assert.match(res.headers.get('content-type') || '', /^text\/html\b/i);
  headerChecks(res, path);
  const html = await res.text();
  assert.match(html, /<title>[^<]*Dayfolio[^<]*<\/title>/i);
  for (const tag of html.match(/<(?:link|script|img|source)\b[^>]*>/gi) || []) {
    const ref = tag.match(/\b(?:src|href)=["']([^"']+)["']/i);
    if (ref) record(ref[1], path);
  }
  if (path !== '/') {
    const short = await get(path.slice(0, -1));
    assert.equal(short.path, path, 'Alias must redirect to the canonical trailing slash: ' + path);
    assert.equal(short.res.status, 200, 'Extensionless route failed: ' + path);
    assert.equal(await short.res.text(), html, 'Extensionless route produced different content: ' + path);
  }
  pages.set(path, html);
}

const landing = pages.get('/');
for (const route of ['/app/', '/demo/', '/privacy/']) assert(landing.includes('href="' + route + '"'), 'Landing link missing ' + route);
assert.match(pages.get('/privacy/'), /<h1>Privacy<\/h1>/);
const account = pages.get('/app/');
if (preview) {
  assert.match(account, /<h1>Design preview<\/h1>/);
  assert.doesNotMatch(account, /<script\b/i);
  const {res} = await get('/assets/start.js');
  assert.equal(res.status, 404, 'The preview must exclude the account bundle');
  await res.body?.cancel();
} else {
  assert.match(account, /data-mode="account"/);
  assert.match(account, /<[^>]*\bid="dayfolio-planner"[^>]*\bhidden\b[^>]*>/);
  assert.match(account, /id="dayfolio-account"/);
  assert.match(account, /src="\/assets\/start\.js"/);
}
const demo = pages.get('/demo/');
assert.match(demo, /data-mode="demo"/);
assert.match(demo, /src="\/assets\/demo\.js"/);
assert.doesNotMatch(demo, /src="[^"]*(?:start|account|firebase[^"/]*|standalone-examples)\.js"/i);

for (const path of resources.keys()) {
  const {res} = await get(path);
  assert.equal(res.status, 200, 'Missing asset ' + path);
  const type = res.headers.get('content-type') || '';
  const expected = path.endsWith('.css') ? /text\/css/i : path.endsWith('.js') ? /javascript/i :
    path.endsWith('.woff2') ? /font\/woff2|application\/(?:font-woff2?|octet-stream)/i : /image\//i;
  assert.match(type, expected, 'Unexpected MIME type for ' + path);
  assert.match(res.headers.get('cache-control') || '', /\bno-cache\b/i, 'Unversioned asset needs revalidation: ' + path);
  if (path.endsWith('.css') || path.endsWith('.js')) {
    const source = await res.text();
    assert(source.length > 0, 'Empty asset ' + path);
    assert.doesNotMatch(source, /Mathgician|Prepare the next FE lesson|standalone-examples\.js/i, 'Legacy example in ' + path);
    if (path.endsWith('.css')) {
      for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) record(match[1], path);
    }
  } else assert((await res.arrayBuffer()).byteLength > 0, 'Empty asset ' + path);
}
for (const font of ['newsreader-latin', 'ibm-plex-sans-latin'])
  assert(resources.has('/assets/fonts/' + font + '.woff2'), 'Missing bundled font ' + font);

for (const path of ['/assets/standalone-examples.js','/standalone-examples.js','/Dayfolio.html','/firebase.json','/firestore.rules','/web/account.mjs']) {
  const {res} = await get(path);
  assert.equal(res.status, 404, 'Source or portable artifact is publicly served at ' + path);
  await res.body?.cancel();
}

if (production) {
  const {res} = await get('/__/firebase/init.json');
  assert.equal(res.status, 200, 'Firebase configuration unavailable');
  const config = await res.json();
  assert(config.projectId === project && config.appId === appId &&
    config.authDomain === project + '.firebaseapp.com', 'Firebase project, auth domain or app does not match Dayfolio');

  // This exact document is freshly named for this check. Never list documents,
  // read a user-supplied identifier, use credentials or perform a write.
  const path = 'https://firestore.googleapis.com/v1/projects/' + project +
    '/databases/(default)/documents/workspaces/release-check-' + randomUUID();
  const denied = await fetch(path, {redirect:'error', credentials:'omit', signal:AbortSignal.timeout(20000)});
  assert.equal(denied.status, 403, 'Anonymous synthetic workspace lookup must be denied');
  const error = (await denied.json()).error;
  assert(error?.status === 'PERMISSION_DENIED' && /insufficient permissions/i.test(error.message || ''),
    'Expected a Firestore rules denial for the anonymous synthetic document');
}
console.log('Verified four pages, route aliases, response headers, public assets, fonts and source exclusions.' +
  (preview ? ' Verified guest-only design preview and blocked cloud connections.' : production ? ' Verified Dayfolio Firebase configuration and anonymous Firestore denial.' : ' Local mode skipped production Firebase checks.'));
