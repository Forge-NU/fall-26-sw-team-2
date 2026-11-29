import { Colors } from './theme';

// The app icon tile at the top of the auth and onboarding screens (Figma: App icon):
// the white wordmark on brand/logo
export const BrandTokens = {
  appIcon: {
    size: 64,
    borderRadius: 14, // radius/md
    background: Colors.light.brandLogo,
    wordmarkHeight: 32.94,
    wordmarkColor: Colors.light.onAccent,
  },
} as const;
