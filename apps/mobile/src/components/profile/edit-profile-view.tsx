import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { UserResponse } from 'shared-types';

import { getErrorMessage } from '@/api/client';
import { getMyProfile, updateMe } from '@/api/profiles';
import { queryKeys } from '@/api/query-keys';
import { AppText } from '@/components/ui/app-text';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarTokens } from '@/constants/avatar-tokens';
import { ProfileTokens } from '@/constants/profile-tokens';
import { Spacing } from '@/constants/theme';
import { usePhotoUpload } from '@/hooks/use-photo-upload';
import { confirmAction } from '@/lib/confirm';
import { useSetCurrentUser } from '@/lib/current-user';
import { displayName } from '@/lib/display-name';
import { hasChanges, MAX_NAME_LENGTH, nameChanges, nameError, type ProfileDraft } from '@/lib/edit-profile';
import { choosePhoto, takePhoto, type PickedPhoto, type PickPhotoResult } from '@/lib/media/pick-photo';
import { preparePhoto } from '@/lib/media/prepare-photo';
import { showProfilePhotoChoices } from '@/lib/profile-photo-actions';
import { showToast } from '@/lib/toast';

class AvatarUploadError extends Error {}

function leave() {
  if (router.canGoBack()) router.back();
  else router.navigate('/profile');
}

/**
 * Edit profile (PROF-06), a sheet over the profile: your photo and name, with
 * Cancel and Save. Nothing is saved, or uploaded, until you tap Save.
 * Delete account is in Settings.
 */
export function EditProfileView() {
  const me = useQuery({ queryKey: queryKeys.myProfile, queryFn: ({ signal }) => getMyProfile(signal) });

  if (!me.data) {
    return (
      <Screen
        header={<EditHeader onCancel={leave} />}
        loading={me.isPending}
        loadingFallback={<EditProfileSkeleton />}
        error={me.error}
        onRetry={() => void me.refetch()}
        errorWhat="your profile"
      />
    );
  }
  // Keyed so a profile that changes elsewhere starts a fresh draft
  return <EditProfileForm key={me.data.id} profile={me.data} />;
}

type EditHeaderProps = {
  onCancel: () => void;
  cancelDisabled?: boolean;
  save?: { onPress: () => void; disabled: boolean; loading: boolean };
};

function EditHeader({ onCancel, cancelDisabled, save }: EditHeaderProps) {
  return (
    <ScreenHeader
      title="Edit profile"
      left={<Button title="Cancel" variant="tertiary" size="small" disabled={cancelDisabled} onPress={onCancel} />}
      right={
        <Button
          title="Save"
          variant="primary"
          size="small"
          onPress={save?.onPress ?? (() => {})}
          disabled={save?.disabled ?? true}
          loading={save?.loading}
        />
      }
    />
  );
}

function EditProfileForm({ profile }: { profile: UserResponse }) {
  const queryClient = useQueryClient();
  const setCurrentUser = useSetCurrentUser();
  const avatarUpload = usePhotoUpload('avatar');
  // The last photo uploaded, so retrying a failed save doesn't upload it again
  const uploaded = useRef<{ uri: string; s3Key: string } | null>(null);
  const [draft, setDraft] = useState<ProfileDraft & { avatar?: PickedPhoto | null }>({
    firstName: profile.firstName,
    lastName: profile.lastName,
  });
  const [preparing, setPreparing] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  // A save can finish after the sheet is gone, and leaving then would close
  // the screen under it
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const firstNameError = nameError(draft.firstName, true);
  const lastNameError = nameError(draft.lastName, false);
  const dirty = hasChanges(profile, draft);

  const save = useMutation({
    // The screen shows its own toasts, including for a failed upload
    meta: { toast: false },
    mutationFn: async () => {
      let avatarKey: string | null | undefined;
      if (draft.avatar) {
        if (uploaded.current?.uri !== draft.avatar.uri) {
          const [result] = (await avatarUpload.upload([draft.avatar])) ?? [];
          if (!result) throw new AvatarUploadError();
          uploaded.current = { uri: draft.avatar.uri, s3Key: result.s3Key };
        }
        avatarKey = uploaded.current.s3Key;
      } else if (draft.avatar === null) {
        avatarKey = null;
      }
      return updateMe({ ...nameChanges(profile, draft), ...(avatarKey !== undefined && { avatarKey }) });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.myProfile, updated);
      setCurrentUser(updated);
      // Your name and avatar are inside every trip, post, story and list you
      // appear in, so refetch everything rather than chase each cache entry.
      void queryClient.invalidateQueries({
        predicate: ({ queryKey: [first, second] }) => !(first === 'me' && second === 'profile'),
      });
      showToast({ message: 'Profile updated', variant: 'success' });
      if (!mounted.current) return;
      // guarded is still true until this re-renders, so let this leave through
      disablePrevention();
      leave();
    },
    onError: (error) => {
      const message = error instanceof AvatarUploadError ? "Couldn't upload your photo. Try again." : getErrorMessage(error);
      showToast({ message, variant: 'error' });
    },
  });

  const busy = save.isPending || preparing;
  // Every way out (Cancel, the iOS swipe down, Android's back) asks before
  // dropping unsaved edits, and none of them can leave mid-save
  const guarded = (dirty && !save.isSuccess) || busy;

  // PROF-07b
  const disablePrevention = usePreventRemove(guarded, ({ repeat }) => {
    if (busy) return;
    confirmAction({
      title: 'Discard changes?',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      destructive: true,
      onConfirm: repeat,
    });
  });

  async function applyPicked(pick: () => Promise<PickPhotoResult>) {
    const result = await pick();
    if (result.status === 'denied') {
      showToast({ message: 'Allow photo access in Settings to change your photo.', variant: 'error' });
      return;
    }
    if (result.status !== 'picked') return;
    setPreparing(true);
    try {
      const photo = await preparePhoto(result.photo, { square: true });
      setDraft((current) => ({ ...current, avatar: photo }));
    } catch {
      showToast({ message: "Couldn't use that photo. Try another one.", variant: 'error' });
    } finally {
      setPreparing(false);
    }
  }

  // PROF-07a
  function changePhoto() {
    showProfilePhotoChoices({
      hasPhoto: draft.avatar === undefined ? Boolean(profile.avatarUrl) : draft.avatar !== null,
      onTake: () => void applyPicked(() => takePhoto({ square: true })),
      onChoose: () => void applyPicked(() => choosePhoto({ square: true })),
      onRemove: () => setDraft((d) => ({ ...d, avatar: null })),
    });
  }

  function submit() {
    setShowErrors(true);
    if (firstNameError || lastNameError || !dirty || busy) return;
    save.mutate();
  }

  const avatarUri = draft.avatar === undefined ? profile.avatarUrl : (draft.avatar?.uri ?? null);
  const name = displayName({ ...draft, username: profile.username });

  return (
    <Screen
      scroll
      keyboardInsets
      header={
        <EditHeader
          onCancel={leave}
          cancelDisabled={save.isPending}
          save={{ onPress: submit, disabled: !dirty || preparing, loading: save.isPending }}
        />
      }>
      <View style={styles.avatarBlock}>
        <Avatar name={name} uri={avatarUri} size="large" />
        {/* The only way to change the photo: the avatar itself isn't a button */}
        <Button title="Change photo" variant="tertiary" size="small" disabled={busy} loading={preparing} onPress={changePhoto} />
        {save.isPending && avatarUpload.state === 'uploading' ? (
          <AppText variant="caption" color="textSecondary">
            Uploading photo · {Math.round(avatarUpload.progress * 100)}%
          </AppText>
        ) : null}
      </View>

      <View style={styles.card}>
        {profile.username ? (
          <AppText variant="footnote" color="textSecondary">
            @{profile.username}
          </AppText>
        ) : null}
        <Input
          label="First name"
          value={draft.firstName}
          onChangeText={(firstName) => setDraft((d) => ({ ...d, firstName }))}
          error={showErrors ? firstNameError : undefined}
          maxLength={MAX_NAME_LENGTH + 10}
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          editable={!save.isPending}
        />
        <Input
          label="Last name"
          value={draft.lastName}
          onChangeText={(lastName) => setDraft((d) => ({ ...d, lastName }))}
          error={showErrors ? lastNameError : undefined}
          maxLength={MAX_NAME_LENGTH + 10}
          autoComplete="family-name"
          textContentType="familyName"
          returnKeyType="done"
          onSubmitEditing={submit}
          editable={!save.isPending}
        />
      </View>
    </Screen>
  );
}

function EditProfileSkeleton() {
  const avatar = AvatarTokens.sizes.large.diameter;
  return (
    <>
      <View style={styles.avatarBlock}>
        <Skeleton circle width={avatar} height={avatar} />
        <Skeleton width="30%" />
      </View>
      <View style={styles.card}>
        <Skeleton width="25%" />
        <Skeleton height={Spacing.fortyEight} />
        <Skeleton height={Spacing.fortyEight} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  avatarBlock: { alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.two },
  card: {
    backgroundColor: ProfileTokens.editCard.background,
    borderRadius: ProfileTokens.editCard.radius,
    padding: Spacing.three,
    gap: Spacing.twelve,
  },
});
