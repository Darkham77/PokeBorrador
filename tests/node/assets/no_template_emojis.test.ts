import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

const EMOJI_REGEX = /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;

/**
 * Emojis that already have dedicated FireRed/LeafGreen GBA icons in src/data/ui/uiIcons.ts.
 * No <span class="emoji">...</span> in src/components or src/views may regress to these.
 */
const COVERED_UI_EMOJIS: ReadonlySet<string> = new Set([
  '⚡',
  '⚠️',
  '⚠',
  '✨',
  '🌟',
  '⚔️',
  '⚔',
  '🎲',
  '🎒',
  '🏆',
  '🔒',
  '🚫',
  '🛑',
  '🔍',
  '❌',
  '👑',
  '🎣',
  '⛏️',
  '⛏',
  '🐣',
  '🥚',
  '🎁',
  '📜',
  '📍',
  '🗺️',
  '🗺',
  '🛡️',
  '🛡',
  '⏳',
  '⌛',
  '🔄',
  '📋',
  'ℹ️',
  'ℹ',
  '❓',
  '✅',
  '❄️',
  '❄',
  '🔥',
  '💧',
  '🌿',
  '🌱',
  '🧬',
  '🔔',
  '📅',
  '🗑️',
  '🗑',
  '⚙️',
  '⚙',
  '🛠️',
  '🛠',
  '🚀',
  '👥',
  '🏪',
  '🏠',
  '▶️',
  '▶',
  '🪙',
  '💰',
  '📖',
  '🚶',
  '🎯',
  '🔮',
  '🏛️',
  '🏛',
  '📥',
  '📦',
  '📺',
  '🧭',
  '💬',
  '💾',
  '⚖️',
  '⚖',
  '💀'
]);

/**
 * Ratchet ceiling for remaining unmigrated emojis inside Vue <template> blocks.
 * Lower this number whenever more components migrate to <PVIcon />.
 */
const MAX_REMAINING_TEMPLATE_EMOJIS = 181;

function walkVueFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkVueFiles(fullPath, out);
    } else if (entry.name.endsWith('.vue')) {
      out.push(fullPath);
    }
  }
  return out;
}

describe('Vue Template Emoji Regression Guard', () => {
  const roots = ['src/components', 'src/views'].map((rel) => path.resolve(process.cwd(), rel));
  const vueFiles = roots.flatMap((root) => (fs.existsSync(root) ? walkVueFiles(root) : []));

  it('forbids <span class="emoji"> using emojis already mapped to <PVIcon />', () => {
    const spanRe = /<span[^>]*\bclass="[^"]*\bemoji\b[^"]*"[^>]*>([^<]+)<\/span>/g;
    const violations: string[] = [];

    for (const file of vueFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const tplStart = content.indexOf('<template');
      const tplEnd = content.lastIndexOf('</template>');
      if (tplStart === -1 || tplEnd === -1) continue;

      const tpl = content.slice(tplStart, tplEnd + '</template>'.length);
      let match: RegExpExecArray | null;
      spanRe.lastIndex = 0;
      while ((match = spanRe.exec(tpl)) !== null) {
        const inner = (match[1] ?? '').trim();
        if (COVERED_UI_EMOJIS.has(inner)) {
          violations.push(
            `${path.relative(process.cwd(), file)}: <span class="emoji">${inner}</span>`
          );
        }
      }
    }

    expect(
      violations,
      `Found covered emojis inside <span class="emoji">. Use <PVIcon /> instead:\n${violations.join('\n')}`
    ).toEqual([]);
  });

  it('prevents remaining <template> emoji count from regressing above baseline', () => {
    let total = 0;
    for (const file of vueFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const match = content.match(/<template[\s\S]*<\/template>/);
      if (!match) continue;
      const found = match[0].match(EMOJI_REGEX);
      if (found) total += found.length;
    }

    expect(
      total,
      `Template emoji count (${total}) exceeded ratchet ceiling (${MAX_REMAINING_TEMPLATE_EMOJIS}). Use <PVIcon /> instead.`
    ).toBeLessThanOrEqual(MAX_REMAINING_TEMPLATE_EMOJIS);
  });
});
