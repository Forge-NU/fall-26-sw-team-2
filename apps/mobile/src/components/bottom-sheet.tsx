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
  closeSize?: number;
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
  closeSize = Spacing.four,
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
              <AppText variant={grouped ? 'title' : 'heading'} accessibilityRole="header">
                {title}
              </AppText>
              {subtitle && (
                <AppText variant="caption" color="placeholderGray">
                  {subtitle}
                </AppText>
              )}
            </View>
            {grouped ? (
              <IconButton
                icon="x"
                iconSize={SheetTokens.grouped.closeGlyph}
                color="neutral500"
                accessibilityLabel="Close"
                onPress={onClose}
                // A 32 point white circle, with the 44 point tap area kept
                hitSlop={(SheetTokens.grouped.closeTarget - SheetTokens.grouped.closeButton) / 2}
                style={styles.groupedClose}
              />
            ) : (
              <IconButton icon="x" iconSize={closeSize} accessibilityLabel="Close" onPress={onClose} style={styles.close} />
            )}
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
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headingText: {
    flex: 1,
    gap: Spacing.one,
  },
  // Lines the icon up with the sheet's edge instead of the button's padding
  close: {
    marginRight: -Spacing.two,
  },
  groupedSheet: {
    backgroundColor: SheetTokens.grouped.background,
  },
  groupedClose: {
    width: SheetTokens.grouped.closeButton,
    height: SheetTokens.grouped.closeButton,
    minWidth: SheetTokens.grouped.closeButton,
    minHeight: SheetTokens.grouped.closeButton,
    padding: 0,
    borderRadius: Radii.full,
    backgroundColor: SheetTokens.background,
  },
});
