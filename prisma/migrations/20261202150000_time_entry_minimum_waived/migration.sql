-- Lets an admin bill an entry exactly as worked, below the billing minimum.
--
-- The minimum is still the default: an on-site visit costs a drive whether it
-- takes ten minutes or an hour. But Tony has to be able to bill half an hour
-- when he says half an hour, and until now the server raised it to one.
--
-- Recorded as a flag rather than simply letting the hours through, so an
-- entry showing 0.5 against a one-hour minimum says the minimum was waived on
-- purpose instead of reading as a billing error on every later audit.
--
-- Defaults false, so every existing entry keeps the minimum it was billed at.
alter table public.time_entries
  add column if not exists "minimumWaived" boolean not null default false;
