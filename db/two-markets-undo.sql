-- Puts the database back to one market. Run only if something is wrong.
begin;
drop policy "this market only" on public.profiles;
drop policy "this market only" on public.shifts;
drop policy "this market only" on public.threads;
drop policy "this market only" on public.thread_replies;
drop policy "this market only" on public.availability;
drop policy "this market only" on public.swap_requests;
drop trigger add_first_membership on public.profiles;
drop trigger check_market_switch on public.profiles;
alter table public.shifts drop column market_id;
alter table public.threads drop column market_id;
alter table public.profiles drop column market_id;
drop function public.add_first_membership(), public.check_market_switch(),
  public.in_current_market(uuid), public.current_market();
drop table public.memberships, public.markets;
commit;
