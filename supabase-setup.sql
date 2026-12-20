-- ══════════════════════════════════════════════════════════
--  RUN THIS IN: Supabase Dashboard → SQL Editor → New query
-- ══════════════════════════════════════════════════════════

-- 1. ATTENDANCE table
create table if not exists attendance (
  id          bigint generated always as identity primary key,
  day_key     text        not null,
  user_name   text        not null,
  type        text        not null,
  photo_url   text,
  time_str    text        not null,
  location    text        default '',
  ts          bigint      not null,
  favourited  boolean     default false,
  created_at  timestamptz default now(),
  unique(day_key, user_name, type)
);

-- Add location column if it doesn't exist (safe to run multiple times)
alter table attendance add column if not exists location text default '';

-- 2. JOURNAL table
create table if not exists journal (
  id          bigint generated always as identity primary key,
  day_key     text        not null,
  user_name   text        not null,
  entry_text  text        not null,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  unique(day_key, user_name)
);

-- 3. REACTIONS table  (on journal entries)
create table if not exists reactions (
  id          bigint generated always as identity primary key,
  day_key     text   not null,
  target_user text   not null,   -- whose entry was reacted to
  from_user   text   not null,   -- who reacted
  emoji       text   not null,
  created_at  timestamptz default now(),
  unique(day_key, target_user, from_user)
);

-- 4. REPLIES table
create table if not exists replies (
  id          bigint generated always as identity primary key,
  day_key     text   not null,
  target_user text   not null,
  from_user   text   not null,
  reply_text  text   not null,
  created_at  timestamptz default now()
);

-- 5. NOTIFICATIONS table
create table if not exists notifications (
  id          bigint generated always as identity primary key,
  day_key     text    not null,
  to_user     text    not null,
  from_user   text    not null,
  message     text    not null,
  is_read     boolean default false,
  created_at  timestamptz default now()
);

-- 6. FAVOURITES table
create table if not exists favourites (
  id           bigint generated always as identity primary key,
  owner_user   text   not null,   -- who saved it
  kind         text   not null,   -- "att_photo" | "entry"
  from_user    text   not null,
  day_key      text   not null,
  photo_url    text,
  att_type     text,              -- "checkin" | "checkout"
  time_str     text,
  entry_text   text,
  created_at   timestamptz default now()
);

-- 7. PHOTOS table (shared gallery — bulk uploads)
create table if not exists photos (
  id           bigint generated always as identity primary key,
  uploaded_by  text        not null,
  file_name    text        not null,
  storage_path text        not null,
  photo_url    text        not null,
  caption      text        default '',
  file_size    bigint      default 0,
  created_at   timestamptz default now()
);

-- ── Enable Realtime on all tables (safe to run multiple times) ──
do $$
begin
  begin alter publication supabase_realtime add table attendance;   exception when others then null; end;
  begin alter publication supabase_realtime add table notifications; exception when others then null; end;
  begin alter publication supabase_realtime add table journal;       exception when others then null; end;
  begin alter publication supabase_realtime add table reactions;     exception when others then null; end;
  begin alter publication supabase_realtime add table replies;       exception when others then null; end;
  begin alter publication supabase_realtime add table photos;         exception when others then null; end;
end $$;

-- ── Row Level Security: allow all (PIN-protected app) ──
alter table attendance    enable row level security;
alter table journal        enable row level security;
alter table reactions      enable row level security;
alter table replies        enable row level security;
alter table notifications  enable row level security;
alter table favourites     enable row level security;

alter table photos         enable row level security;

create policy "allow all" on attendance    for all using (true) with check (true);
create policy "allow all" on journal        for all using (true) with check (true);
create policy "allow all" on reactions      for all using (true) with check (true);
create policy "allow all" on replies        for all using (true) with check (true);
create policy "allow all" on notifications  for all using (true) with check (true);
create policy "allow all" on favourites     for all using (true) with check (true);
create policy "allow all" on photos         for all using (true) with check (true);


-- ══════════════════════════════════════════════════════════
--  PHOTOS STORAGE BUCKET
--  Run this, OR create it manually in the Supabase Dashboard:
--  Storage → New bucket → Name: "gallery-photos" → Public: ON
-- ══════════════════════════════════════════════════════════

-- insert into storage.buckets (id, name, public)
-- values ('gallery-photos', 'gallery-photos', true)
-- on conflict (id) do nothing;

-- Allow anyone to read/write (PIN-protected app)
-- create policy "gallery public read"  on storage.objects for select using ( bucket_id = 'gallery-photos' );
-- create policy "gallery public insert" on storage.objects for insert with check ( bucket_id = 'gallery-photos' );
-- create policy "gallery public delete" on storage.objects for delete using ( bucket_id = 'gallery-photos' );
