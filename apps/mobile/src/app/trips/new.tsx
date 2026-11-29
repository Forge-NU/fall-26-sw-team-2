import { router } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NewTripFlow } from '@/components/trips/new-trip-flow';
import { Theme } from '@/constants/theme';

// New trip (#163 REB-6): where, then when. Opens as a sheet over the app
// (presentation: modal in app/_layout.tsx), then goes to the new trip.
export default function NewTripScreen() {
  return (
    <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={styles.screen}>
      <NewTripFlow
        onClose={() => router.back()}
        onCreated={(trip) => {
          router.back();
          router.push({ pathname: '/trips/[id]', params: { id: trip.id } });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Theme.colors.background },
});
