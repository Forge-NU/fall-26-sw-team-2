import { useSignIn, useSignUp } from '@clerk/expo';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { SocialSignIn } from '@/components/auth/social-sign-in';
import { TermsLine } from '@/components/auth/terms-line';
import { AuthLayout } from '@/components/auth-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Message } from '@/components/ui/message';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { AuthTokens } from '@/constants/auth-tokens';
import { clerkErrorMessage, missingRequirementsMessage } from '@/lib/clerk-error';

type AuthMode = 'sign-in' | 'sign-up';
// form: identifier + password. verify: a code to confirm a new account or a
// new device. forgot: identifier for a reset. reset: reset code + new password.
type Step = 'form' | 'verify' | 'forgot' | 'reset';

const MIN_PASSWORD_LENGTH = 8; // Clerk's default minimum
const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters.`;
const MODES = [
  { key: 'sign-in', label: 'Sign in' },
  { key: 'sign-up', label: 'Create account' },
] as const;

const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, AuthTokens.codeLength);

export default function AuthScreen() {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [mode, setMode] = useState<AuthMode>('sign-in');
  const [step, setStep] = useState<Step>('form');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The last code sent for verification, so the same code isn't submitted twice
  const submittedCode = useRef('');

  // Returns whether the action succeeded, so the code screen can clear a wrong code
  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(clerkErrorMessage(cause, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const goTo = (next: Step) => {
    setStep(next);
    setCode('');
    submittedCode.current = '';
    setError(null);
    setNotice(null);
  };

  // A password sign-in from a new device can need an email code (Clerk's
  // device trust). Any other incomplete status is unexpected for this app.
  // Email only: phone/SMS needs a paid Clerk plan.
  const continueSignIn = async () => {
    if (signIn.status === 'complete') {
      const finalized = await signIn.finalize();
      if (finalized.error) throw finalized.error;
      return;
    }
    if (signIn.status === 'needs_client_trust' || signIn.status === 'needs_second_factor') {
      const factors = signIn.supportedSecondFactors.map((factor) => factor.strategy);
      if (!factors.includes('email_code')) {
        throw new Error('This account needs a verification method the app does not support yet.');
      }
      const sent = await signIn.mfa.sendEmailCode();
      if (sent.error) throw sent.error;
      goTo('verify');
      return;
    }
    throw new Error('The sign-in still needs another step.');
  };

  const submitForm = () =>
    run(async () => {
      if (mode === 'sign-up') {
        const created = await signUp.create({ emailAddress: identifier.trim(), password });
        if (created.error) throw created.error;
        const sent = await signUp.verifications.sendEmailCode();
        if (sent.error) throw sent.error;
        goTo('verify');
      } else {
        const result = await signIn.password({ identifier: identifier.trim(), password });
        if (result.error) throw result.error;
        await continueSignIn();
      }
    }, mode === 'sign-up' ? 'We could not create your account.' : 'We could not sign you in.');

  const verifyCode = async (entered: string) => {
    const verified = await run(async () => {
      if (mode === 'sign-up') {
        const result = await signUp.verifications.verifyEmailCode({ code: entered });
        if (result.error) throw result.error;
        if (signUp.status === 'missing_requirements') throw new Error(missingRequirementsMessage(signUp.missingFields));
        if (signUp.status !== 'complete') throw new Error('The account still needs a verification step.');
        const finalized = await signUp.finalize();
        if (finalized.error) throw finalized.error;
      } else {
        const result = await signIn.mfa.verifyEmailCode({ code: entered });
        if (result.error) throw result.error;
        await continueSignIn();
      }
    }, 'That code could not be verified.');
    // Clear it so the next full code submits by itself again
    if (!verified) {
      submittedCode.current = '';
      setCode('');
    }
  };

  const changeCode = (value: string) => {
    const next = digitsOnly(value);
    setCode(next);
    if (next.length > 0) setError(null);
  };

  // The code submits itself as soon as all six digits are in; there's no Verify
  // button. An effect rather than onChangeText, so a code that lands while a
  // resend is in flight still submits once that finishes. The ref is set
  // synchronously, so autofill firing onChangeText twice can't submit twice.
  useEffect(() => {
    if (step !== 'verify' || busy || code.length !== AuthTokens.codeLength) return;
    if (submittedCode.current === code) return;
    submittedCode.current = code;
    void verifyCode(code);
    // verifyCode is recreated each render; only these inputs should trigger a submit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, busy, code]);

  const resendCode = () =>
    run(async () => {
      const sent = step === 'reset'
        ? await signIn.resetPasswordEmailCode.sendCode()
        : mode === 'sign-up'
          ? await signUp.verifications.sendEmailCode()
          : await signIn.mfa.sendEmailCode();
      if (sent.error) throw sent.error;
      setNotice('A new code is on its way.');
    }, 'We could not resend your code.');

  const sendResetCode = () =>
    run(async () => {
      const created = await signIn.create({ identifier: identifier.trim() });
      if (created.error) throw created.error;
      // ACCT-5: an account made with Apple or Google has no password to reset
      if (!signIn.supportedFirstFactors.some((factor) => factor.strategy === 'reset_password_email_code')) {
        throw new Error('This account signs in with Apple or Google, so it has no password to reset. Use Continue with Apple or Continue with Google instead.');
      }
      const sent = await signIn.resetPasswordEmailCode.sendCode();
      if (sent.error) throw sent.error;
      setPassword('');
      goTo('reset');
    }, 'We could not send a reset code.');

  const resetPassword = () =>
    run(async () => {
      const verified = await signIn.resetPasswordEmailCode.verifyCode({ code });
      if (verified.error) throw verified.error;
      const submitted = await signIn.resetPasswordEmailCode.submitPassword({ password });
      if (submitted.error) throw submitted.error;
      await continueSignIn();
    }, 'We could not reset your password.');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setPassword('');
    goTo('form');
  };

  const passwordValid = password.length >= MIN_PASSWORD_LENGTH;
  const formReady = !!identifier.trim() && (mode === 'sign-in' ? password.length > 0 : passwordValid);
  const codeReady = code.length === AuthTokens.codeLength;
  const messages = (
    <>
      {error ? <Message type="error" text={error} /> : null}
      {notice ? <Message type="success" text={notice} /> : null}
    </>
  );
  const resendLink = <Button variant="tertiary" size="small" title="Resend code" onPress={resendCode} disabled={busy} />;

  if (step === 'verify') {
    return (
      <AuthLayout
        title="Check your inbox"
        onBack={() => goTo('form')}
        form={
          <>
            <Input
              label="Verification code"
              value={code}
              onChangeText={changeCode}
              autoFocus
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={AuthTokens.codeLength}
              error={error ?? undefined}
            />
            {notice ? <Message type="success" text={notice} /> : null}
          </>
        }
        actions={resendLink}
      />
    );
  }

  if (step === 'forgot') {
    return (
      <AuthLayout
        title="Reset your password"
        onBack={() => goTo('form')}
        form={
          <>
            <Input
              label="Email address"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
            />
            {messages}
          </>
        }
        actions={
          <Button
            variant="primary"
            title="Send reset code"
            onPress={sendResetCode}
            loading={busy}
            disabled={!identifier.trim()}
            style={styles.fullWidth}
          />
        }
      />
    );
  }

  if (step === 'reset') {
    return (
      <AuthLayout
        title="Choose a new password"
        subtitle="We sent a reset code to your email."
        onBack={() => goTo('forgot')}
        form={
          <>
            <Input
              label="Reset code"
              value={code}
              onChangeText={(value) => setCode(digitsOnly(value))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={AuthTokens.codeLength}
            />
            <Input
              label="New password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              hint={!passwordValid ? PASSWORD_HINT : undefined}
            />
            {messages}
          </>
        }
        actions={
          <>
            <Button
              variant="primary"
              title="Reset password"
              onPress={resetPassword}
              loading={busy}
              disabled={!codeReady || !passwordValid}
              style={styles.fullWidth}
            />
            {resendLink}
          </>
        }
      />
    );
  }

  return (
    <AuthLayout
      title="Your next story starts here"
      form={
        <View style={styles.formGroup}>
          <SegmentedControl shape="pill" segments={MODES} value={mode} onChange={switchMode} accessibilityLabel="Sign in or create an account" />
          <View style={styles.fields}>
            {mode === 'sign-up' ? (
              <Input
                label="Email address"
                value={identifier}
                onChangeText={setIdentifier}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                placeholder="you@example.com"
              />
            ) : (
              <Input
                label="Email or username"
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
              />
            )}
            <Input
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
              textContentType={mode === 'sign-up' ? 'newPassword' : 'password'}
              hint={mode === 'sign-up' ? PASSWORD_HINT : undefined}
            />
            {messages}
          </View>
        </View>
      }
      actions={
        <>
          <Button
            variant="primary"
            title={mode === 'sign-up' ? 'Create account' : 'Sign in'}
            onPress={submitForm}
            loading={busy}
            disabled={!formReady}
            style={styles.fullWidth}
          />
          {mode === 'sign-in' ? (
            <Button variant="tertiary" size="small" title="Forgot password?" onPress={() => goTo('forgot')} />
          ) : null}
          <SocialSignIn
            disabled={busy}
            onStart={() => {
              setError(null);
              setNotice(null);
            }}
            onError={setError}
          />
          {/* Apple and Google make an account on first use, so the line shows in both modes */}
          <TermsLine action={mode === 'sign-up' ? 'creating an account' : 'continuing'} />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  formGroup: { gap: AuthTokens.formGap },
  fields: { gap: AuthTokens.fieldGap },
  fullWidth: { alignSelf: 'stretch' },
});
