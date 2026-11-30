import { z } from "zod";

const baseClientSchema = z.object({
  name: z.string().min(1, "Company name is required"),
  shortName: z
    .string()
    .min(1, "Short name is required")
    .max(20, "Keep it short — this becomes part of the invoice number")
    .regex(/^[A-Za-z0-9-]+$/, "Letters, numbers, and hyphens only"),
  /// Whoever owns the business. Renamed from contactName -- it was standing in
  /// for two different people, and the one who signs the contract is rarely
  /// the one who pays the invoice.
  ownerName: z.string().optional().or(z.literal("")),
  /// Who billing correspondence is addressed to, when that isn't the owner.
  billingContactName: z.string().optional().or(z.literal("")),
  email: z.string().email("Enter a valid email").optional().or(z.literal("")),
  phone: z.string().optional().or(z.literal("")),
  address1: z.string().optional().or(z.literal("")),
  address2: z.string().optional().or(z.literal("")),
  cityStateZip: z.string().optional().or(z.literal("")),
  billingType: z.enum(["Hourly", "Retainer"]),
  /// How often this client should be invoiced. Drives the dashboard reminder,
  /// not the invoice generator -- Tony still decides when to raise one.
  billingCadence: z.enum(["Monthly", "Quarterly"]),
  // No transform here on purpose: a zod .transform() makes the resolver's
  // pre-validation (input) type diverge from its post-validation (output)
  // type, which breaks useForm<ClientFormValues>'s single-type assumption.
  // NaN (from an emptied number input) and undefined are normalized to null
  // where this value is actually used (see clients/actions.ts).
  billingRate: z.union([z.number(), z.nan()]).optional(),
  /// A rate change already agreed but not yet in force -- everyone moving to
  /// $125/hr on 1 Jan 2027, say. Applied automatically to entries dated on or
  /// after the date, so nobody has to remember to edit every client that
  /// morning, and back-dated work still bills at the rate of its own day.
  scheduledRate: z.union([z.number(), z.nan()]).optional(),
  scheduledRateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").nullable(),
  /// Inside the normal service area, or outside it. Decides the on-site
  /// minimum and whether travel bills one way or both.
  serviceArea: z.enum(["InArea", "OutOfArea"]),
  /// "How did you hear about us?", answered at intake before work is
  /// scheduled. Empty means it was never recorded, which pays no bounty --
  /// see lib/bounty/qualify.ts.
  leadSource: z
    .enum([
      "Website",
      "GoogleBusinessProfile",
      "SEO",
      "Campaign",
      "Referral",
      "ExistingClient",
      "ReturningClient",
      "Legacy",
      "Other",
    ])
    .nullable(),
  leadSourceNote: z.string().nullable(),
  /// Opens the twelve-month bounty window. Left blank, the first payment
  /// opens it instead.
  relationshipStartedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
    .nullable(),
  // No `.default()` here for the same reason billingRate has no transform:
  // it would make the resolver's input type optional while the output type
  // stays required, which useForm<ClientFormValues> can't reconcile. The
  // form component supplies the default via useForm's defaultValues instead.
  activeStatus: z.boolean(),
  /// SecureTECC's own work. Entries against it are never billable.
  isInternal: z.boolean(),
  notes: z.string().optional().or(z.literal("")),
});

/**
 * A scheduled rate needs both halves, or it does nothing.
 *
 * The rate only applies when BOTH a figure and a date are present, so either
 * one alone is a silent no-op: the form saves, the page shows the value back,
 * and nothing ever changes on the invoice. Two clients sat like that for
 * months with a date and no rate, and were still billing the old figure in
 * January while everyone else moved -- which nobody would have noticed until
 * the money was wrong.
 */
const hasNumber = (v: number | undefined): boolean => v !== undefined && !Number.isNaN(v);

export const clientFormSchema = baseClientSchema
  .refine((v) => !(v.scheduledRateFrom !== null && !hasNumber(v.scheduledRate)), {
    message: "Add the new rate, or clear the date — a date on its own never takes effect.",
    path: ["scheduledRate"],
  })
  .refine((v) => !(hasNumber(v.scheduledRate) && v.scheduledRateFrom === null), {
    message: "Add the date it starts, or clear the rate — a rate with no date never takes effect.",
    path: ["scheduledRateFrom"],
  });

export type ClientFormValues = z.infer<typeof clientFormSchema>;
