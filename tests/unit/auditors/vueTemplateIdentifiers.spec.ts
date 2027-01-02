import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vite-plus/test';
import { compileScript, parse } from 'vue/compiler-sfc';

interface TemplateNodeLike {
  readonly type: number;
  readonly name?: string;
  readonly isStatic?: boolean;
  readonly content?: string | TemplateNodeLike;
  readonly exp?: TemplateNodeLike;
  readonly arg?: TemplateNodeLike;
  readonly props?: readonly TemplateNodeLike[];
  readonly children?: readonly (TemplateNodeLike | string | symbol)[];
}

interface TemplateIdentifierContext {
  readonly declaredBindings: ReadonlySet<string>;
  readonly scopedLocals: ReadonlySet<string>;
  readonly missing: Set<string>;
}

const NODE_TYPE_ELEMENT = 1;
const NODE_TYPE_INTERPOLATION = 5;
const NODE_TYPE_DIRECTIVE = 7;

const ALLOWED_TEMPLATE_GLOBALS: ReadonlySet<string> = new Set([
  '$event',
  '$slots',
  '$attrs',
  '$emit',
  '$props',
  '$refs',
  '$el',
  '$route',
  '$router',
  'Math',
  'Number',
  'String',
  'Boolean',
  'Array',
  'Object',
  'JSON',
  'Date',
  'Intl',
  'Map',
  'Set',
  'RegExp',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'encodeURIComponent',
  'decodeURIComponent',
  'Infinity',
  'NaN',
  'undefined',
  'null',
  'true',
  'false',
  'console'
]);

function collectVueFiles(dir: string): string[] {
  return fs.globSync('**/*.vue', { cwd: dir }).map((rel) => path.join(dir, rel));
}

function extractRootIdentifiers(expression: string): string[] {
  const trimmed = expression.trim();
  if (!trimmed) return [];
  const source = ts.createSourceFile('expr.ts', `(${trimmed})`, ts.ScriptTarget.Latest, true);
  const found = new Set<string>();
  const localBindings = new Set<string>();

  function collectParamNames(param: ts.BindingName): void {
    if (ts.isIdentifier(param)) {
      localBindings.add(param.text);
    } else if (ts.isObjectBindingPattern(param) || ts.isArrayBindingPattern(param)) {
      for (const el of param.elements) {
        if (ts.isBindingElement(el)) collectParamNames(el.name);
      }
    }
  }

  function visit(node: ts.Node): void {
    if (ts.isTypeNode(node)) return;
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      for (const p of node.parameters) collectParamNames(p.name);
      ts.forEachChild(node, visit);
      return;
    }

    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) return;
      if (ts.isPropertyAssignment(parent) && parent.name === node) return;
      if (ts.isShorthandPropertyAssignment(parent)) {
        if (!localBindings.has(node.text)) found.add(node.text);
        return;
      }
      if (ts.isParameter(parent) && parent.name === node) return;
      if (ts.isVariableDeclaration(parent) && parent.name === node) {
        localBindings.add(node.text);
        return;
      }
      if (!localBindings.has(node.text)) {
        found.add(node.text);
      }
      return;
    }

    ts.forEachChild(node, visit);
  }

  visit(source);
  return Array.from(found);
}

function collectPatternIdentifiers(exprContent: string | undefined, out: Set<string>): void {
  if (!exprContent) return;
  for (const id of extractRootIdentifiers(exprContent)) {
    out.add(id);
  }
}

function checkExprIdentifiers(expr: string, ctx: TemplateIdentifierContext): void {
  for (const id of extractRootIdentifiers(expr)) {
    if (
      !ctx.declaredBindings.has(id) &&
      !ctx.scopedLocals.has(id) &&
      !ALLOWED_TEMPLATE_GLOBALS.has(id)
    ) {
      ctx.missing.add(id);
    }
  }
}

function collectElementScope(
  props: readonly TemplateNodeLike[],
  ctx: TemplateIdentifierContext
): Set<string> {
  const elemScope = new Set(ctx.scopedLocals);
  for (const prop of props) {
    if (prop.type !== NODE_TYPE_DIRECTIVE) continue;
    if (prop.name === 'slot' && typeof prop.exp?.content === 'string') {
      collectPatternIdentifiers(prop.exp.content, elemScope);
      continue;
    }
    if (prop.name !== 'for' || typeof prop.exp?.content !== 'string') continue;
    const match = /^\s*([\s\S]+?)\s+(?:in|of)\s+([\s\S]+)$/.exec(prop.exp.content);
    if (match && match[1] && match[2]) {
      collectPatternIdentifiers(match[1], elemScope);
      checkExprIdentifiers(match[2], ctx);
    }
  }
  return elemScope;
}

function checkElementDirectives(
  props: readonly TemplateNodeLike[],
  ctx: TemplateIdentifierContext
): void {
  for (const prop of props) {
    if (prop.type !== NODE_TYPE_DIRECTIVE || prop.name === 'slot' || prop.name === 'for') {
      continue;
    }
    if (typeof prop.exp?.content === 'string') {
      checkExprIdentifiers(prop.exp.content, ctx);
    }
    if (prop.arg && prop.arg.isStatic === false && typeof prop.arg.content === 'string') {
      checkExprIdentifiers(prop.arg.content, ctx);
    }
  }
}

function inspectTemplateNode(node: TemplateNodeLike, ctx: TemplateIdentifierContext): void {
  let nextCtx = ctx;

  if (node.type === NODE_TYPE_ELEMENT && node.props) {
    const elemScope = collectElementScope(node.props, nextCtx);
    nextCtx = { ...nextCtx, scopedLocals: elemScope };
    checkElementDirectives(node.props, nextCtx);
  }

  if (node.type === NODE_TYPE_INTERPOLATION && node.content && typeof node.content !== 'string') {
    if (typeof node.content.content === 'string') {
      checkExprIdentifiers(node.content.content, nextCtx);
    }
  }

  if (node.children) {
    for (const child of node.children) {
      if (typeof child === 'object' && child !== null) {
        inspectTemplateNode(child, nextCtx);
      }
    }
  }
}

function findUndeclaredTemplateIdentifiers(source: string, filename: string): string[] {
  const { descriptor } = parse(source, { filename });
  if (!descriptor.scriptSetup || !descriptor.template?.ast) return [];
  const compiled = compileScript(descriptor, { id: filename });
  const missing = new Set<string>();
  inspectTemplateNode(descriptor.template.ast, {
    declaredBindings: new Set<string>(Object.keys(compiled.bindings ?? {})),
    scopedLocals: new Set(),
    missing
  });
  return Array.from(missing);
}

describe('Vue SFC <template> root identifier gate', () => {
  it('ensures every <script setup> Vue component declares all root identifiers referenced in its <template>', () => {
    const srcDir = path.resolve(process.cwd(), 'src');
    const vueFiles = collectVueFiles(srcDir);
    const violations: string[] = [];

    for (const filePath of vueFiles) {
      const source = fs.readFileSync(filePath, 'utf8');
      const missing = findUndeclaredTemplateIdentifiers(source, filePath);
      if (missing.length > 0) {
        const rel = path.relative(process.cwd(), filePath);
        violations.push(`${rel}: undeclared template identifier(s) [${missing.join(', ')}]`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('catches undeclared globals, v-if expressions, and dynamic directive arguments while scoping v-for', () => {
    const sfc = `
      <script setup lang="ts">
      const items = ['a'];
      </script>
      <template>
        <div v-for="item in items" v-if="missingIfFlag" :[missingDynamicArg]="item">
          {{ window.title }}
        </div>
      </template>
    `;
    const missing = findUndeclaredTemplateIdentifiers(sfc, 'TestSynthetic.vue');
    expect(missing).toEqual(['missingIfFlag', 'missingDynamicArg', 'window']);
  });
});
