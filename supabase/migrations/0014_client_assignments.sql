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

-- Written as DO blocks so the whole file can be run twice without error.
DO $$ BEGIN
  ALTER TABLE "client_assignments"
    ADD CONSTRAINT "client_assignments_clientId_fkey"
    FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "client_assignments"
    ADD CONSTRAINT "client_assignments_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Same posture as every other tenant table. The comparison goes through
-- current_org_id() and is_admin() rather than auth.uid() directly: authUserId
-- is text and auth.uid() is a uuid, and those helpers already hold the cast
-- (see supabase/migrations/0001_rls_policies.sql).
ALTER TABLE "client_assignments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_assignments: staff read within org" ON "client_assignments";
CREATE POLICY "client_assignments: staff read within org"
  ON "client_assignments" FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = "clientId" AND c."organizationId" = public.current_org_id()
    )
  );

-- Only an admin hands a client out. The app enforces this too; this is the
-- half a crafted request cannot get round.
DROP POLICY IF EXISTS "client_assignments: admin writes" ON "client_assignments";
CREATE POLICY "client_assignments: admin writes"
  ON "client_assignments" FOR ALL
  TO authenticated
  USING (
    public.is_admin()
    AND EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = "clientId" AND c."organizationId" = public.current_org_id()
    )
  )
  WITH CHECK (
    public.is_admin()
    AND EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = "clientId" AND c."organizationId" = public.current_org_id()
    )
  );
