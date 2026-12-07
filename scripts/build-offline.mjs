import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
const release = new URL('../release/', import.meta.url);
const readAsset = name => readFileSync(new URL(name, dist), 'utf8');
let html = readAsset('index.html');

// Inline the production entry as a module so it still runs after the root element is parsed.
const scriptTag = /<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/;
const cssTag = /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/;
const iconTag = /<link\b[^>]*\brel="icon"[^>]*\bhref="([^"]+)"[^>]*>/;
function assetFrom(tag) {
  const match = html.match(tag);
  if (!match) throw new Error(`Missing asset in dist/index.html: ${tag}`);
  return readAsset(match[1]);
}
const script = assetFrom(scriptTag).replace(/<\/script/gi, '<\\/script');
const css = assetFrom(cssTag);
const icon = Buffer.from(assetFrom(iconTag)).toString('base64');
const hash = createHash('sha256').update(script).digest('base64');
html = html
  .replace("script-src 'self'", `script-src 'sha256-${hash}'`)
  .replace(cssTag, () => `<style>${css}</style>`)
  .replace(iconTag, () => `<link rel="icon" href="data:image/svg+xml;base64,${icon}">`)
  .replace(scriptTag, () => `<script type="module">${script}</script>`);

mkdirSync(release, { recursive: true });
writeFileSync(new URL('diff-img.html', release), html);
console.log('release/diff-img.html');
