// Runs after `astro build`, from apps/web: writes a .br and a .gz next to every text file in dist,
// so Caddy sends them as they are (`precompressed` in the Caddyfile) instead of compressing on
// each visit. Images and woff2 are already compressed.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const DIST = "dist";
const TEXT = new Set([".html", ".css", ".js", ".svg", ".xml", ".txt", ".json", ".webmanifest"]);
const MIN_BYTES = 500; // below this the saving isn't worth a second file

const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

async function compress(file) {
  const data = await readFile(file);
  if (data.length < MIN_BYTES) return null;
  const [br, gzipped] = await Promise.all([
    brotli(data, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
        [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    }),
    gz(data, { level: 9 }),
  ]);
  await Promise.all([writeFile(`${file}.br`, br), writeFile(`${file}.gz`, gzipped)]);
  return { raw: data.length, br: br.length, gz: gzipped.length };
}

const entries = await readdir(DIST, { recursive: true, withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile() && TEXT.has(extname(entry.name)))
  .map((entry) => join(entry.parentPath, entry.name));

const done = (await Promise.all(files.map(compress))).filter(Boolean);
const kb = (key) => `${(done.reduce((sum, sizes) => sum + sizes[key], 0) / 1024).toFixed(1)} KB`;
console.log(`compressed ${done.length} files: ${kb("raw")} -> ${kb("br")} br, ${kb("gz")} gzip`);
