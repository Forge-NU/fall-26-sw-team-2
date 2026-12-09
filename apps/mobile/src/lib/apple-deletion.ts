import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';

export type AppleDeletionCode = { cancelled: true } | { cancelled: false; code?: string };

/**
 * #256 ACCT-6: when someone who signed in with Apple deletes their account, ask
 * Apple for a fresh one-time code so the API can revoke Yuji's Apple sign-in
 * (guideline 5.1.1(v)). Clerk never holds an Apple token it could revoke.
 *
 * Closing Apple's sheet means they backed out, so the delete stops. Anything
 * else that goes wrong (no Apple Account on the device, an Apple error) still
 * deletes the account, without a code: the privacy policy says how to remove
 * Yuji from the Apple Account by hand.
 */
export async function askAppleForDeletionCode(): Promise<AppleDeletionCode> {
  if (Platform.OS !== 'ios') return { cancelled: false };
  try {
    if (!(await AppleAuthentication.isAvailableAsync())) return { cancelled: false };
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return { cancelled: false, code: credential.authorizationCode ?? undefined };
  } catch (cause) {
    if ((cause as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED') return { cancelled: true };
    return { cancelled: false };
  }
}
