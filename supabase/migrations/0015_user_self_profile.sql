-- Let people edit their own profile row.
--
-- `users` had exactly two policies: everyone in the org may READ the roster,
-- and an admin may write it. There was no policy for writing your OWN row, so
-- for a non-admin every self-service write to `users` matched zero rows and
-- came back as Prisma's "No record was found for an update." That is three
-- screens, not one: saving your working hours (timeZone, jobTitle, offline
-- after, note, estimated hours), saving your profile (name, photo, birthday)
-- and toggling your own email notifications. It went unnoticed because until
-- now every account that had signed in was an admin.
--
-- The catch is that RLS is row-level: a policy that lets you update your own
-- row lets you update any COLUMN of it, `role` included, and a contractor who
-- can set their own role to admin is a worse bug than the one being fixed.
-- Postgres has no column-level RLS, so the column rule lives in a trigger
-- instead, and the policy only decides which ROW you may touch.

-- ============================================================================
-- The column rule
-- ============================================================================

create or replace function public.users_guard_self_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- No signed-in user: a migration, a seed script or the service role, each
  -- of which connects as a privileged role and is trusted by definition.
  -- RLS does not apply to them either, so neither does this.
  if auth.uid() is null then
    return new;
  end if;

  -- An admin manages the roster; that is what the roster screen is for.
  if public.is_admin() then
    return new;
  end if;

  -- Everyone else is editing their own row (the policy below guarantees the
  -- row is theirs) and may change only what is theirs to change. Raised, not
  -- silently reverted: the app never sends these columns on a self-service
  -- path, so this only ever fires on a real attempt, and a write that claims
  -- to have succeeded while discarding half of itself is worse than an error.
  if new.id is distinct from old.id
    or new."organizationId" is distinct from old."organizationId"
    or new."authUserId" is distinct from old."authUserId"
    or new.email is distinct from old.email
    or new.role is distinct from old.role
    or new."usesPlatform" is distinct from old."usesPlatform"
    or new."isBbzStudio" is distinct from old."isBbzStudio"
    or new."canDelegateTasks" is distinct from old."canDelegateTasks"
    or new."createdAt" is distinct from old."createdAt"
  then
    raise exception 'Only an admin can change that part of a profile.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace trigger users_guard_self_update
  before update on public.users
  for each row
  execute function public.users_guard_self_update();

-- ============================================================================
-- The row rule
-- ============================================================================

-- Policies are OR'd, so the existing admin policy is untouched: this only
-- adds the one row a non-admin was missing -- their own.
do $$
begin
  create policy "users: staff can update own row"
    on public.users for update
    to authenticated
    using (
      id = public.current_app_user_id()
      and "organizationId" = public.current_org_id()
    )
    with check (
      id = public.current_app_user_id()
      and "organizationId" = public.current_org_id()
    );
exception
  when duplicate_object then null;
end
$$;
