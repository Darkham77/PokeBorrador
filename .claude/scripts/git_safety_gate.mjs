/**
 * .claude/scripts/git_safety_gate.mjs
 *
 * Claude Code PreToolUse adapter for the canonical safety gate
 * `.agents/scripts/prevent_destructive_git.js` (single source of truth, not duplicated here).
 *
 * Translates Claude Code's hook payload ({ tool_name, tool_input }) into the
 * Antigravity payload ({ toolCall: { name, args } }), runs the canonical gate and maps
 * its { decision, reason } back to Claude Code's permissionDecision output.
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { text } from 'node:stream/consumers';

const TOOL_MAP = {
  Bash: (input) => ({ name: 'run_command', args: { CommandLine: input.command ?? '' } }),
  PowerShell: (input) => ({ name: 'run_command', args: { CommandLine: input.command ?? '' } }),
  Write: (input) => ({ name: 'write_file', args: { Path: input.file_path ?? '' } }),
  Edit: (input) => ({ name: 'edit_file', args: { Path: input.file_path ?? '' } }),
  MultiEdit: (input) => ({ name: 'edit_file', args: { Path: input.file_path ?? '' } }),
  NotebookEdit: (input) => ({ name: 'edit_file', args: { Path: input.notebook_path ?? '' } })
};

const payload = JSON.parse(await text(process.stdin));
const mapTool = TOOL_MAP[payload.tool_name];
if (!mapTool) process.exit(0);

const gate = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  '.agents',
  'scripts',
  'prevent_destructive_git.js'
);
const result = spawnSync(process.execPath, [gate], {
  input: JSON.stringify({ toolCall: mapTool(payload.tool_input ?? {}) }),
  encoding: 'utf-8'
});

if (result.status !== 0) {
  throw new Error(`prevent_destructive_git.js failed (exit ${result.status}): ${result.stderr}`, {
    cause: result.error
  });
}

const { decision, reason } = JSON.parse(result.stdout);
if (decision === 'deny') {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason
      }
    })
  );
}
