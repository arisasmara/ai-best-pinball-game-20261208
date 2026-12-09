// Komodo Nights — entry program for make.fun's best pinball game bounty.
// One job: copy game/ and screenshots/ into the output folder and write
// /output/dossier.json with buildDossier from vendor/makefun-game.ts.
//
// CRITICAL: the grader rejects any output path whose name starts with '.'
// (a .gitkeep or .DS_Store copied into /output fails run_completes). The
// copy helper below is recursive and skips every file and directory whose
// name starts with a dot. Never use a blind cpSync here.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

class DossierError extends Error {}

// Copy a tree, skipping every file or directory whose name starts with '.'.
// Directories are created as needed; files are copied byte for byte.
function copyTreeSkipDotfiles(from, to) {
  const st = statSync(from);
  if (st.isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      copyTreeSkipDotfiles(join(from, entry.name), join(to, entry.name));
    }
  } else if (st.isFile()) {
    cpSync(from, to);
  }
  // Symlinks and anything else are deliberately not copied.
}

function main() {
  const gameDir = join(root, 'game');
  const shotsDir = join(root, 'screenshots');
  if (!existsSync(gameDir)) {
    throw new DossierError('game/ is missing from the repository');
  }
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new DossierError('game/index.html is missing');
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  copyTreeSkipDotfiles(gameDir, join(outDir, 'game'));
  if (existsSync(shotsDir)) {
    copyTreeSkipDotfiles(shotsDir, join(outDir, 'screenshots'));
  }

  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
}

try {
  main();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`DossierError: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
