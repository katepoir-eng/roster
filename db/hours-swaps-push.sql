begin;

-- 1. Roles: new accounts are always staff, and only managers change roles.
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as
$$ begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', 'New User'), 'staff');
  return new;
end $$;

create function public.my_role() returns text
  language sql stable security definer set search_path = public as
  $$ select role from profiles where id = auth.uid() $$;

create function public.guard_role() returns trigger
  language plpgsql security definer set search_path = public as
$$ begin
  -- auth.uid() is null only in the Supabase dashboard
  if new.role is distinct from old.role and auth.uid() is not null then
    if coalesce(my_role(), '') not in ('admin','manager')
       or ((new.role = 'admin' or old.role = 'admin') and my_role() <> 'admin') then
      raise exception 'You are not allowed to change roles';
    end if;
  end if;
  return new;
end $$;
create trigger guard_role before update on public.profiles
  for each row execute function public.guard_role();

-- The sign-up trigger does not need this, and it let a signed-in user add any profile.
drop policy if exists "Allow trigger to insert profiles" on public.profiles;

-- 2. Actual hours worked
create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  market_id uuid not null default public.current_market() references public.markets(id),
  shift_id uuid references public.shifts(id) on delete set null,
  work_date date not null,
  start_time time not null,
  end_time time not null,
  break_minutes int not null default 0,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time),
  check (break_minutes >= 0 and break_minutes < extract(epoch from (end_time - start_time)) / 60)
);
create unique index one_report_per_shift on public.time_entries (staff_id, shift_id) where shift_id is not null;
alter table public.time_entries enable row level security;
create policy "own hours" on public.time_entries for all to authenticated
  using (staff_id = auth.uid()) with check (staff_id = auth.uid());
create policy "managers see and fix hours" on public.time_entries for all to authenticated
  using (public.my_role() in ('admin','manager')) with check (public.my_role() in ('admin','manager'));
create policy "this market only" on public.time_entries as restrictive for all
  using (market_id = public.current_market()) with check (market_id = public.current_market());

create table public.pay_settings (
  market_id uuid primary key default public.current_market() references public.markets(id),
  period_start date not null
);
alter table public.pay_settings enable row level security;
create policy "read pay settings" on public.pay_settings for select to authenticated
  using (market_id = public.current_market());
create policy "managers set pay settings" on public.pay_settings for all to authenticated
  using (market_id = public.current_market() and public.my_role() in ('admin','manager'))
  with check (market_id = public.current_market() and public.my_role() in ('admin','manager'));

-- 3. Swaps and hand-overs
alter table public.swap_requests
  add column kind text not null default 'takeover' check (kind in ('takeover','swap')),
  add column target_shift_id uuid references public.shifts(id) on delete cascade,
  add column target_answer text check (target_answer in ('yes','no'));

create policy "only for your own shift" on public.swap_requests as restrictive for insert
  with check (status = 'pending' and target_answer is null
    and exists (select 1 from public.shifts s where s.id = shift_id and s.staff_id = auth.uid())
    and (target_shift_id is null
         or exists (select 1 from public.shifts t where t.id = target_shift_id and t.staff_id = target_staff_id)));
create policy "cancel own pending request" on public.swap_requests for delete to authenticated
  using (requester_id = auth.uid() and status = 'pending');

create function public.answer_swap(request uuid, yes boolean) returns void
  language plpgsql security definer set search_path = public as
$$ declare r swap_requests; who text;
begin
  update swap_requests set target_answer = case when yes then 'yes' else 'no' end, updated_at = now()
   where id = request and target_staff_id = auth.uid() and status = 'pending' returning * into r;
  if not found then raise exception 'This request is no longer waiting for you'; end if;
  select full_name into who from profiles where id = auth.uid();
  insert into notifications (user_id, title, message)
    select p.id, 'Swap answer', who || case when yes then ' said yes' else ' said no' end || '. See swap requests.'
    from profiles p join memberships m on m.user_id = p.id and m.market_id = current_market()
    where p.role in ('admin','manager') or p.id = r.requester_id;
end $$;

create function public.decide_swap(request uuid, approve boolean) returns void
  language plpgsql security definer set search_path = public as
$$ declare r swap_requests; s shifts; t shifts; what text;
begin
  if coalesce(my_role(), '') not in ('admin','manager') then raise exception 'Managers only'; end if;
  select * into r from swap_requests where id = request and status = 'pending' for update;
  if not found then raise exception 'This request was already decided'; end if;
  select * into s from shifts where id = r.shift_id and market_id = current_market() for update;
  if not found then raise exception 'That shift is not in this market'; end if;
  if approve then
    if r.target_staff_id is null then raise exception 'No colleague was chosen on this request'; end if;
    if s.staff_id <> r.requester_id then raise exception 'The shift has changed hands since this was requested'; end if;
    if r.kind = 'swap' then
      select * into t from shifts where id = r.target_shift_id for update;
      if not found or t.staff_id <> r.target_staff_id then raise exception 'The other shift has changed since this was requested'; end if;
      update shifts set staff_id = r.requester_id, is_recurring = false where id = t.id;
    end if;
    -- not recurring, so a one-off swap is not copied into next month
    update shifts set staff_id = r.target_staff_id, is_recurring = false where id = s.id;
  end if;
  update swap_requests set status = case when approve then 'approved' else 'declined' end, updated_at = now() where id = r.id;
  what := case when r.kind = 'swap' then 'Shift swap' else 'Shift hand-over' end
          || ' for ' || to_char(s.date, 'Dy FMDD Mon') || case when approve then ' was approved.' else ' was declined.' end;
  insert into notifications (user_id, title, message)
    select u, case when approve then 'Approved ✓' else 'Declined' end, what
    from unnest(array[r.requester_id, r.target_staff_id]) u where u is not null;
end $$;

-- 4. Phone notifications
create extension if not exists pg_net;
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "own devices" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- A shared phone moves to whoever signed in last.
create function public.save_device(p_endpoint text, p_key text, p_auth text) returns void
  language sql security definer set search_path = public as
$$ insert into push_subscriptions (endpoint, user_id, p256dh, auth)
   select p_endpoint, auth.uid(), p_key, p_auth where auth.uid() is not null
   on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth $$;

create function public.send_push(people uuid[], title text, body text, link text) returns void
  language plpgsql security definer set search_path = public as
$$ declare devices jsonb;
begin
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth)))
    into devices from push_subscriptions where user_id = any(people);
  if devices is null then return; end if;
  perform net.http_post(url := 'https://roster-ten-tau.vercel.app/api/push',
    body := jsonb_build_object('devices', devices, 'title', title, 'body', left(body, 180), 'link', link));
exception when others then null; -- a push problem must never block saving
end $$;
revoke execute on function public.send_push(uuid[], text, text, text) from public, anon, authenticated;

create function public.push_alert() returns trigger
  language plpgsql security definer set search_path = public as
$$ begin
  perform send_push(array[new.user_id], new.title, new.message, '/me');
  return new;
end $$;
create trigger push_alert after insert on public.notifications
  for each row execute function public.push_alert();

create function public.push_post() returns trigger
  language plpgsql security definer set search_path = public as
$$ declare who text;
begin
  select full_name into who from profiles where id = new.author_id;
  perform send_push(array(select user_id from memberships where market_id = new.market_id and user_id <> new.author_id),
    who || ' posted on the board', coalesce(nullif(new.message, ''), 'Shared a photo'), '/noticeboard');
  return new;
end $$;
create trigger push_post after insert on public.threads
  for each row execute function public.push_post();

create function public.push_reply() returns trigger
  language plpgsql security definer set search_path = public as
$$ declare who text;
begin
  select full_name into who from profiles where id = new.author_id;
  perform send_push(array(
      select author_id from threads where id = new.thread_id and author_id <> new.author_id
      union select author_id from thread_replies where thread_id = new.thread_id and author_id <> new.author_id),
    who || ' replied', coalesce(nullif(new.message, ''), 'Shared a photo'), '/noticeboard');
  return new;
end $$;
create trigger push_reply after insert on public.thread_replies
  for each row execute function public.push_reply();

commit;
