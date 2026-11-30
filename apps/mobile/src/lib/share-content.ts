// What a shared post says, kept free of React Native so the node tests can
// import it. Trips have theirs in trip-page.ts.
import type { PostResponse } from 'shared-types';

import { postPlaceName } from '@/lib/post-location';

// A long caption is cut here, so the link isn't lost under it
export const SHARE_CAPTION_MAX = 120;

/**
 * "Fushimi Inari Taisha · Up through the gates…" plus the link. iOS takes the
 * link separately; Android only shows the message, so it goes in the text.
 */
export function postShareContent(
  post: Pick<PostResponse, 'caption' | 'location' | 'customLocationName'>,
  url: string,
  os: string,
): { message: string; url?: string } {
  const caption = post.caption?.trim() ?? '';
  // Counted in characters, not UTF-16 units, so an emoji is never cut in half
  const chars = Array.from(caption);
  const short = chars.length > SHARE_CAPTION_MAX ? `${chars.slice(0, SHARE_CAPTION_MAX - 1).join('').trimEnd()}…` : caption;
  const text = [postPlaceName(post)?.trim(), short].filter(Boolean).join(' · ') || 'A post on Yuji';
  return os === 'ios' ? { message: text, url } : { message: `${text}\n${url}` };
}
