-- Two markets in one database (Duncan project). Safe for the old app too:
-- anything it creates is labelled automatically.
begin;

create table public.markets (
  id uuid primary key,
  name text not null,
  primary_color text,
  secondary_color text,
  logo_url text
);
insert into public.markets values
  ('d0000000-0000-4000-8000-000000000001', 'Duncan Farmers Market', '#dc2626', '#7f1d1d', '/logo-duncan.png'),
  ('c0000000-0000-4000-8000-000000000002', 'Cedar Farmers Market', '#16a34a', '#14532d', '/logo-cedar.png');

create table public.memberships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  market_id uuid not null references public.markets(id) on delete cascade,
  primary key (user_id, market_id)
);

-- The market each person is looking at right now.
alter table public.profiles add column market_id uuid not null
  default 'd0000000-0000-4000-8000-000000000001' references public.markets(id);

insert into public.memberships select id, market_id from public.profiles;
-- Only the admin starts out in both.
insert into public.memberships
  select id, 'c0000000-0000-4000-8000-000000000002' from public.profiles where role = 'admin';

create function public.current_market() returns uuid
  language sql stable security definer set search_path = public as
  $$ select coalesce((select market_id from profiles where id = auth.uid()),
                     'd0000000-0000-4000-8000-000000000001'::uuid) $$;

create function public.in_current_market(person uuid) returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from memberships where user_id = person and market_id = current_market()) $$;

alter table public.shifts  add column market_id uuid not null
  default 'd0000000-0000-4000-8000-000000000001' references public.markets(id);
alter table public.shifts  alter column market_id set default public.current_market();
alter table public.threads add column market_id uuid not null
  default 'd0000000-0000-4000-8000-000000000001' references public.markets(id);
alter table public.threads alter column market_id set default public.current_market();

-- New logins join the market on their profile.
create function public.add_first_membership() returns trigger
  language plpgsql security definer set search_path = public as
  $$ begin
       insert into memberships values (new.id, new.market_id) on conflict do nothing;
       return new;
     end $$;
create trigger add_first_membership after insert on public.profiles
  for each row execute function public.add_first_membership();

-- Nobody can switch into a market they do not belong to.
create function public.check_market_switch() returns trigger
  language plpgsql security definer set search_path = public as
  $$ begin
       if new.market_id is distinct from old.market_id
          and not exists (select 1 from memberships where user_id = new.id and market_id = new.market_id) then
         raise exception 'Not a member of that market';
       end if;
       return new;
     end $$;
create trigger check_market_switch before update on public.profiles
  for each row execute function public.check_market_switch();

alter table public.markets enable row level security;
create policy "signed in can read markets" on public.markets
  for select to authenticated using (true);
alter table public.memberships enable row level security;
create policy "read own memberships" on public.memberships
  for select to authenticated using (user_id = auth.uid());

-- "Restrictive" rules narrow the existing ones without replacing them.
create policy "this market only" on public.profiles as restrictive for select
  using (id = auth.uid() or public.in_current_market(id));
create policy "this market only" on public.shifts as restrictive for all
  using (market_id = public.current_market()) with check (market_id = public.current_market());
create policy "this market only" on public.threads as restrictive for all
  using (market_id = public.current_market()) with check (market_id = public.current_market());
create policy "this market only" on public.thread_replies as restrictive for all
  using (exists (select 1 from public.threads t where t.id = thread_id))
  with check (exists (select 1 from public.threads t where t.id = thread_id));
create policy "this market only" on public.availability as restrictive for select
  using (staff_id = auth.uid() or public.in_current_market(staff_id));
create policy "this market only" on public.swap_requests as restrictive for select
  using (requester_id = auth.uid() or exists (select 1 from public.shifts s where s.id = shift_id));

commit;
