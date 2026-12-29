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

  it('forbids invalid BaseModal variants and unsupported padding values in registered modals', () => {
    const variantViolations: string[] = [];
    const paddingViolations: string[] = [];
    const allowedVariants = new Set(['modern', 'retro']);
    const allowedPaddings = new Set(['raw', 'standard', 'compact']);

    for (const relPath of modalPaths) {
      const absPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(absPath, 'utf8');
      const match = source.match(/<BaseModal\b[\s\S]*?>/);
      if (!match) continue;
      const tag = match[0];

      const variantMatch = tag.match(/(?<!:)\bvariant="([^"]+)"/);
      if (variantMatch && variantMatch[1] && !allowedVariants.has(variantMatch[1])) {
        variantViolations.push(`${relPath}: variant="${variantMatch[1]}"`);
      }

      const paddingMatch = tag.match(/(?<!:)\bpadding="([^"]+)"/);
      if (paddingMatch && paddingMatch[1] && !allowedPaddings.has(paddingMatch[1])) {
        paddingViolations.push(`${relPath}: padding="${paddingMatch[1]}"`);
      }
    }

    expect(variantViolations).toEqual([]);
    expect(paddingViolations).toEqual([]);
  });

  it('enforces unified ₱ currency symbol across src/components (no ₽ Russian Ruble)', () => {
    const violations: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.name.endsWith('.vue')) continue;
        const content = fs.readFileSync(full, 'utf8');
        if (content.includes('\u20BD')) {
          violations.push(path.relative(process.cwd(), full).replace(/\\/g, '/'));
        }
      }
    };
    walk(path.resolve(process.cwd(), 'src/components'));
    expect(violations).toEqual([]);
  });

  it('forbids static header-background overrides on registered modals so BaseModal shell stays unified', () => {
    const violations: string[] = [];

    for (const relPath of modalPaths) {
      const absPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(absPath, 'utf8');
      if (/(?<!:)\bheader-background="[^"]*"/.test(source)) {
        violations.push(relPath);
      }
    }

    expect(violations).toEqual([]);
  });

  it('forbids raw SCSS variables inside inline style attributes across src/components', () => {
    const parkedAllowlist = new Set([
      'src/components/admin/debug/DebugTrainerBattleLauncher.vue',
      'src/components/admin/debug/DebugTrainerMetaCard.vue',
      'src/components/adventure/AdventureCheatPanel.vue',
      'src/components/adventure/AdventureEventModal.vue',
      'src/components/adventure/AdventureManualSidebar.vue',
      'src/components/battle/BattleInfoCardLevelRow.vue'
    ]);
    const violations: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.name.endsWith('.vue')) continue;
        const rel = path.relative(process.cwd(), full).replace(/\\/g, '/');
        if (parkedAllowlist.has(rel)) continue;
        const content = fs.readFileSync(full, 'utf8');
        if (/style="[^"]*\$[a-zA-Z0-9_-]+/.test(content)) {
          violations.push(rel);
        }
      }
    };
    walk(path.resolve(process.cwd(), 'src/components'));
    expect(violations).toEqual([]);
  });
});
