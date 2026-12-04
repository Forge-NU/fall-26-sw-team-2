import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BucketItemResponse } from 'shared-types';

import { MAX_BUCKET_NOTE_LENGTH } from '@/api/bucket';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { noteLength, noteToSend, noteTooLong } from '@/lib/bucket';

const T = TripPageTokens.bucket;

type EditNoteSheetProps = {
  /** The place whose note is being edited; null keeps the sheet closed */
  item: BucketItemResponse | null;
  onClose: () => void;
  /** The trimmed note, or null to clear it */
  onSave: (item: BucketItemResponse, note: string | null) => void;
};

/**
 * SHARE-09a: the note on a place you added to the bucket. Saving closes the
 * sheet at once; the list shows the new note and puts the old one back if
 * the request fails.
 */
export function EditNoteSheet({ item, onClose, onSave }: EditNoteSheetProps) {
  // The last place stays in the sheet while it fades out
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);

  return (
    <BottomSheet visible={item !== null} onClose={onClose} title="Edit note" subtitle={shown?.location.name}>
      {/* A new place starts from its own note */}
      {shown ? <NoteForm key={shown.id} item={shown} onSave={onSave} /> : null}
    </BottomSheet>
  );
}

function NoteForm({ item, onSave }: { item: BucketItemResponse; onSave: EditNoteSheetProps['onSave'] }) {
  const [note, setNote] = useState(item.note ?? '');
  const length = noteLength(note);
  const tooLong = noteTooLong(note);
  const unchanged = noteToSend(note) === item.note;

  return (
    <>
      <View style={styles.field}>
        <Input
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="What should everyone know?"
          multiline
          autoFocus
          textAlignVertical="top"
          error={tooLong ? `Keep it to ${MAX_BUCKET_NOTE_LENGTH} characters.` : undefined}
          style={styles.input}
        />
        <AppText
          variant="footnote"
          color={tooLong ? 'error' : 'textSecondary'}
          style={styles.counter}
          accessibilityLabel={`${length} of ${MAX_BUCKET_NOTE_LENGTH} characters`}>
          {`${length} / ${MAX_BUCKET_NOTE_LENGTH}`}
        </AppText>
      </View>
      <Button
        title="Save note"
        variant="primary"
        disabled={tooLong || unchanged}
        onPress={() => onSave(item, noteToSend(note))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: T.sheetGap },
  input: { minHeight: T.noteInputMinHeight },
  counter: { alignSelf: 'flex-end' },
});
