/**
 * What a non-admin is allowed to see, in one place.
 *
 * Every list in the app that can show another person's work asks here rather
 * than writing its own filter. That is the whole point of the file: the first
 * version of this scoping was a `role === "contractor"` check copied into five
 * pages, and the sixth page -- the invoice PDF route -- was simply forgotten,
 * so an id in the URL fetched anyone's invoice. A rule that lives in one
 * function cannot be half-applied.
 *
 * The shape of the rule:
 *
 *   CLIENTS      the ones an admin has assigned to them, and no others.
 *   TIME ENTRIES their own, within those clients.
 *   INVOICES     the ones carrying their own time.
 *   TASKS        the ones assigned to them.
 *
 * Assignment decides which clients exist for them; their own work decides what
 * they see inside one. Two people on the same client never see each other's
 * hours, which is the reason the two rules are separate rather than one.
 */

/** Just the fields the rules need, so callers can pass whatever they hold. */
export type Scoped = { id: string; role: string };

/**
 * Admins see everything; everyone else is scoped.
 *
 * Phrased as "not admin" on purpose. A list of restricted roles would have to
 * be found and edited every time a role is added, and forgetting means the new
 * role silently sees the whole book of business.
 */
export function isRestricted(user: Scoped): boolean {
  return user.role !== "admin";
}

/** Clients this person may work on at all. */
export function clientScope(user: Scoped) {
  return isRestricted(user) ? { assignments: { some: { userId: user.id } } } : {};
}

/**
 * Time entries this person may see.
 *
 * Their own, by either route -- work they performed, or work they typed in for
 * somebody else. Both are theirs in the sense that matters: they already know
 * what is in them.
 */
export function timeEntryScope(user: Scoped) {
  return isRestricted(user)
    ? { OR: [{ performedByUserId: user.id }, { loggedByUserId: user.id }] }
    : {};
}

/** Invoices this person may see: the ones carrying their own time. */
export function invoiceScope(user: Scoped) {
  return isRestricted(user)
    ? { timeEntries: { some: { performedByUserId: user.id } } }
    : {};
}

/** Tasks this person may see: the ones assigned to them, by either route. */
export function taskScope(user: Scoped) {
  return isRestricted(user)
    ? {
        OR: [
          { assignedToUserId: user.id },
          { assignees: { some: { userId: user.id } } },
        ],
      }
    : {};
}

/**
 * Whether this person may reach the money pages that belong to running the
 * business rather than doing the work: recurring charges, reimbursable
 * charges, and the settings behind them.
 */
export function canSeeCharges(user: Scoped): boolean {
  return !isRestricted(user);
}
