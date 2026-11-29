import { Spacing } from './theme';

// Sign in, create account, code, password reset and profile setup (AUTH-02 to AUTH-07)
export const AuthTokens = {
  // Space above the app icon: 48 with no nav header, 4 under one. Screen already
  // pads 8 at the top and puts 16 between the header and the body, so the body
  // adds 40, and the nav header pulls up by 12 (a negative margin).
  topInset: Spacing.fortyEight - Spacing.two,
  topInsetUnderHeader: Spacing.one - Spacing.three,
  sectionGap: Spacing.five, // header, form and actions
  headerGap: Spacing.twenty, // app icon to title
  headingGap: Spacing.two, // title to subtitle
  formGap: Spacing.four, // tabs to fields
  fieldGap: Spacing.three,
  actionGap: Spacing.two, // primary button to the links under it
  codeLength: 6,
} as const;
