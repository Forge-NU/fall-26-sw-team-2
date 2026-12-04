import * as Application from 'expo-application';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';

import { showToast } from '@/lib/toast';

// TODO(#171): the Terms of service and Privacy policy pages aren't published yet.
// Until they are, release builds hide those rows rather than link to a fake page,
// and dev builds use a placeholder so the rows can still be tried.
const Placeholder = __DEV__ ? 'https://example.com' : null;
export const TermsUrl: string | null = Placeholder && `${Placeholder}/terms`;
export const PrivacyUrl: string | null = Placeholder && `${Placeholder}/privacy`;

// openBrowserAsync rejects while another browser is opening, so a quick double tap
// would show an error even though the page opened
let opening = false;

/** Opens a page like the Terms of service in the in-app browser. */
export async function openInAppBrowser(url: string) {
  if (opening) return;
  opening = true;
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    showToast({ message: "Couldn't open the page. Try again.", variant: 'error' });
  } finally {
    opening = false;
  }
}

// In Expo Go, expo-application reports Expo Go's own version and build, not ours
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** The app version for Settings, like "1.0.0 (42)", or just "1.0.0" with no build number. */
export function appVersionLabel(): string {
  const version =
    Constants.expoConfig?.version ?? (inExpoGo ? null : Application.nativeApplicationVersion) ?? 'Unknown';
  // The build number baked into this binary. EAS keeps build numbers remotely
  // (appVersionSource in eas.json), so app.json doesn't have them.
  const build = inExpoGo ? null : Application.nativeBuildVersion;
  return build ? `${version} (${build})` : version;
}
