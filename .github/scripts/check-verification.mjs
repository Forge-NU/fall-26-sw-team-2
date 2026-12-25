// Checks that a pull request's description carries a verification report with every
// heading filled in (format: docs/process/verification.md, section 6). It can't tell
// whether the report is true.
//   PR_BODY="..." node .github/scripts/check-verification.mjs
import { pathToFileURL } from 'node:url';

export const HEADINGS = [
  'Local CI',
  'Tests added or changed',
  'Edge cases',
  'Simulator / device',
  'How to reproduce',
];

export function verificationProblems(body) {
  const match = body.match(/<!-- verification:start -->([\s\S]*?)<!-- verification:end -->/);
  if (!match) return ['the <!-- verification:start --> and <!-- verification:end --> markers are missing'];

  const sections = new Map();
  let current;
  for (const line of match[1].replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const heading = HEADINGS.find((h) => line.trim() === `### ${h}`);
    if (heading) sections.set((current = heading), '');
    else if (current) sections.set(current, sections.get(current) + line.trim());
  }

  return HEADINGS.flatMap((h) => {
    if (!sections.has(h)) return [`"### ${h}" is missing`];
    return sections.get(h) ? [] : [`"### ${h}" has nothing under it`];
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = verificationProblems(process.env.PR_BODY ?? '');
  for (const problem of problems) console.log(`::error::Verification report: ${problem}`);
  if (problems.length) {
    console.log('Fill in the Verification section of the PR description. Format: docs/process/verification.md, section 6.');
    process.exit(1);
  }
  console.log('Verification report has all its headings.');
}
