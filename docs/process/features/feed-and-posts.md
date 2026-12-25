# Feed and posts

Background: [feed.md](../../architecture/feed.md),
[likes-and-saves.md](../../architecture/likes-and-saves.md),
[comments.md](../../architecture/comments.md).

## Get there

The **Feed** tab, which is the first screen. It shows a story row and then trip
cards, such as "Porto by the river" by Maya Chen.

## Paths

| Do | Expect |
|---|---|
| Tap "Save trip" under a card | It becomes "Unsave trip" and the count beside it goes up by one |
| Tap a card's cover or one of its fanned photos ("Open post at …") | The **trip** opens, not the post, with day chips and each day's posts |
| On the trip, tap a post's caption | The **Post** screen: photos, likes, comments, saves, and "Open trip, …" |
| Tap the "96 likes" button | Selected, "97 likes" |
| Tap "0 comments" | A half-height **Comments** sheet with "No comments yet" |
| Tap "Add a comment", type, tap "Post comment" | The comment appears as Mock Traveler with "now", and "Reply" and "Delete your comment" |
| Tap "Close comments" | The post's comment count has gone up |

## Traps

- "Post comment" is disabled while the box is empty.
- With one comment the button reads "1 comments". That is how it behaves today.
- The keyboard can take several seconds to appear the first time.

## Not checked

"See who liked this", replying, deleting a comment, and "Share post".
