-- Run once in the DUNCAN project: Supabase > SQL Editor > New query.
-- Only adds things. No existing posts, shifts or logins are changed.
alter table public.threads        add column if not exists image_url text;
alter table public.thread_replies add column if not exists image_url text;

insert into storage.buckets (id, name, public)
values ('noticeboard', 'noticeboard', true)
on conflict (id) do nothing;

create policy "noticeboard upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'noticeboard' and (storage.foldername(name))[1] = auth.uid()::text);
