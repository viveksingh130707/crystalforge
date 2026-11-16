-- CrystalForge account data. Ownership is always tied to auth.uid().
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  display_name text not null default '',
  avatar_url text,
  email text,
  institution text,
  course_or_role text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);
create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  preferred_units text not null default 'metric' check (preferred_units in ('metric', 'imperial')),
  notification_preferences jsonb not null default '{"email": false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.login_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('sign_in', 'sign_out')),
  event_time timestamptz not null default now(),
  authentication_provider text not null default 'email',
  success_status boolean not null default true
);
create table if not exists public.saved_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id text not null,
  material_name text not null default '',
  saved_at timestamptz not null default now(),
  notes text not null default '',
  unique (user_id, material_id)
);
create table if not exists public.prediction_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id text,
  prediction_inputs jsonb not null,
  prediction_results jsonb not null,
  model_name text not null,
  model_version text not null,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create table if not exists public.generated_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prediction_id uuid,
  material_id text,
  report_format text not null check (report_format in ('pdf', 'csv')),
  storage_path text not null,
  created_at timestamptz not null default now(),
  check ((prediction_id is not null)::int + (material_id is not null)::int = 1),
  foreign key (user_id, prediction_id)
    references public.prediction_history(user_id, id) on delete cascade
);
create table if not exists public.user_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_type text not null,
  resource_type text,
  resource_id text,
  created_at timestamptz not null default now()
);

create index if not exists login_history_user_time_idx on public.login_history(user_id, event_time desc);
create index if not exists saved_materials_user_time_idx on public.saved_materials(user_id, saved_at desc);
create index if not exists prediction_history_user_time_idx on public.prediction_history(user_id, created_at desc);
create index if not exists generated_reports_user_time_idx on public.generated_reports(user_id, created_at desc);
create index if not exists user_activity_user_time_idx on public.user_activity(user_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists user_preferences_set_updated_at on public.user_preferences;
create trigger user_preferences_set_updated_at before update on public.user_preferences for each row execute function public.set_updated_at();

create or replace function public.create_user_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, display_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.email)
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute function public.create_user_profile();

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.login_history enable row level security;
alter table public.saved_materials enable row level security;
alter table public.prediction_history enable row level security;
alter table public.generated_reports enable row level security;
alter table public.user_activity enable row level security;
revoke all on public.profiles, public.user_preferences, public.login_history, public.saved_materials, public.prediction_history, public.generated_reports, public.user_activity from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.user_preferences to authenticated;
grant select, insert on public.login_history to authenticated;
grant select, insert, update, delete on public.saved_materials to authenticated;
grant select, insert, delete on public.prediction_history to authenticated;
grant select, insert on public.generated_reports to authenticated;
grant select, insert on public.user_activity to authenticated;

create policy profiles_read_own on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy preferences_read_own on public.user_preferences for select to authenticated using (user_id = (select auth.uid()));
create policy preferences_insert_own on public.user_preferences for insert to authenticated with check (user_id = (select auth.uid()));
create policy preferences_update_own on public.user_preferences for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy login_history_read_own on public.login_history for select to authenticated using (user_id = (select auth.uid()));
create policy login_history_insert_own on public.login_history for insert to authenticated with check (user_id = (select auth.uid()));
create policy saved_materials_read_own on public.saved_materials for select to authenticated using (user_id = (select auth.uid()));
create policy saved_materials_insert_own on public.saved_materials for insert to authenticated with check (user_id = (select auth.uid()));
create policy saved_materials_update_own on public.saved_materials for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy saved_materials_delete_own on public.saved_materials for delete to authenticated using (user_id = (select auth.uid()));
create policy predictions_read_own on public.prediction_history for select to authenticated using (user_id = (select auth.uid()));
create policy predictions_insert_own on public.prediction_history for insert to authenticated with check (user_id = (select auth.uid()));
create policy predictions_delete_own on public.prediction_history for delete to authenticated using (user_id = (select auth.uid()));
create policy reports_read_own on public.generated_reports for select to authenticated using (user_id = (select auth.uid()));
create policy reports_insert_own on public.generated_reports for insert to authenticated with check (user_id = (select auth.uid()));
create policy activity_read_own on public.user_activity for select to authenticated using (user_id = (select auth.uid()));
create policy activity_insert_own on public.user_activity for insert to authenticated with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false)
on conflict (id) do update set public = false;
insert into storage.buckets (id, name, public) values ('reports', 'reports', false)
on conflict (id) do update set public = false;
create policy avatars_read_own on storage.objects for select to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_insert_own on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_update_own on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete_own on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy reports_read_own on storage.objects for select to authenticated using (bucket_id = 'reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy reports_insert_own on storage.objects for insert to authenticated with check (bucket_id = 'reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy reports_delete_own on storage.objects for delete to authenticated using (bucket_id = 'reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
