// make.fun entrypoint.
// Node 22 can run TypeScript directly via type-stripping (`node main.ts`),
// so this file uses only erasable type syntax — no enums, no namespaces,
// no `import =`. Runtime imports stay plain ESM JavaScript specifiers.

import { readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, sep, posix, resolve } from 'node:path';

interface DossierFile {
  path: string;
  bytes: number;
}

interface Dossier {
  schema: string;
  title: string;
  entrypoint: string;
  generated_at: string;
  file_count: number;
  total_bytes: number;
  files: DossierFile[];
}

const GAME_DIR = 'game';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || 'out';
const TITLE = 'Starlane Drift';

// Directories that never belong in a shipped dossier.
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'out', '.cache']);

// Normalize a path to forward slashes so the dossier is portable across OSes.
function toPosix(p: string): string {
  return p.split(sep).join(posix.sep);
}

// Files that are never part of the authored game.
function isIgnoredFile(name: string): boolean {
  return name.endsWith('.bak') || name.endsWith('.swp') || name.endsWith('.log');
}

// Recursively collect every regular file under `dir`, sorted by path.
async function walk(dir: string, root: string): Promise<DossierFile[]> {
  const found: DossierFile[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || isIgnoredFile(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      found.push(...(await walk(full, root)));
    } else if (entry.isFile()) {
      // stat() can race with a concurrent delete; treat a missing file as absent.
      try {
        const info = await stat(full);
        found.push({ path: toPosix(relative(root, full)), bytes: info.size });
      } catch {
        continue;
      }
    }
  }
  return found;
}

async function buildDossier(): Promise<Dossier> {
  const files = await walk(GAME_DIR, GAME_DIR);
  if (files.length === 0) {
    throw new Error(`no files found under ${resolve(GAME_DIR)}`);
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);

  // Prefer a conventional browser entrypoint if it exists.
  const entryCandidate = ['index.html', 'src/main.js'].find((p) =>
    files.some((f) => f.path === p),
  );

  return {
    schema: 'makefun/dossier/v1',
    title: TITLE,
    entrypoint: `${GAME_DIR}/${entryCandidate ?? 'index.html'}`,
    generated_at: new Date().toISOString(),
    file_count: files.length,
    total_bytes: totalBytes,
    files,
  };
}

async function main(): Promise<void> {
  const dossier = await buildDossier();
  await mkdir(OUTPUT_DIR, { recursive: true });
  const outPath = join(OUTPUT_DIR, 'dossier.json');
  await writeFile(outPath, JSON.stringify(dossier, null, 2) + '\n', 'utf8');
  console.log(outPath);
}

main().catch((err: unknown) => {
  console.error('dossier build failed:', err);
  process.exitCode = 1;
});
