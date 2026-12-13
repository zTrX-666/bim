/* =========================================================
   ПМ.03 · BIM и Renga — схема Supabase
   Выполнить целиком в Supabase → SQL Editor → New query → Run.
   Повторный запуск безопасен: объекты создаются или заменяются.
   ========================================================= */

/* ---------- 1. Профили ---------- */

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default 'Гость',
  email text,
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  last_page text,
  constraint profiles_nickname_len check (char_length(btrim(nickname)) between 1 and 32),
  constraint profiles_last_page_len check (last_page is null or char_length(last_page) <= 128)
);

/* ---------- 2. Прогресс ---------- */

create table if not exists public.progress (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  trainer jsonb not null default '{}'::jsonb,
  cards jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '{}'::jsonb,
  exam_date date,
  updated_at timestamptz not null default now()
);

create index if not exists profiles_last_seen_idx on public.profiles (last_seen desc);
create index if not exists profiles_role_idx on public.profiles (role);
create index if not exists progress_updated_at_idx on public.progress (updated_at desc);

/* ---------- 3. Служебные функции ---------- */

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.touch_progress_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists progress_touch_updated_at on public.progress;
create trigger progress_touch_updated_at
before insert or update on public.progress
for each row execute function public.touch_progress_updated_at();

/* Отметка присутствия: время и последняя страница ставятся на сервере. */
create or replace function public.touch_profile(p_page text default null)
returns void
language sql
security invoker
set search_path = public
as $$
  update public.profiles
  set last_seen = now(),
      last_page = case
        when p_page is null or btrim(p_page) = '' then last_page
        else left(btrim(p_page), 128)
      end
  where id = auth.uid();
$$;

/* ---------- 4. Создание профиля при регистрации ---------- */

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  auto_nickname text;
begin
  auto_nickname := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'nickname'), ''),
    case
      when new.email is not null and btrim(new.email) <> '' then split_part(new.email, '@', 1)
      else 'Гость-' || substr(new.id::text, 1, 4)
    end
  );

  insert into public.profiles (id, nickname, email, role)
  values (new.id, left(auto_nickname, 32), new.email, 'student')
  on conflict (id) do nothing;

  insert into public.progress (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

/* Если email пользователя изменили через Supabase Auth — обновить профиль. */
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set email = new.email
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_change on auth.users;
create trigger on_auth_user_email_change
after update of email on auth.users
for each row execute function public.handle_user_email_change();

/* ---------- 5. Защита полей профиля ---------- */

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  /* SQL Editor, service_role и служебные операции Auth работают без JWT. */
  if auth.uid() is null then
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Нельзя изменить id профиля';
  end if;

  if new.email is distinct from old.email and not public.is_admin() then
    raise exception 'Email может менять только администратор';
  end if;

  if new.role is distinct from old.role then
    if not public.is_admin() then
      raise exception 'Роль может менять только администратор';
    end if;

    if old.id = auth.uid() and new.role <> 'admin' then
      raise exception 'Нельзя снять роль администратора с себя';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields
before update on public.profiles
for each row execute function public.protect_profile_fields();

/* ---------- 6. RLS: профили ---------- */

alter table public.profiles enable row level security;

drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin
on public.profiles for select
to authenticated
using (auth.uid() = id or public.is_admin());

drop policy if exists profiles_insert_own_student on public.profiles;
create policy profiles_insert_own_student
on public.profiles for insert
to authenticated
with check (
  auth.uid() = id
  and role = 'student'
  and (email is null or email = auth.jwt() ->> 'email')
);

drop policy if exists profiles_update_own_or_admin on public.profiles;
create policy profiles_update_own_or_admin
on public.profiles for update
to authenticated
using (auth.uid() = id or public.is_admin())
with check (auth.uid() = id or public.is_admin());

/* ---------- 7. RLS: прогресс ---------- */

alter table public.progress enable row level security;

drop policy if exists progress_select_own_or_admin on public.progress;
create policy progress_select_own_or_admin
on public.progress for select
to authenticated
using (auth.uid() = user_id or public.is_admin());

drop policy if exists progress_insert_own_or_admin on public.progress;
create policy progress_insert_own_or_admin
on public.progress for insert
to authenticated
with check (auth.uid() = user_id or public.is_admin());

drop policy if exists progress_update_own_or_admin on public.progress;
create policy progress_update_own_or_admin
on public.progress for update
to authenticated
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

/* ---------- 8. Права ---------- */

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.progress to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.touch_profile(text) to authenticated;

/* ---------- 9. Заполнение для уже существующих пользователей ---------- */

insert into public.profiles (id, nickname, email, role)
select
  u.id,
  left(
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'nickname'), ''),
      case
        when u.email is not null and btrim(u.email) <> '' then split_part(u.email, '@', 1)
        else 'Гость-' || substr(u.id::text, 1, 4)
      end
    ),
    32
  ),
  u.email,
  'student'
from auth.users u
on conflict (id) do nothing;

insert into public.progress (user_id)
select p.id
from public.profiles p
on conflict (user_id) do nothing;

/* =========================================================
   10. ПЕРВЫЙ АДМИН

   1) Authentication → Users → Add user:
      email, пароль, включить Auto Confirm User.
   2) Здесь раскомментировать и выполнить, подставив свой email:

   update public.profiles
   set role = 'admin'
   where email = 'admin@example.com';

   Проверка:
   select id, nickname, email, role from public.profiles order by created_at;

   Дальше роль можно менять прямо в admin.html.
   ========================================================= */
