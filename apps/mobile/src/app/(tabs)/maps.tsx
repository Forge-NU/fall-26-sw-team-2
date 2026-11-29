import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';

import ExploreScreen from '@/components/explore/explore-screen';
import { useFirstFocus } from '@/hooks/use-first-focus';

/**
 * The Maps tab. Native tabs render every tab at launch, so the map (and its
 * location prompt) waits until the tab is first opened. The bottom safe area
 * includes the tab bar, which keeps the map's cards and sheets above it.
 */
export default function MapsTab() {
  const opened = useFirstFocus();
  return (
    <SafeAreaView edges={{ bottom: true }} style={styles.screen}>
      {opened ? <ExploreScreen /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
