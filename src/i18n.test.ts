import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseSync, Visitor } from 'vite';
import { EN } from './i18n.en';
import { resolveInitialLang, t } from './i18n';
import { SERVER_MESSAGES } from './i18n.server';

const srcDir = path.dirname(fileURLToPath(import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.|\.d\.ts$|i18n\.en\.ts$/.test(entry.name) ? [full] : [];
  });
}

/** Every literal first argument of t(), tx() and msg() in the source tree. */
function usedKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  for (const file of sourceFiles(srcDir)) {
    const { program, errors } = parseSync(file, readFileSync(file, 'utf8'));
    assert.equal(errors.length, 0, `parse error in ${file}`);
    new Visitor({
      CallExpression(node) {
        if (node.callee.type !== 'Identifier' || !['t', 'tx', 'msg'].includes(node.callee.name)) return;
        const first = node.arguments[0];
        if (first?.type === 'Literal' && typeof first.value === 'string') {
          keys.set(first.value, path.relative(srcDir, file));
        } else {
          assert.notEqual(first?.type, 'TemplateLiteral', `template literal as key in ${file}`);
        }
      },
    }).visit(program);
  }
  return keys;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every UI key has an English entry and no entry is orphaned', () => {
  const keys = usedKeys();
  assert.ok(keys.size > 500, 'the scan found suspiciously few keys');
  assert.deepEqual([...keys].filter(([key]) => !Object.hasOwn(EN, key)), []);
  assert.deepEqual(Object.keys(EN).filter((key) => !keys.has(key)), []);
});

test('placeholders are the same in German and English', () => {
  for (const [german, english] of Object.entries(EN)) {
    assert.ok(english.trim(), `empty translation for ${german}`);
    assert.deepEqual(placeholders(english), placeholders(german), german);
  }
});

test('listed server messages still exist in the server or the rules engine', () => {
  const root = path.join(srcDir, '..');
  const files = [
    path.join(root, 'server.ts'),
    ...sourceFiles(path.join(root, 'server')),
    path.join(srcDir, 'shared', 'engine.ts'),
    path.join(srcDir, 'shared', 'rulesets.ts'),
  ];
  const code = files.map((file) => readFileSync(file, 'utf8')).join('\n');
  assert.deepEqual(SERVER_MESSAGES.filter((message) => !code.includes(message)), []);
});

test('without a stored choice the browser language decides', () => {
  assert.equal(resolveInitialLang(() => null, 'de-AT'), 'de');
  assert.equal(resolveInitialLang(() => null, 'fr-FR'), 'en');
  assert.equal(resolveInitialLang(() => null, undefined), 'en');
});

test('a stored choice wins and an invalid one is ignored', () => {
  assert.equal(resolveInitialLang(() => 'en', 'de-DE'), 'en');
  assert.equal(resolveInitialLang(() => 'de', 'en-US'), 'de');
  assert.equal(resolveInitialLang(() => 'nonsense', 'de-DE'), 'de');
});

test('blocked localStorage falls back to the browser language', () => {
  const blocked = () => {
    throw new Error('SecurityError');
  };
  assert.equal(resolveInitialLang(blocked, 'de-DE'), 'de');
  assert.equal(resolveInitialLang(blocked, 'en-GB'), 'en');
});

test('outside a browser the German source text is returned with parameters filled in', () => {
  assert.equal(t('Inventar von {name}', { name: 'Mira' }), 'Inventar von Mira');
});
