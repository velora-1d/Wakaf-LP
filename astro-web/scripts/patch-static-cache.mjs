import fs from 'node:fs';
import path from 'node:path';

const entryPath = path.resolve(process.cwd(), 'dist/server/entry.mjs');
if (!fs.existsSync(entryPath)) {
  console.log('[patch-static-cache] dist/server/entry.mjs not found, skipping.');
  process.exit(0);
}

const src = fs.readFileSync(entryPath, 'utf8');
const target = 'if (normalizedPathname.startsWith(`/${app.manifest.assetsDir}/`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");';
const replacement = 'if (normalizedPathname.startsWith(`/${app.manifest.assetsDir}/`) || normalizedPathname.startsWith("/assets/") || normalizedPathname.startsWith("/fonts/") || normalizedPathname.startsWith("/gambar-bahan/") || normalizedPathname === "/footer-bg.webp" || normalizedPathname === "/favicon.webp" || normalizedPathname === "/apple-touch-icon.png" || normalizedPathname === "/logo-gvf-3d.png") res.setHeader("Cache-Control", "public, max-age=31536000, immutable");';

if (src.includes(replacement)) {
  console.log('[patch-static-cache] already patched.');
  process.exit(0);
}

if (!src.includes(target)) {
  console.warn('[patch-static-cache] target line not found in dist/server/entry.mjs — skipping.');
  process.exit(0);
}

fs.writeFileSync(entryPath, src.replace(target, replacement), 'utf8');
console.log('[patch-static-cache] enabled 1-year immutable Cache-Control for /assets/, /fonts/, /footer-bg.webp, /favicon.webp.');
