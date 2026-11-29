import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { LocationPicker } from '@/components/location/location-picker';
import { StoryDateSheet } from '@/components/story/story-date-sheet';
import { TripChooserSheet } from '@/components/trip-chooser-sheet';
import { NewTripSheet } from '@/components/trips/new-trip-flow';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { GlassChip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { Media } from '@/components/ui/media';
import { ScreenHeader } from '@/components/ui/screen-header';
import { useToast } from '@/components/ui/toast-provider';
import { StoryTokens } from '@/constants/story-tokens';
import { Spacing, Theme, Typography } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';
import { useStoryComposer } from '@/hooks/use-story-composer';
import { formatDate, formatDateRange, tripDayNumber } from '@/utils/local-date';

const T = StoryTokens.composer;

type Sheet = 'trip' | 'new-trip' | 'date' | null;

/**
 * Post story (CREATE-02/03). A story with a trip always stays on it, so the
 * only choices are the photo, text, location, trip and story date. Posting
 * hands the story to the background upload queue.
 */
export function StoryComposer({ onDismiss, onPosted }: { onDismiss: () => void; onPosted: () => void }) {
  const composer = useStoryComposer();
  const { showToast } = useToast();
  const [editingText, setEditingText] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  // iOS can't present a modal while another is still dismissing, so going
  // from the trip chooser to New trip waits for the chooser to close
  const [sheetAfterClose, setSheetAfterClose] = useState<Sheet>(null);

  const { trip, storyDate } = composer;
  const tripsFailed = !trip && Boolean(composer.tripsError);

  async function pickPhoto(source: 'camera' | 'library') {
    const result = await composer.pickPhoto(source);
    if (result === 'denied') {
      Alert.alert(
        source === 'camera' ? 'Camera access is off' : 'Photo access is off',
        'Turn it on for Yuji in Settings to add a photo.',
      );
    } else if (result === 'failed') {
      Alert.alert("Couldn't use that photo", 'Try another one.');
    }
  }

  return (
    <>
      <View style={styles.header}>
        <ScreenHeader title="Post story" left={{ icon: 'x', label: 'Discard story', onPress: onDismiss }} />
      </View>

      <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.media}>
          {composer.photo ? (
            <Media seed="story-draft" url={composer.photo.uri} style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.emptyMedia]}>
              <Icon name="image" size={IconSizes.placeholder} color="placeholderGray" />
            </View>
          )}
          <View style={styles.chips}>
            <GlassChip leadingIcon="camera" label="Camera" onPress={() => void pickPhoto('camera')} />
            <GlassChip leadingIcon="images" label="Photos" onPress={() => void pickPhoto('library')} />
            <GlassChip leadingIcon="type" label="Add text" onPress={() => setEditingText(true)} />
          </View>
          <View style={styles.textArea}>
            {editingText ? (
              <View style={styles.textLabel}>
                <Input
                  variant="bare"
                  accessibilityLabel="Story text"
                  value={composer.text}
                  onChangeText={composer.setText}
                  maxLength={composer.textMax}
                  autoFocus
                  onBlur={() => setEditingText(false)}
                  placeholder="Add text"
                  style={styles.textInput}
                  returnKeyType="done"
                />
              </View>
            ) : composer.text.trim() ? (
              <View style={styles.textLabel}>
                <AppText variant="headline">{composer.text.trim()}</AppText>
              </View>
            ) : null}
            <View style={styles.editChip}>
              <GlassChip
                leadingIcon="pencil"
                label={composer.photoStatus === 'preparing' ? 'Preparing photo…' : 'Edit text'}
                onPress={() => setEditingText(true)}
              />
            </View>
          </View>
        </View>

        <Field label="Location">
          {/* The label above is the field's label, so the picker's own is off */}
          <LocationPicker label="" placeholder="Add a location" trip={trip} value={composer.location} onChange={composer.setLocation} />
        </Field>

        <Field label="Trip">
          <FieldButton
            icon="calendar-days"
            iconColor="coral500"
            title={trip?.title ?? (tripsFailed ? "Couldn't load your trips" : composer.tripsLoading ? 'Loading your trips…' : 'No trip')}
            subtitle={trip ? formatDateRange(trip.startDate, trip.endDate) : tripsFailed ? 'Tap to try again' : undefined}
            accessibilityLabel={trip ? `Trip: ${trip.title}. Change trip` : 'Choose a trip'}
            onPress={() => (tripsFailed ? composer.reloadTrips() : setSheet('trip'))}
          />
        </Field>

        {trip ? (
          <Field label="Story date">
            <FieldButton
              icon="calendar"
              title={`${formatDate(storyDate)} · Day ${tripDayNumber(trip.startDate, storyDate)}`}
              accessibilityLabel={`Story date: ${formatDate(storyDate)}. Change date`}
              onPress={() => setSheet('date')}
            />
          </Field>
        ) : null}

        <Button
          title="Post story"
          size="large"
          filled
          disabled={!composer.canPost}
          loading={composer.posting}
          onPress={() => {
            if (composer.post()) onPosted();
          }}
          style={styles.post}
        />
      </ScrollView>

      <TripChooserSheet
        visible={sheet === 'trip'}
        trips={composer.trips}
        selectedId={trip?.id ?? null}
        onSelect={(id) => {
          composer.selectTrip(id);
          setSheet(null);
        }}
        onPostWithoutTrip={() => {
          composer.selectTrip(null);
          setSheet(null);
        }}
        onCreateTrip={() => {
          if (Platform.OS === 'ios') {
            setSheetAfterClose('new-trip');
            setSheet(null);
          } else {
            setSheet('new-trip');
          }
        }}
        onClose={() => setSheet(null)}
        onDismiss={() => {
          if (sheetAfterClose) setSheet(sheetAfterClose);
          setSheetAfterClose(null);
        }}
      />
      <NewTripSheet
        visible={sheet === 'new-trip'}
        onClose={() => setSheet(null)}
        onCreated={(created) => {
          setSheet(null);
          if (!composer.adoptNewTrip(created)) {
            showToast({
              message: "Stories go on trips happening today, so this story isn't on it.",
              variant: 'info',
            });
          }
        }}
      />
      <StoryDateSheet
        visible={sheet === 'date'}
        trip={trip}
        value={storyDate}
        onConfirm={(date) => {
          composer.setStoryDate(date);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <AppText variant="footnote" color="textSecondary">
        {label}
      </AppText>
      {children}
    </View>
  );
}

// A bordered field that opens a sheet: icon, one or two lines, chevron-down
function FieldButton({
  icon,
  iconColor = 'neutral700',
  title,
  subtitle,
  accessibilityLabel,
  onPress,
}: {
  icon: IconName;
  iconColor?: 'coral500' | 'neutral700';
  title: string;
  subtitle?: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.fieldBox, pressed && styles.pressed]}>
      <Icon name={icon} size={IconSizes.row} color={iconColor} />
      <View style={styles.fieldText}>
        <AppText variant="body" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" color="textSecondary" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <Icon name="chevron-down" size={IconSizes.accessory} color="neutral700" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: Spacing.three },
  editor: { gap: Spacing.three, padding: Spacing.three },
  media: {
    height: T.mediaHeight,
    justifyContent: 'space-between',
    padding: Spacing.twelve,
    borderRadius: T.mediaRadius,
    overflow: 'hidden',
  },
  emptyMedia: { backgroundColor: T.mediaBackground, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', justifyContent: 'space-between' },
  textArea: { gap: Spacing.two, alignItems: 'flex-start' },
  textLabel: {
    maxWidth: '100%',
    paddingHorizontal: Spacing.twelve,
    paddingVertical: Spacing.two,
    borderRadius: T.textLabelRadius,
    backgroundColor: T.textLabelBackground,
  },
  textInput: { ...Typography.headline, color: Theme.colors.text, minWidth: Spacing.six * 2 },
  editChip: { alignSelf: 'flex-start' },
  field: { gap: Spacing.two },
  fieldBox: {
    minHeight: T.fieldMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingHorizontal: Spacing.twelve,
    paddingVertical: Spacing.two,
    borderRadius: T.fieldRadius,
    borderWidth: 1,
    borderColor: T.fieldBorder,
  },
  fieldText: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  post: { alignSelf: 'stretch', marginTop: Spacing.two },
});
