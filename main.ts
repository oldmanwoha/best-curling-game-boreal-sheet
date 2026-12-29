// Boreal Sheet entry packager for make.fun (Node 22+, stdlib only).
// Copies game/ and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output) and writes
// the canonical dossier.json using the unmodified vendored makefun-game library.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const BOREAL_DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function syncDirectory(src: string, dest: string): void {
  if (existsSync(dest)) {
    rmSync(dest, { recursive: true, force: true });
  }
  mkdirSync(dest, { recursive: true });
  if (existsSync(src)) {
    cpSync(src, dest, { recursive: true });
  }
}

function packageBorealSheet(): void {
  mkdirSync(outputDir, { recursive: true });
  syncDirectory(join(repoRoot, 'game'), join(outputDir, 'game'));
  syncDirectory(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));

  try {
    const dossierBytes = buildDossier(outputDir, BOREAL_DOSSIER_CAPS);
    writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
  } catch (error) {
    if (error instanceof DossierError) {
      const limitLabel = error.limit ? ` [${error.limit}]` : '';
      console.error(`Boreal Sheet dossier build failed${limitLabel}: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

packageBorealSheet();
