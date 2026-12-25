#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const SCRIPT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

function scriptComments(path, source) {
  const kind = /x$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kind);
  const ranges = new Map();
  const text = [];
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.JsxText) return text.push(node);
    if (node.kind === ts.SyntaxKind.JSDoc) return;
    for (const range of [
      ...(ts.getLeadingCommentRanges(source, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(source, node.end) ?? []),
    ]) {
      ranges.set(range.pos, range);
    }
    node.getChildren(file).forEach(visit);
  };
  visit(file);

  const lineOf = (position) => file.getLineAndCharacterOfPosition(position).line + 1;
  return [...ranges.values()]
    .filter((r) => !text.some((t) => r.pos >= t.pos && r.pos < t.end))
    .filter((r) => !source.slice(r.pos, r.end).startsWith('/// <reference'))
    .sort((a, b) => a.pos - b.pos)
    .map((r) => ({ line: lineOf(r.pos), end: lineOf(r.end) }));
}

function lineComments(source, pattern) {
  return source
    .split('\n')
    .map((text, i) => ({ text, line: i + 1, end: i + 1 }))
    .filter(({ text, line }) => pattern.test(text) && !(line === 1 && text.startsWith('#!')));
}

function commentsIn(path, source) {
  if (SCRIPT.test(path)) return scriptComments(path, source);
  if (path.endsWith('.sh')) return lineComments(source, /^\s*#/);
  if (path.endsWith('.prisma')) return lineComments(source, /^(?:[^"/]|"(?:[^"\\]|\\.)*"|\/(?!\/))*\/\//);
  return [];
}

export function newComments(path, source, added) {
  return commentsIn(path, source).filter(({ line, end }) =>
    [...added].some((n) => n >= line && n <= end),
  );
}

export function addedLines(diff) {
  const added = new Set();
  for (const [, start, count = '1'] of diff.matchAll(/^@@ [^+]*\+(\d+)(?:,(\d+))? @@/gm)) {
    for (let i = 0; i < Number(count); i++) added.add(Number(start) + i);
  }
  return added;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const paths = (output) => output.split('\0').filter(Boolean);

function main(ref = 'origin/main') {
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const base = git('merge-base', 'HEAD', ref).trim();
  const untracked = new Set(paths(git('ls-files', '-z', '--others', '--exclude-standard')));
  const changed = paths(git('diff', '-z', '--name-only', '-M', '--diff-filter=d', base));
  const renames = git('diff', '-z', '--name-status', '-M', '--diff-filter=R', base).split('\0');
  const from = new Map();
  for (let i = 0; i + 2 < renames.length; i += 3) from.set(renames[i + 2], renames[i + 1]);

  let found = 0;
  for (const path of new Set([...changed, ...untracked])) {
    if (!SCRIPT.test(path) && !/\.(sh|prisma)$/.test(path)) continue;
    const source = readFileSync(path, 'utf8');
    const added = untracked.has(path)
      ? new Set(source.split('\n').map((_, i) => i + 1))
      : addedLines(git('diff', '-U0', '-M', base, '--', ...[from.get(path), path].filter(Boolean)));
    for (const { line } of newComments(path, source, added)) {
      found++;
      console.log(`::error file=${path},line=${line}::${path}:${line} adds a comment. See docs/process/coding-standards.md.`);
    }
  }
  if (found) process.exit(1);
  console.log('No new comments.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2]);
