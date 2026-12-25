import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADINGS, verificationProblems } from './check-verification.mjs';

const report = (parts) =>
  `## Verification\n<!-- verification:start -->\n<!-- checked: abc -->\n${parts}\n<!-- verification:end -->\n`;
const filled = HEADINGS.map((h) => `### ${h}\nNone, docs only.`).join('\n\n');

test('passes a report with all five headings filled in', () => {
  assert.deepEqual(verificationProblems(report(filled)), []);
});

test('accepts the line endings GitHub saves from the web editor', () => {
  assert.deepEqual(verificationProblems(report(filled).replaceAll('\n', '\r\n')), []);
});

test('fails a description without the markers, or with no description', () => {
  assert.equal(verificationProblems(filled).length, 1);
  assert.equal(verificationProblems('').length, 1);
});

test('fails the untouched template, listing every heading', () => {
  assert.equal(verificationProblems(report('')).length, HEADINGS.length);
});

test('fails a missing heading', () => {
  const body = report(filled.replace('### Edge cases\nNone, docs only.', ''));
  assert.deepEqual(verificationProblems(body), ['"### Edge cases" is missing']);
});

test('fails a heading with only a comment under it', () => {
  const body = report(filled.replace('### Local CI\nNone, docs only.', '### Local CI\n<!-- todo -->'));
  assert.deepEqual(verificationProblems(body), ['"### Local CI" has nothing under it']);
});

test('does not count text outside the markers', () => {
  const body = `${report('')}\n${filled}`;
  assert.equal(verificationProblems(body).length, HEADINGS.length);
});
