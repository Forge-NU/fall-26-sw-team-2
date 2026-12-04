// Logic for the trip page (app/trips/[id]), kept free of React Native so the
// node tests can import it.
import type { PostResponse, StoryResponse, TripMemberResponse, TripResponse } from 'shared-types';

import { displayName } from '@/lib/display-name';
import { groupByPlace } from '@/lib/post-location';
import { isActiveTrip } from '@/lib/trips';
import { formatShortDateRange, tripDayCount, tripDayNumber } from '@/utils/local-date';

export type TripTab = 'posts' | 'bucket';

// Where the page can scroll to: a day's heading, a place heading (by its
// index in the day's `groupByPlace` groups) or one post. `DayPosts` reports
// each one's position under the same key.
export const dayAnchor = (day: string) => `day:${day}`;
export const placeAnchor = (day: string, groupIndex: number) => `place:${day}:${groupIndex}`;
export const postAnchor = (postId: string) => `post:${postId}`;

/** The `day` route param (YYYY-MM-DD), if it's one of the trip's days. */
export function initialDay(param: string | string[] | undefined, days: string[]): string | null {
  return typeof param === 'string' && days.includes(param) ? param : null;
}

/**
 * Where `?post=` lands: the post under its headings. The first post of a day
 * scrolls to the day's heading, the first post at a place to that place's
 * heading, and any other post to itself. Null (open at the top) for an id
 * that isn't on this trip, or a post whose day is no longer one of its days.
 */
export function postScrollTarget(
  posts: readonly PostResponse[],
  param: string | string[] | undefined,
  days: readonly string[],
): { day: string; anchor: string } | null {
  if (typeof param !== 'string') return null;
  const post = posts.find((item) => item.id === param);
  if (!post || !days.includes(post.visitedOn)) return null;
  const day = post.visitedOn;
  const groups = groupByPlace(posts.filter((item) => item.visitedOn === day));
  if (groups[0].posts[0].id === post.id) return { day, anchor: dayAnchor(day) };
  const groupIndex = groups.findIndex((group) => group.posts[0].id === post.id);
  if (groupIndex !== -1 && groups[groupIndex].name !== null) return { day, anchor: placeAnchor(day, groupIndex) };
  return { day, anchor: postAnchor(post.id) };
}

/**
 * Where the page opens: the linked post; else the linked day (a `?post=` that
 * isn't here falls back to the `?day=` sent with it), else today on an active
 * trip. Null opens at the top, which is where the first day already is.
 */
export function pageTarget({
  posts,
  postParam,
  dayParam,
  days,
  trip,
  today,
}: {
  posts: readonly PostResponse[];
  postParam: string | string[] | undefined;
  dayParam: string | string[] | undefined;
  days: string[];
  trip: Pick<TripResponse, 'startDate' | 'endDate' | 'status'>;
  today: string;
}): { day: string; anchor: string } | null {
  const linkedPost = postScrollTarget(posts, postParam, days);
  if (linkedPost) return linkedPost;
  const linkedDay = initialDay(dayParam, days) ?? (isActiveTrip(trip, today) ? today : null);
  return linkedDay && linkedDay !== days[0] ? { day: linkedDay, anchor: dayAnchor(linkedDay) } : null;
}

/**
 * Where the scroll spy reads from, in content coordinates. Normally `baseLine`
 * below the top of the viewport. Over the last screen of scrolling it slides
 * down to the bottom of the viewport, so short days at the end of the page,
 * whose headings can never scroll up to `baseLine`, are each reached in turn,
 * and the very end reads the last day.
 */
export function readingLine({
  y,
  viewportHeight,
  contentHeight,
  baseLine,
}: {
  y: number;
  viewportHeight: number;
  contentHeight: number;
  baseLine: number;
}): number {
  const maxY = contentHeight - viewportHeight;
  const ramp = Math.min(maxY, viewportHeight);
  // Nothing to scroll, or no viewport measured yet (a zero ramp would be 0/0)
  if (ramp <= 0) return y + baseLine;
  const t = Math.min(1, Math.max(0, (y - (maxY - ramp)) / ramp));
  return y + baseLine + t * (viewportHeight - baseLine);
}

/**
 * The day being read: the last day whose heading is at or above `y` (see
 * `readingLine`), or the first day while the page is above them all.
 * `dayTops` is in page order.
 */
export function dayAtOffset(dayTops: readonly { day: string; y: number }[], y: number): string | null {
  let current = dayTops[0]?.day ?? null;
  for (const top of dayTops) {
    if (top.y > y) break;
    current = top.day;
  }
  return current;
}

/**
 * Which side of Posts | Bucket the page opens on. Only people on the trip (the
 * owner or a collaborator) get the Bucket, and a trip with no posts yet, still
 * being planned, opens there, as does a `?tab=bucket` link (a Planning row in
 * Saved). A `?post=` or `?day=` link (a feed post, a story's "open trip")
 * always opens Posts, and anyone else only has Posts.
 */
export function defaultTab({
  onTrip,
  postCount,
  linked,
  tabParam,
}: {
  onTrip: boolean;
  postCount: number;
  linked: boolean;
  tabParam?: string | string[];
}): TripTab {
  if (!onTrip || linked) return 'posts';
  if (tabParam === 'bucket') return 'bucket';
  return postCount === 0 ? 'bucket' : 'posts';
}

/**
 * The people line's names, in the members list's order (the owner first, then
 * by when they joined): "You, Maya and Leo", or "Maya and you".
 */
export function peopleNames(
  members: readonly Pick<TripMemberResponse, 'id' | 'firstName' | 'lastName' | 'username'>[],
  meId: string,
): string {
  const names = members.map((member, i) => {
    if (member.id === meId) return i === 0 ? 'You' : 'you';
    return member.firstName.trim() || displayName(member);
  });
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The byline's "Lisbon · Oct 12 – 18", or "Lisbon · Day 3 of 7" while the trip is on. */
export function tripWhereWhen(
  trip: Pick<TripResponse, 'destination' | 'startDate' | 'endDate' | 'status'>,
  today: string,
): string {
  const when = isActiveTrip(trip, today)
    ? `Day ${tripDayNumber(trip.startDate, today)} of ${tripDayCount(trip.startDate, trip.endDate)}`
    : formatShortDateRange(trip.startDate, trip.endDate);
  return `${trip.destination} · ${when}`;
}

/**
 * The day Add post starts on before the page knows which day is on screen:
 * today on an active trip, otherwise the earliest day in the trip's dates
 * with a post or story, or the trip's first day.
 */
export function fallbackDay(
  trip: Pick<TripResponse, 'startDate' | 'endDate' | 'status'>,
  posts: readonly Pick<PostResponse, 'visitedOn'>[],
  stories: readonly Pick<StoryResponse, 'storyDate'>[],
  today: string,
): string {
  if (isActiveTrip(trip, today)) return today;
  // Dates are YYYY-MM-DD, so they compare as strings. A story kept from outside
  // the trip's dates isn't a day Add post can use.
  const inTrip = [...posts.map((p) => p.visitedOn), ...stories.map((s) => s.storyDate)]
    .filter((day) => day >= trip.startDate && day <= trip.endDate)
    .sort();
  return inTrip[0] ?? trip.startDate;
}

/**
 * What goes to the share sheet; `url` is the trip's deep link. iOS shares
 * `message` and `url` as separate items (the link gets a preview), so the link
 * only goes in the text elsewhere, where `url` is ignored.
 */
export function tripShareContent(
  trip: Pick<TripResponse, 'title' | 'destination'>,
  url: string,
  os: string,
): { message: string; url?: string } {
  const text = `${trip.title} · ${trip.destination}`;
  return os === 'ios' ? { message: text, url } : { message: `${text}\n${url}` };
}
