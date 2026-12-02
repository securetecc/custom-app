"use server";

import { clientScope, isRestricted } from "@/lib/auth/scope";
import { revalidatePath } from "next/cache";
import { requireOrgContext } from "@/lib/auth";
import { withRLS, type TxClient } from "@/lib/db/rls";
import { timeEntryFormSchema, type TimeEntryFormValues } from "@/lib/validations/time-entry";
import { billableHours, isOnSiteCode } from "@/lib/billing/travel";

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * The user id to record as having performed the work.
 *
 * Verified against the database rather than taken on trust: this drives the
 * commission report, so an unchecked id from the client would be a way to
 * attribute someone else's hours -- and money -- to yourself.
 */
async function resolvePerformedBy(
  tx: TxClient,
  submitted: string | null | undefined,
  fallbackUserId: string,
): Promise<string> {
  if (!submitted || submitted === fallbackUserId) return fallbackUserId;
  const user = await tx.user.findUnique({ where: { id: submitted }, select: { id: true } });
  return user?.id ?? fallbackUserId;
}

export async function createTimeEntry(
  input: TimeEntryFormValues,
  rawInput?: string,
): Promise<ActionResult> {
  const parsed = timeEntryFormSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const data = parsed.data;

  const { authUserId, appUser } = await requireOrgContext();

  try {
    await withRLS(authUserId, async (tx) => {
      await assertAssignedClient(tx, data.clientId, appUser);
      const serviceType = await tx.serviceType.findUniqueOrThrow({
        where: { id: data.serviceTypeId },
      });

      // Billing minimum and the travel rule are the DB's to decide, never the
      // form's: the minimum comes from the service type and the client's
      // service area, and travel is billed one way in area, both ways outside
      // it. durationHours stores what is BILLED; travelMinutes keeps what was
      // actually driven, so changing the rule later cannot rewrite history.
      const client = await tx.client.findUniqueOrThrow({
        where: { id: data.clientId },
        select: { serviceArea: true, isInternal: true },
      });
      // Waiving a minimum gives away revenue, so it is an admin's call and
      // the flag from a technician's form is dropped rather than refused --
      // their entry still saves, it just bills the minimum as before.
      const minimumWaived = appUser.role === "admin" && data.minimumWaived === true;
      const { hours: durationHours } = billableHours({
        workedHours: data.durationHours,
        travelMinutes: data.travelMinutes,
        serviceTypeMinimumHours: Number(serviceType.billingMinimumHours),
        serviceArea: client.serviceArea,
        isOnSite: isOnSiteCode(serviceType.code),
        waiveMinimum: minimumWaived,
      });

      await tx.timeEntry.create({
        data: {
          organizationId: appUser.organizationId,
          clientId: data.clientId,
          serviceTypeId: data.serviceTypeId,
          date: new Date(data.date),
          durationHours,
          description: data.description,
          // SecureTECC's own work is never billable, whatever the form said.
          billableStatus: client.isInternal ? "NonBillable" : data.billableStatus,
          rateOverride: data.rateOverride,
          travelMinutes: data.travelMinutes,
          minimumWaived,
          project: data.project || null,
          loggedByUserId: appUser.id,
          // Defaults to whoever is logging it. RLS scopes the lookup, so a
          // submitted id from another organisation resolves to nobody and
          // falls back to the logger rather than being written.
          performedByUserId: await resolvePerformedBy(tx, data.performedByUserId, appUser.id),
          rawInput: rawInput ?? null,
          // Presence of rawInput is already this codebase's existing signal
          // for "came from the AI/voice parser" -- source just makes it a
          // proper queryable column instead of an implicit null check.
          source: rawInput ? "Voice" : "Manual",
        },
      });
    });
  } catch (err: unknown) {
    return { ok: false, error: errorMessage(err) };
  }

  revalidatePath("/time-entries");
  return { ok: true };
}

export async function updateTimeEntry(id: string, input: TimeEntryFormValues): Promise<ActionResult> {
  const parsed = timeEntryFormSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const data = parsed.data;

  const { authUserId, appUser } = await requireOrgContext();

  try {
    await withRLS(authUserId, async (tx) => {
      await assertOwnEntry(tx, id, appUser);
      await assertAssignedClient(tx, data.clientId, appUser);
      const serviceType = await tx.serviceType.findUniqueOrThrow({
        where: { id: data.serviceTypeId },
      });
      const client = await tx.client.findUniqueOrThrow({
        where: { id: data.clientId },
        select: { serviceArea: true, isInternal: true },
      });
      // An admin decides the waiver; anyone else keeps whatever the entry
      // already had. Defaulting a technician's edit to false would quietly
      // put the minimum back on an entry an admin had deliberately waived.
      const existing = await tx.timeEntry.findUniqueOrThrow({
        where: { id },
        select: { minimumWaived: true },
      });
      const minimumWaived =
        appUser.role === "admin" ? data.minimumWaived === true : existing.minimumWaived;
      const { hours: durationHours } = billableHours({
        workedHours: data.durationHours,
        travelMinutes: data.travelMinutes,
        serviceTypeMinimumHours: Number(serviceType.billingMinimumHours),
        serviceArea: client.serviceArea,
        isOnSite: isOnSiteCode(serviceType.code),
        waiveMinimum: minimumWaived,
      });

      // RLS ("time_entries: staff can update unbilled, admin can update any")
      // is what actually blocks a technician from editing a billed entry --
      // this update will simply affect 0 rows if the policy denies it.
      await tx.timeEntry.update({
        where: { id },
        data: {
          clientId: data.clientId,
          serviceTypeId: data.serviceTypeId,
          date: new Date(data.date),
          durationHours,
          description: data.description,
          billableStatus: client.isInternal ? "NonBillable" : data.billableStatus,
          rateOverride: data.rateOverride,
          travelMinutes: data.travelMinutes,
          minimumWaived,
          // Absent (not null) means the caller never showed the field, so
          // leave whatever project the entry already had.
          ...(data.project === undefined ? {} : { project: data.project || null }),
          performedByUserId: await resolvePerformedBy(tx, data.performedByUserId, appUser.id),
        },
      });
    });
  } catch (err: unknown) {
    return { ok: false, error: errorMessage(err) };
  }

  revalidatePath("/time-entries");
  return { ok: true };
}

export async function deleteTimeEntry(id: string): Promise<ActionResult> {
  const { authUserId, appUser } = await requireOrgContext();

  try {
    await withRLS(authUserId, async (tx) => {
      // Check invoiceId explicitly first, so a technician trying to delete a
      // billed entry gets a clear message instead of a raw RLS-driven "record
      // not found" from the delete itself. Admins are still allowed through --
      // RLS ("staff can delete unbilled, admin can delete any") permits it
      // too; the UI just asks for stronger confirmation for them.
      await assertOwnEntry(tx, id, appUser);
      const entry = await tx.timeEntry.findUniqueOrThrow({ where: { id } });
      if (entry.invoiceId && appUser.role !== "admin") {
        throw new AlreadyInvoicedError();
      }
      await tx.timeEntry.delete({ where: { id } });
    });
  } catch (err: unknown) {
    return { ok: false, error: errorMessage(err) };
  }

  revalidatePath("/time-entries");
  return { ok: true };
}

class AlreadyInvoicedError extends Error {}

class NotYoursError extends Error {}

/**
 * Refuses a contractor an entry that is not theirs.
 *
 * The row-level rule allows any non-admin to change an unbilled entry, which
 * is right for a colleague and wrong for an outside pair of hands: they see
 * only their own hours, so they should only be able to change their own.
 */
async function assertOwnEntry(
  tx: TxClient,
  id: string,
  appUser: { id: string; role: string },
): Promise<void> {
  if (!isRestricted(appUser)) return;
  const entry = await tx.timeEntry.findUnique({
    where: { id },
    select: { performedByUserId: true, loggedByUserId: true },
  });
  if (!entry || (entry.performedByUserId !== appUser.id && entry.loggedByUserId !== appUser.id)) {
    throw new NotYoursError();
  }
}

/**
 * Refuses a client this person has not been assigned.
 *
 * The form only offers assigned clients, but a form is a courtesy and a
 * server action is an endpoint: the id arrives from the browser and has to be
 * checked where it is used, not where it was chosen.
 */
async function assertAssignedClient(
  tx: TxClient,
  clientId: string,
  appUser: { id: string; role: string },
): Promise<void> {
  if (!isRestricted(appUser)) return;
  const client = await tx.client.findFirst({
    where: { id: clientId, ...clientScope(appUser) },
    select: { id: true },
  });
  if (!client) throw new NotYoursError();
}

function errorMessage(err: unknown): string {
  if (err instanceof AlreadyInvoicedError) {
    return "This entry has already been invoiced — ask an admin to void the invoice first.";
  }
  if (err instanceof NotYoursError) {
    return "That belongs to someone else, or to a client you're not assigned to.";
  }
  if (err instanceof Error) {
    if (err.message.includes("Record to update not found") || err.message.includes("No record")) {
      return "This entry is already billed and can no longer be edited by a technician.";
    }
    return err.message;
  }
  return "Something went wrong.";
}
