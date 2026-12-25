# Trips

Background: [shared-trips.md](../../architecture/shared-trips.md),
[itinerary-schema.md](../../architecture/itinerary-schema.md).

## Create a trip

1. Tap the middle **Post** tab. A sheet offers "Create trip" and "Post story".
2. Tap "Create trip". **Where to?** opens.
3. Type `Porto`, then tap "Porto, Portugal".
4. Tap a start day, then a last day, then "Create trip".

Expect the trip page named "Porto", a "Trip created" message, and the **Bucket**
tab selected with "No places yet".

## Add a post

On a trip, tap **Posts**, then "Add post". The **Add post** screen has the trip
and day chips, "Add photos", "Location: Add a place" and a caption. "Add photos"
asks for access to the photo library the first time.

## Bucket, members and invites

Open **Saved**, then "Lisbon weekend" (a shared trip with four places).

| Do | Expect |
|---|---|
| Look at the **Bucket** tab | Each place with who added it and its note |
| Tap the member names under the title | **Members** sheet: owner, "Remove" for others, "Invited" with "Cancel" |
| Tap "Invite people" | A search field, the ten-person limit, and pending invites |
| Go back, tap "Publish" | **Publish trip** preview, warning that it can't be unpublished |

## Invites you receive

The bell at the top of **Saved** (and **Feed**), or the `/--/notifications` deep
link. Opening the list clears the unread count.
Invites show "Accept" and "Decline", and ones already answered say "You joined
this trip".

## Traps

- "Create trip" stays disabled until you have picked dates.
- A new trip opens on **Bucket**, so switch to **Posts** to find "Add post".

## Not checked

Posting with photos, adding a location or a bucket place, sending or cancelling
an invite, accepting or declining, the final "Publish trip", and editing or
deleting a trip.
