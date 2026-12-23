-- Run once in Supabase SQL Editor. Enable email and Google in Auth and
-- allow the Hawkeye origin in Redirect URLs. Configure VITE_SUPABASE_URL
-- and VITE_SUPABASE_PUBLISHABLE_KEY in Vercel, then redeploy.
create table public.hawkeye_runs (
 id uuid primary key,
 owner uuid not null references auth.users(id) on delete cascade,
 record jsonb not null
);
create index hawkeye_runs_owner on public.hawkeye_runs(owner);
alter table public.hawkeye_runs enable row level security;
revoke all on public.hawkeye_runs from public, anon;
grant select,insert,update,delete on public.hawkeye_runs to authenticated;
create policy own_runs on public.hawkeye_runs for all to authenticated
 using ((select auth.uid())=owner) with check ((select auth.uid())=owner);
