import { Stack } from 'expo-router';

import { Palette } from '@/constants/theme';

/**
 * Profile tab stack: your profile, Settings, and the profiles and follow lists
 * pushed from it. Edit profile is a sheet over them (PROF-06).
 */
export default function ProfileLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Palette.warmWhite } }}>
      <Stack.Screen name="edit" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
