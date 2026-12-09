import { BottomSheet as SwiftUISheet, Group, Host, RNHostView } from '@expo/ui/swift-ui';
import {
  presentationBackground,
  presentationCornerRadius,
  presentationDragIndicator,
} from '@expo/ui/swift-ui/modifiers';
import { StyleSheet } from 'react-native';

import { SheetTokens } from '@/constants/sheet-tokens';
import type { NativeSheetProps } from './native-sheet.types';

/**
 * The system sheet (SwiftUI's, through @expo/ui). Kept in an .ios file: the
 * @expo/ui/swift-ui views look up their native views when the module loads,
 * which throws on web.
 */
export function NativeSheet({ presented, grouped, onClose, onDismiss, children }: NativeSheetProps) {
  return (
    // The sheet has no anchor on screen, so its host takes up no space
    <Host style={styles.host}>
      <SwiftUISheet
        isPresented={presented}
        onIsPresentedChange={(isPresented) => {
          if (!isPresented) onClose();
        }}
        onDismiss={onDismiss}
        fitToContents>
        <Group
          modifiers={[
            presentationDragIndicator('visible'),
            presentationCornerRadius(SheetTokens.radius),
            presentationBackground(grouped ? SheetTokens.grouped.background : SheetTokens.background),
          ]}>
          {/* Width from the sheet, height from the content */}
          <RNHostView matchContents={{ vertical: true }}>{children}</RNHostView>
        </Group>
      </SwiftUISheet>
    </Host>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', width: 0, height: 0 },
});
