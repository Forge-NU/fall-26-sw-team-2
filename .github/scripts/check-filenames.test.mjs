import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badNames } from './check-filenames.mjs';

test('accepts kebab-case with dotted suffixes', () => {
  assert.deepEqual(badNames(['src/posts/posts.service.spec.ts', 'src/use-open-profile.ts', 'test/search.e2e-spec.ts', 'a/next-version.mjs']), []);
});

test('accepts Expo Router layout, special and parameter names', () => {
  assert.deepEqual(badNames(['app/(tabs)/_layout.web.tsx', 'app/stories/[ownerId].tsx', 'app/[...rest].tsx', 'app/+not-found.tsx']), []);
});

test('rejects camelCase, PascalCase and snake_case', () => {
  const paths = ['src/useProfile.ts', 'src/Profile.tsx', 'src/post_card.tsx'];
  assert.deepEqual(badNames(paths), paths);
});

test('ignores files it does not cover', () => {
  assert.deepEqual(badNames(['docs/README.md', 'apps/mobile/assets/My Icon.png']), []);
});
