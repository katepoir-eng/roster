-- Board notifications go to tagged people only. @everyone reaches the whole market.
begin;

create or replace function public.tagged_people(message text, market uuid, author uuid) returns uuid[]
  language sql stable security definer set search_path = public as
$$ select array(
     select p.id from profiles p join memberships m on m.user_id = p.id and m.market_id = market
     where p.id <> author and (
       message ~* '@(everyone|all)\y'
       -- matches @Mike as well as the full name picked from the list
       or message ~* ('@' || regexp_replace(split_part(p.full_name, ' ', 1), '([^[:alnum:]])', '\\\1', 'g') || '\y')
     )) $$;
revoke execute on function public.tagged_people(text, uuid, uuid) from public, anon, authenticated;

create or replace function public.push_post() returns trigger
  language plpgsql security definer set search_path = public as
$$ declare who text;
begin
  select full_name into who from profiles where id = new.author_id;
  perform send_push(tagged_people(coalesce(new.message, ''), new.market_id, new.author_id),
    who || ' posted on the board', coalesce(nullif(new.message, ''), 'Shared a photo'), '/noticeboard');
  return new;
end $$;

-- Replies reach the people already in the conversation, plus anyone tagged.
create or replace function public.push_reply() returns trigger
  language plpgsql security definer set search_path = public as
$$ declare who text; market uuid;
begin
  select full_name into who from profiles where id = new.author_id;
  select market_id into market from threads where id = new.thread_id;
  perform send_push(array(
      select author_id from threads where id = new.thread_id and author_id <> new.author_id
      union select author_id from thread_replies where thread_id = new.thread_id and author_id <> new.author_id
      union select unnest(tagged_people(coalesce(new.message, ''), market, new.author_id))),
    who || ' replied', coalesce(nullif(new.message, ''), 'Shared a photo'), '/noticeboard');
  return new;
end $$;

commit;
