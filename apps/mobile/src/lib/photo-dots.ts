// The post card's page dots (Figma "Media carousel dots"), kept free of React
// Native so the node tests can import it.
import { PostCardTokens } from '@/constants/post-card-tokens';

const MAX = PostCardTokens.dots.max;

/** Which of the (at most five) dots is current, and whether the last one means "more" */
export function photoDots(count: number, rawIndex: number): { dots: number; active: number; more: boolean } {
  // A stale index from a post with more photos still lights a real dot
  const index = Math.max(0, Math.min(rawIndex, count - 1));
  if (count <= MAX) return { dots: count, active: index, more: false };
  // Past five photos the last dot shrinks to say there are more, until you reach the end
  const atEnd = index >= count - 1;
  return { dots: MAX, active: atEnd ? MAX - 1 : Math.min(index, MAX - 2), more: !atEnd };
}
