// Photos come from S3 as signed URLs (DATA-1). The signature changes on every
// response and expires after an hour, so caching by the URL would download
// the same photo again after each refresh, and a cache saved on the phone
// would hold links that no longer work. The object's address without the
// signature never changes (each upload gets its own key), so it's the cache
// key: a photo downloads once and comes from the disk cache after that.

const SIGNED = /[?&]X-Amz-(Signature|Credential)=/i;

/** The cache key for a signed S3 URL, or undefined for any other URL (which caches by its URL). */
export function imageCacheKey(url: string): string | undefined {
  if (!SIGNED.test(url)) return undefined;
  return url.split('?')[0];
}

/** An expo-image source for `url`, keyed so a re-signed URL still hits the cache. */
export function imageSource(url: string): { uri: string; cacheKey?: string } {
  const cacheKey = imageCacheKey(url);
  return cacheKey ? { uri: url, cacheKey } : { uri: url };
}
