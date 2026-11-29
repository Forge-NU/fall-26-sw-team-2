import { Redirect } from 'expo-router';

/**
 * The Post tab's route. Tapping the tab opens the post chooser instead (see
 * `_layout.tsx`), so this only renders if something links to `/post`
 * directly; send it to the feed.
 */
export default function PostTab() {
  return <Redirect href="/" />;
}
