import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

const REGISTRIES_DIR = path.resolve(process.cwd(), 'src/logic/modals/registries');

const FULLSCREEN_NON_BASE_MODAL_ALLOWLIST = new Set([
  'src/components/auth/SessionConflictModal.vue',
  'src/components/breeding/HatchAnimationModal.vue',
  'src/components/evolution/EvolutionScene.vue'
]);

function collectRegisteredModalPaths(): string[] {
  const files = fs
    .readdirSync(REGISTRIES_DIR)
    .filter((name) => name.endsWith('.ts') && !name.includes('AGENTS'));
  const modalPaths = new Set<string>();
  const importRegex = /import\(['"]([^'"]+)['"]\)/g;

  for (const file of files) {
    const content = fs.readFileSync(path.join(REGISTRIES_DIR, file), 'utf8');
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(content)) !== null) {
      const rawPath = match[1];
      if (!rawPath) continue;
      modalPaths.add(rawPath.replace(/^@\//, 'src/'));
    }
  }

  return [...modalPaths].sort();
}

describe('Modal responsive architecture contract', () => {
  const modalPaths = collectRegisteredModalPaths();

  it('finds registered modals across all modal registries', () => {
    expect(modalPaths.length).toBeGreaterThanOrEqual(60);
  });

  it('enforces BaseModal adoption for every registered modal outside the fullscreen scene allowlist', () => {
    const violations: string[] = [];

    for (const relPath of modalPaths) {
      if (FULLSCREEN_NON_BASE_MODAL_ALLOWLIST.has(relPath)) continue;
      const absPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(absPath, 'utf8');
      if (!/<BaseModal\b/.test(source)) {
        violations.push(relPath);
      }
    }

    expect(violations).toEqual([]);
  });

  it('forbids legacy 100vw / 100vh units inside registered modals (must use dvw / dvh)', () => {
    const violations: string[] = [];

    for (const relPath of modalPaths) {
      const absPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(absPath, 'utf8');
      if (/\b100vw\b|\b100vh\b/.test(source)) {
        violations.push(relPath);
      }
    }

    expect(violations).toEqual([]);
  });

  it('forbids unguarded fixed widths >= 400px inside registered modals', () => {
    const violations: string[] = [];

    for (const relPath of modalPaths) {
      const absPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(absPath, 'utf8');
      if (/(?<!max-)width:\s*(?:[4-9]\d\d|\d{4,})px/.test(source)) {
        violations.push(relPath);
      }
    }

    expect(violations).toEqual([]);
  });
});
