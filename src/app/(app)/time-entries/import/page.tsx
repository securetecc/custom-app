import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TimeEntryCsvImport } from "@/components/app/time-entry-csv-import";

export default async function TimeEntryImportPage() {
  // The importer names any client by short name, and its actions are
  // admin-only -- the page should not offer what it cannot do.
  await requireAdmin();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import time entries</h1>
        <p className="text-muted-foreground">
          Upload a CSV to bulk-create time entries. Nothing is written until you confirm.
        </p>
      </div>

      <TimeEntryCsvImport />

      <div>
        <Button variant="ghost" render={<Link href="/time-entries" />}>
          ← Back to time entries
        </Button>
      </div>
    </div>
  );
}
