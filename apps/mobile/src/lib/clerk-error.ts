// Clerk API errors carry a readable longMessage per problem; prefer that over
// the generic top-level message.
export function clerkErrorMessage(cause: unknown, fallback: string) {
  const errors = (cause as { errors?: { longMessage?: string; message?: string }[] })?.errors;
  const first = errors?.[0];
  if (first) return first.longMessage ?? first.message ?? fallback;
  return cause instanceof Error ? cause.message : fallback;
}

/** What the sign-up still needs when the Clerk instance asks for more than the app collects */
export function missingRequirementsMessage(fields: readonly string[]) {
  // The app collects an email (and a password, for email sign-up). If the
  // Clerk instance requires more (e.g. a name), turn that off under User &
  // authentication in the Clerk Dashboard.
  return `Clerk also requires: ${fields.join(', ')}. Turn these off in the Clerk Dashboard (User & authentication).`;
}
