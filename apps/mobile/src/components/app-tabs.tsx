import { router } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { BottomToolbar, ToolbarItem } from '@/components/bottom-toolbar';
import { PostChooserSheet } from '@/components/post-chooser-sheet';
import { Palette } from '@/constants/theme';

/** The web tab bar (`app/(tabs)/_layout.web.tsx`). iOS and Android use the native bar in `app/(tabs)/_layout.tsx`. */
export default function AppTabs() {
  const [postChooserOpen, setPostChooserOpen] = useState(false);

  return (
    <Tabs style={styles.tabs}>
      <TabSlot style={styles.slot} />
      {/* TabTriggers must be direct JSX children here: expo-router reads them to build the routes. */}
      <TabList asChild>
        <BottomToolbar>
          <TabTrigger name="feed" href="/" asChild>
            <ToolbarItem destination="feed" />
          </TabTrigger>
          <TabTrigger name="saved" href="/saved" asChild>
            <ToolbarItem destination="saved" />
          </TabTrigger>
          {/* Post opens the chooser instead of switching tabs */}
          <TabTrigger
            name="post"
            href="/post"
            asChild
            onPress={(event) => {
              event.preventDefault();
              setPostChooserOpen(true);
            }}>
            <ToolbarItem destination="post" />
          </TabTrigger>
          <TabTrigger name="maps" href="/maps" asChild>
            <ToolbarItem destination="maps" />
          </TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild>
            <ToolbarItem destination="profile" />
          </TabTrigger>
        </BottomToolbar>
      </TabList>

      <PostChooserSheet
        visible={postChooserOpen}
        onClose={() => setPostChooserOpen(false)}
        onCreateTrip={() => {
          setPostChooserOpen(false);
          router.push('/trips/new');
        }}
        onPostStory={() => {
          setPostChooserOpen(false);
          router.push('/story/new');
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flex: 1,
    backgroundColor: Palette.warmWhite,
  },
  slot: {
    flex: 1,
  },
});
