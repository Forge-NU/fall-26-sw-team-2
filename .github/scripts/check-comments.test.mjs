import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addedLines, newComments } from './check-comments.mjs';

const lines = (path, source) =>
  newComments(path, source, new Set(source.split('\n').map((_, i) => i + 1))).map((c) => c.line);

test('finds line, block, trailing and doc comments', () => {
  const source = '// a\nconst x = 1; // b\n/* c */\n/** d */\nfunction f() {\n  /* e */\n}\n';
  assert.deepEqual(lines('a.ts', source), [1, 2, 3, 4, 6]);
});

test('finds JSX comments and lint suppressions', () => {
  const source = 'const a = (\n  <View>\n    {/* a */}\n  </View>\n);\n// eslint-disable-next-line\n// @ts-expect-error\nb();\n';
  assert.deepEqual(lines('a.tsx', source), [3, 6, 7]);
});

test('ignores slashes in strings, templates, regexes and JSX text', () => {
  const source = "const a = 'https://x.co';\nconst b = `// not ${a} /* no */`;\nconst c = /\\/\\/ no/;\nconst d = <Text>// shown to the user</Text>;\n";
  assert.deepEqual(lines('a.tsx', source), []);
});

test('allows a shebang and reference directives', () => {
  assert.deepEqual(lines('a.mjs', '#!/usr/bin/env node\nrun();\n'), []);
  assert.deepEqual(lines('a.d.ts', '/// <reference types="node" />\n'), []);
  assert.deepEqual(lines('a.sh', '#!/usr/bin/env bash\necho "$#"\n  # no\n'), [3]);
});

test('finds Prisma comments but not slashes inside strings', () => {
  assert.deepEqual(lines('schema.prisma', 'url = "postgres://x"\nid Int // no\n/// no\n'), [2, 3]);
});

test('skips files it does not cover', () => {
  assert.deepEqual(lines('a.md', '// a\n'), []);
});

test('reports only comments on added lines, including an edit inside a block comment', () => {
  const source = '// old\nconst x = 1;\n/*\n edited\n*/\n';
  assert.deepEqual(
    newComments('a.ts', source, new Set([2, 4])).map((c) => c.line),
    [3],
  );
});

test('reads added line numbers from a diff with no context', () => {
  const diff = 'diff --git a/x b/x\n+++ b/x\n@@ -1 +1,2 @@\n@@ -9,2 +10,0 @@\n@@ -20 +21 @@\n';
  assert.deepEqual([...addedLines(diff)], [1, 2, 21]);
});
