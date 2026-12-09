import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { useWindowInsets } from '@/components/connectivity-provider';

import { StoryComposer } from '@/components/story/story-composer';
import { Theme } from '@/constants/theme';

// Post story (CREATE-02), full screen over the tabs from the post chooser.
// Leaving unmounts it, so the next story starts from a fresh draft.
export default function NewStoryScreen() {
  // Padded from the app's insets rather than a SafeAreaView: inside a
  // fullScreenModal the SafeAreaView doesn't see the status bar, so the
  // header ended up under the clock
  const insets = useWindowInsets();
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StoryComposer
        onDismiss={leave}
        // The story keeps uploading in the background; a toast says when it's posted
        onPosted={leave}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Theme.colors.background },
});
