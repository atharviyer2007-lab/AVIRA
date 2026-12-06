export function resolveAdminTargetId(matches: Array<{ id: number; emailVerifiedAt: Date | string | null }>): number {
  if (matches.length !== 1) {
    throw new Error(matches.length ? "That email matches multiple accounts; no role was changed." : "No AVIRA account has that email yet. Have the user create and verify an account first.");
  }
  const target = matches[0];
  if (!target?.emailVerifiedAt) throw new Error("The account email is not verified; no role was changed.");
  const id = target.id;
  if (!Number.isSafeInteger(id) || id! < 1) throw new Error("The matched account has an invalid identifier; no role was changed.");
  return id!;
}
