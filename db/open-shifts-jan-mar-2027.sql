begin;
-- A shift with no person on it is an "Open shift".
alter table public.shifts alter column staff_id drop not null;

-- Duncan, Saturdays Jan to Mar 2027 (no market Jan 2): Mike plus open shifts, 3 per day, 8 to 3.
do $$
declare
  duncan constant uuid := 'd0000000-0000-4000-8000-000000000001';
  mike uuid; kate uuid; d date; have int;
begin
  select id into strict mike from profiles where full_name ilike 'Mike%';
  select id into strict kate from profiles where role = 'admin';
  for d in select g::date from generate_series(date '2027-01-09', date '2027-03-27', interval '7 days') g loop
    if d not in (date '2027-01-16', date '2027-01-23')
       and not exists (select 1 from shifts where date = d and staff_id = mike and market_id = duncan) then
      insert into shifts (staff_id, date, start_time, end_time, created_by, market_id)
      values (mike, d, '08:00', '15:00', kate, duncan);
    end if;
    select count(*) into have from shifts where date = d and market_id = duncan;
    insert into shifts (staff_id, date, start_time, end_time, created_by, market_id)
    select null, d, '08:00', '15:00', kate, duncan from generate_series(1, greatest(3 - have, 0));
  end loop;
end $$;
commit;

select to_char(s.date, 'Mon DD') as day, count(*) as shifts,
       count(*) filter (where s.staff_id is null) as open,
       string_agg(p.full_name, ', ') as named
from shifts s left join profiles p on p.id = s.staff_id
where s.date between '2027-01-01' and '2027-03-31' and s.market_id = 'd0000000-0000-4000-8000-000000000001'
group by s.date order by s.date;
