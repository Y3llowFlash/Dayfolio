// Build an offline file with its fonts and code embedded. No packages required.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] || 'Dayfolio.html');
const read = name => readFile(resolve(root, name), 'utf8');
async function asset(name, mime) {
  const bytes = await readFile(resolve(root, name));
  return 'data:' + mime + ';base64,' + bytes.toString('base64');
}
let html = await read('index.html');
for (const name of ['base.css','sections.css','today.css','plan.css','focus.css','motion.css']) {
  let css = await read(name);
  for (const match of [...css.matchAll(/url\("(assets\/fonts\/[^"]+)"\)/g)]) {
    css = css.replace(match[0], 'url("' + await asset(match[1], 'font/woff2') + '")');
  }
  html = html.replace('<link rel="stylesheet" href="' + name + '">', () => '<style>\n' + css + '\n</style>');
}
for (const name of ['engine.js','recurrence.js','data.js','sections.js','projects.js','today.js','plan.js','focus.js','motion.js','standalone-examples.js','app.js']) {
  let js = await read(name);
  html = html.replace('<script src="' + name + '"></script>', () => '<script>\n' + js.replace(/<\/script\b/gi, '<\\/script') + '\n</script>');
}
const licenses = await Promise.all(['Newsreader-OFL.txt', 'IBMPlexSans-OFL.txt'].map(name => read('assets/fonts/' + name)));
html = html.replace('</body>', () => '<script type="text/plain" id="font-licenses">\n' + licenses.join('\n\n') + '\n</script>\n</body>');
await mkdir(dirname(out), { recursive:true });
await writeFile(out, html);
console.log('Built ' + out);
