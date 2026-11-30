import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import type { PostResponse } from 'shared-types';

import { postShareContent } from '@/lib/share-content';
import { openShareSheet } from '@/lib/share-trip';

/**
 * Opens the native share sheet with a link to the post page, the way the feed
 * shares a trip (REB-10 #167).
 */
export function sharePost(post: Pick<PostResponse, 'id' | 'caption' | 'location' | 'customLocationName'>) {
  const url = Linking.createURL(`/posts/${post.id}`);
  openShareSheet(postShareContent(post, url, Platform.OS));
}
