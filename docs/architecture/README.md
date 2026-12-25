# Architecture docs

Read the doc for the area you're changing before you change it.

| Doc | What it covers | Read it when you're changing |
|---|---|---|
| [api-conventions.md](api-conventions.md) | Errors, pagination, the shared-types package | Any endpoint or shared type |
| [data-model.md](data-model.md) | How tables connect, visibility, deletion and S3 cleanup | The schema, or anything that deletes or hides data |
| [authentication.md](authentication.md) | Clerk, onboarding, the webhook, account deletion | Sign-in, profiles or account deletion |
| [itinerary-schema.md](itinerary-schema.md) | Trips, posts, media and place ratings | Trips or posts |
| [shared-trips.md](shared-trips.md) | Collaborators, invites, notifications, buckets, saved places, the permission table | Who can see or edit a trip, or any of these features |
| [locations.md](locations.md) | Place search, providers, what may be stored from Google, dropped pins, attribution | Anything that stores or shows a place |
| [map.md](map.md) | Pins, clusters, filters, location pages, the traveler's map | The Map tab or `apps/api/src/map` |
| [search.md](search.md) | `GET /api/search`, filters, ranking, Google matching | Search |
| [search-filters.md](search-filters.md) | How the app keeps search state | The search sheet in the app |
| [place-saves-ui.md](place-saves-ui.md) | The Save place sheet and Saved > Places | Saving a place in the app |
| [feed.md](feed.md) | The Friends feed and its ranking | The home feed |
| [follower-system.md](follower-system.md) | Follows, and opening a profile | Follows or profiles |
| [likes-and-saves.md](likes-and-saves.md) | Likes, trip and post saves, optimistic updates | Likes or saves |
| [comments.md](comments.md) | Threading, visibility, deletion | Comments |
| [stories.md](stories.md) | Expiry, kept stories, the hourly cleanup job | Stories or the cleanup job |
| [media-uploads.md](media-uploads.md) | Presigned uploads, S3 keys, limits | Photos, S3 or avatars |
| [permissions-and-offline.md](permissions-and-offline.md) | Denied permissions, offline and queued actions | Device permissions or offline behavior |
| [ui-theme-and-primitives.md](ui-theme-and-primitives.md) | Theme tokens and primitive components | Any screen |
| [content-components.md](content-components.md) | Shared cards, carousel and rows | A trip card, post card or user row |

## What belongs here

Write what the code can't say:

- Why a choice was made
- Rules and invariants, permissions and visibility, deletion behavior
- How a feature crosses api, mobile and infra
- Outside constraints, such as a provider's terms

Leave out what has a source elsewhere, and point to it instead: columns and indexes (`apps/api/prisma/models/`), request and response shapes (`apps/shared-types/src/`), component props (their types). Leave out status, issue and PR history, owners and follow-up lists; those live in GitHub.

State each rule in one doc and link to it from the others. When behavior changes, rewrite the sentence that is now wrong instead of adding a note.
