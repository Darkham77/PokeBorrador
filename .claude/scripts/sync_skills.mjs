/**
 * .claude/scripts/sync_skills.mjs
 *
 * Exposes the agent-agnostic skills under `.agents/` to Claude Code by creating
 * directory links (junctions on Windows) in `.claude/skills/<name>`.
 *
 * Sources (first match wins on name collisions):
 *   1. `.agents/skills/*` (project-owned skills)
 *   2. every `path` entry declared in `.agents/skills.json` (e.g. @francogp/auditor skills)
 *
 * Links are read-only views: nothing inside `.agents/` or `node_modules/` is modified.
 * Stale links (whose source disappeared) are removed; real directories are never touched.
 * Runs on SessionStart (see `.claude/settings.json`) so auditor upgrades are picked up automatically.
 */

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const targetDir = path.join(root, '.claude', 'skills');

const manifest = JSON.parse(fs.readFileSync(path.join(root, '.agents', 'skills.json'), 'utf-8'));
const sourceDirs = [
  path.join(root, '.agents', 'skills'),
  ...manifest.entries.map((e) => path.join(root, e.path))
];

/** @type {Map<string, string>} skill name -> absolute source directory */
const skills = new Map();
for (const dir of sourceDirs) {
  if (!fs.existsSync(dir)) {
    console.error(
      `[sync_skills] missing skill source: ${path.relative(root, dir)} (run npm install?)`
    );
    continue;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const src = path.join(dir, entry.name);
    if (
      entry.isDirectory() &&
      !skills.has(entry.name) &&
      fs.existsSync(path.join(src, 'SKILL.md'))
    ) {
      skills.set(entry.name, src);
    }
  }
}

fs.mkdirSync(targetDir, { recursive: true });

let created = 0;
let removed = 0;
for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
  const link = path.join(targetDir, entry.name);
  if (!fs.lstatSync(link).isSymbolicLink()) continue;
  const wanted = skills.get(entry.name);
  if (wanted && path.resolve(fs.readlinkSync(link)) === path.resolve(wanted)) {
    skills.delete(entry.name);
    continue;
  }
  fs.unlinkSync(link);
  removed++;
}

for (const [name, src] of skills) {
  const link = path.join(targetDir, name);
  if (fs.existsSync(link)) {
    console.error(
      `[sync_skills] skipping ${name}: a real directory already exists at .claude/skills/${name}`
    );
    continue;
  }
  fs.symlinkSync(src, link, 'junction');
  created++;
}

if (created || removed) console.log(`[sync_skills] .claude/skills synced: +${created} -${removed}`);
