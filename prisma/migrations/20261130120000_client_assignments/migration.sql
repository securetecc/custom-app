-- Which clients a non-admin may work on. Empty to begin with: every existing
-- account is an admin, and admins are not listed here.
CREATE TABLE IF NOT EXISTS "client_assignments" (
  "id"        TEXT NOT NULL,
  "clientId"  TEXT NOT NULL,
  "userId"    TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "client_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "client_assignments_clientId_userId_key"
  ON "client_assignments" ("clientId", "userId");
CREATE INDEX IF NOT EXISTS "client_assignments_userId_idx"
  ON "client_assignments" ("userId");

ALTER TABLE "client_assignments"
  ADD CONSTRAINT "client_assignments_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_assignments"
  ADD CONSTRAINT "client_assignments_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same posture as every other tenant table: the app scopes by assignment,
-- and RLS keeps one organization's rows away from another's.
ALTER TABLE "client_assignments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_assignments_rw" ON "client_assignments";
CREATE POLICY "client_assignments_rw" ON "client_assignments"
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM "clients" c
      JOIN "users" u ON u."organizationId" = c."organizationId"
      WHERE c."id" = "client_assignments"."clientId"
        AND u."authUserId" = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "clients" c
      JOIN "users" u ON u."organizationId" = c."organizationId"
      WHERE c."id" = "client_assignments"."clientId"
        AND u."authUserId" = auth.uid()
    )
  );
