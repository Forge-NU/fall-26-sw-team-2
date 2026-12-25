#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|sh)$/;
const KEBAB = /^[_+]?[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$/;
const ROUTE_PARAMETER = /^\[(\.\.\.)?[A-Za-z]+\]\.tsx?$/;

export function badNames(paths) {
  return paths.filter((path) => {
    const name = path.split('/').pop();
    return SOURCE.test(name) && !KEBAB.test(name) && !ROUTE_PARAMETER.test(name);
  });
}

function main() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
  const bad = badNames(files);
  for (const path of bad) {
    console.log(`::error file=${path}::${path} is not kebab-case. See docs/process/coding-standards.md.`);
  }
  if (bad.length) process.exit(1);
  console.log('File names are kebab-case.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
