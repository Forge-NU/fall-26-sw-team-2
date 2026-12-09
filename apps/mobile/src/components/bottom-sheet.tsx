import { BottomSheet as NativeSheet, Group, Host, RNHostView } from '@expo/ui/swift-ui';
import {
  presentationBackground,
  presentationCornerRadius,
  presentationDragIndicator,
} from '@expo/ui/swift-ui/modifiers';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { ToastProvider } from '@/components/ui/toast-provider';
import { SheetButton } from '@/components/ui/sheet-button';
import { sheetDismissed, sheetOpened } from '@/lib/sheet-queue';

type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Optional line under the title. */
  subtitle?: string;
  gap?: number;
  /** iOS only: called once the sheet has finished closing. */
  onDismiss?: () => void;
  /**
   * The grouped look (search Filters, MAP-06a): a gray sheet holding white
   * inset groups, a Title-sized heading and a white round close button
   */
  grouped?: boolean;
  /** Render app toasts above this native modal, rather than behind it. */
  toastHost?: boolean;
  children: ReactNode;
};

/**
 * The app's bottom sheet: Post chooser, trip chooser, Save a place, Filters,
 * Members, Edit note and the story date. On iOS it's the system sheet
 * (SwiftUI's, through @expo/ui), so it slides, follows a drag, dismisses on a
 * swipe down and sizes to its content the way iPhone sheets do. Elsewhere it's
 * a dimmed modal with the same content.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  gap = Spacing.three,
  onDismiss,
  grouped = false,
  toastHost = false,
  children,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();

  // A sheet mounted already open is presented a frame later, once its host is
  // on screen: SwiftUI ignores a sheet asked for before then
  const [hostReady, setHostReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setHostReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Counted while up, so afterSheetsClose can wait for it (iOS can't present
  // a modal route over a sheet that's still closing)
  const counted = useRef(false);
  const finished = () => {
    if (counted.current) {
      counted.current = false;
      sheetDismissed();
    }
    onDismiss?.();
  };
  useEffect(() => {
    if (visible && !counted.current) {
      counted.current = true;
      sheetOpened();
    }
  }, [visible]);
  // A sheet unmounted while up still counts as closed
  useEffect(
    () => () => {
      if (counted.current) {
        counted.current = false;
        sheetDismissed();
      }
    },
    [],
  );

  if (Platform.OS === 'ios') {
    const body = (
      <View style={[styles.nativeSheet, grouped && styles.groupedSheet, { gap }]}>
        <Heading title={title} subtitle={subtitle} grouped={grouped} onClose={onClose} />
        {children}
      </View>
    );
    return (
      // The sheet has no anchor on screen, so its host takes up no space
      <Host style={styles.host}>
        <NativeSheet
          isPresented={visible && hostReady}
          onIsPresentedChange={(presented) => {
            if (!presented) onClose();
          }}
          onDismiss={finished}
          fitToContents>
          <Group
            modifiers={[
              presentationDragIndicator('visible'),
              presentationCornerRadius(SheetTokens.radius),
              presentationBackground(grouped ? SheetTokens.grouped.background : SheetTokens.background),
            ]}>
            {/* Width from the sheet, height from the content */}
            <RNHostView matchContents={{ vertical: true }}>
              {toastHost ? <ToastProvider contained>{body}</ToastProvider> : body}
            </RNHostView>
          </Group>
        </NativeSheet>
      </Host>
    );
  }

  const content = (
    <>
      {/* Lifts the sheet above the keyboard when it has text fields:
          needs it too: edge-to-edge (SDK 58) stops the window resizing. */}
      <KeyboardAvoidingView
        behavior="height"
        style={styles.root}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View
          entering={SlideInDown.duration(220)}
          style={[
            styles.sheet,
            grouped && styles.groupedSheet,
            { gap, paddingBottom: Math.max(insets.bottom, Spacing.three) },
          ]}>
          <View style={styles.handleRow}>
            <View style={styles.handle} />
          </View>
          <Heading title={title} subtitle={subtitle} grouped={grouped} onClose={onClose} />
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={finished}>
      {toastHost ? <ToastProvider>{content}</ToastProvider> : content}
    </Modal>
  );
}

/** The Bottom sheet shell's title row: title, optional subtitle, round close button */
function Heading({ title, subtitle, grouped, onClose }: { title: string; subtitle?: string; grouped: boolean; onClose: () => void }) {
  return (
    <View style={styles.heading}>
      <View style={styles.headingText}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle && (
          <AppText variant="subhead" color="textSecondary">
            {subtitle}
          </AppText>
        )}
      </View>
      <SheetButton icon="x" accessibilityLabel="Close" onPress={onClose} onGray={grouped} />
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', width: 0, height: 0 },
  // The system draws the grabber, corners and background; this is the padding inside.
  // The system grabber sits in the top 20 points, so the title starts below it
  // The system sheet keeps its content clear of the home indicator itself
  nativeSheet: {
    paddingTop: SheetTokens.nativePaddingTop,
    paddingBottom: Spacing.three,
    paddingHorizontal: SheetTokens.paddingHorizontal,
  },
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Theme.colors.scrim,
  },
  sheet: {
    backgroundColor: SheetTokens.background,
    borderTopLeftRadius: SheetTokens.radius,
    borderTopRightRadius: SheetTokens.radius,
    paddingTop: SheetTokens.paddingTop,
    paddingHorizontal: SheetTokens.paddingHorizontal,
  },
  handleRow: {
    alignItems: 'center',
  },
  handle: {
    width: SheetTokens.handle.width,
    height: SheetTokens.handle.height,
    borderRadius: Radii.circle,
    backgroundColor: SheetTokens.handle.color,
  },
  // The Bottom sheet shell's title row: 8 above, 16 below, 12 between
  heading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.twelve,
    paddingTop: Spacing.two,
  },
  headingText: {
    flex: 1,
    gap: Spacing.one,
  },
  groupedSheet: {
    backgroundColor: SheetTokens.grouped.background,
  },
});
