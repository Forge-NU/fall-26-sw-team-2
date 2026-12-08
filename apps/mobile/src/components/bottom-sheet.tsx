import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { ToastProvider } from '@/components/ui/toast-provider';
import { IconButton } from '@/components/ui/icon-button';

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

/** Dimmed modal sheet shared by the Post chooser and the story composer pickers. */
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

  const content = (
    <>
      {/* Lifts the sheet above the keyboard when it has text fields. Android
          needs it too: edge-to-edge (SDK 58) stops the window resizing. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
            <IconButton
              icon="x"
              iconSize={SheetTokens.close.glyph}
              color="neutral500"
              accessibilityLabel="Close"
              onPress={onClose}
              // A 32 point circle (bg/subtle, or white on a grouped sheet), with the 44 point tap area kept
              hitSlop={(SheetTokens.close.target - SheetTokens.close.button) / 2}
              style={[styles.close, grouped && styles.groupedClose]}
            />
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onDismiss}>
      {toastHost ? <ToastProvider>{content}</ToastProvider> : content}
    </Modal>
  );
}

const styles = StyleSheet.create({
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
  close: {
    width: SheetTokens.close.button,
    height: SheetTokens.close.button,
    minWidth: SheetTokens.close.button,
    minHeight: SheetTokens.close.button,
    padding: 0,
    borderRadius: Radii.full,
    backgroundColor: SheetTokens.close.background,
  },
  groupedSheet: {
    backgroundColor: SheetTokens.grouped.background,
  },
  groupedClose: {
    backgroundColor: SheetTokens.background,
  },
});
