import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';

import { PostChooserSheet } from '@/components/post-chooser-sheet';
import { afterSheetsClose } from '@/lib/sheet-queue';
import { Palette } from '@/constants/theme';

/**
 * The native tab bar (#160 REB-2). Post sits in the middle but is never
 * selected: it's `disabled`, so the native side blocks the selection and still
 * sends `tabPress`, which opens the chooser. Web has no native bar and uses
 * `_layout.web.tsx`.
 */
export default function TabsLayout() {
  const [chooserOpen, setChooserOpen] = useState(false);

  return (
    <>
      <NativeTabs minimizeBehavior="never" tintColor={Palette.coral}>
        <NativeTabs.Trigger name="(feed)">
          <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
          <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="saved">
          <NativeTabs.Trigger.Icon sf={{ default: 'bookmark', selected: 'bookmark.fill' }} md="bookmark" />
          <NativeTabs.Trigger.Label>Saved</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="post"
          disabled
          accessibilityLabel="Post"
          listeners={{ tabPress: () => setChooserOpen(true) }}>
          {/* Coral in every state, so it keeps its own colors instead of the bar's tint */}
          <NativeTabs.Trigger.Icon src={require('@/assets/images/tabs/post.png')} renderingMode="original" />
          <NativeTabs.Trigger.Label>Post</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {/* The map runs edge to edge and places its own cards above the bar */}
        <NativeTabs.Trigger name="maps" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
          <NativeTabs.Trigger.Label>Maps</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile">
          <NativeTabs.Trigger.Icon sf={{ default: 'person', selected: 'person.fill' }} md="person" />
          <NativeTabs.Trigger.Label>My Profile</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>

      <PostChooserSheet
        visible={chooserOpen}
        onClose={() => setChooserOpen(false)}
        onCreateTrip={() => {
          setChooserOpen(false);
          // Both open as modals, which iOS only presents once the sheet is gone
          afterSheetsClose(() => router.push('/trips/new'));
        }}
        onPostStory={() => {
          setChooserOpen(false);
          afterSheetsClose(() => router.push('/story/new'));
        }}
      />
    </>
  );
}
