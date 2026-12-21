-- 登入 ID + 密碼。要先行過 auth.sql。喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
-- Supabase 設定：Authentication → Sign In / Providers → 「Confirm email」要開住（註冊要撳確認信）。
--
--   * 註冊：登入 ID、密碼、電郵（Supabase 寄確認信）。登入 ID 存喺 profiles，唔可以重複（唔分大細楷）。
--   * 登入：輸入登入 ID + 密碼 → login_email() 喺資料庫核對密碼，啱先回傳電郵，再用電郵 + 密碼登入。
--     密碼錯就回傳 null，所以唔會洩露任何人嘅電郵。同一個 ID 15 分鐘內錯 10 次會暫時鎖住。

create extension if not exists pgcrypto with schema extensions;

create table if not exists profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  login_id   text not null check (login_id ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_login_id_key on profiles (lower(login_id));
alter table profiles enable row level security;
revoke all on profiles from anon, authenticated;

-- 新帳戶：如果註冊時有 login_id 就寫入 profiles；ID 重複會令註冊失敗
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare lid text := lower(new.raw_user_meta_data ->> 'login_id');
begin
  if lid is not null then
    insert into public.profiles (user_id, login_id) values (new.id, lid);
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- 註冊前檢查 ID 有冇人用
create or replace function login_id_available(p_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select lower(p_id) ~ '^[a-z0-9_]{3,20}$' and not exists (select 1 from profiles where login_id = lower(p_id));
$$;

-- 登入失敗記錄（防止有人不停試密碼）
create table if not exists login_attempts (login_id text not null, at timestamptz not null default now());
create index if not exists login_attempts_idx on login_attempts (login_id, at);
alter table login_attempts enable row level security;
revoke all on login_attempts from anon, authenticated;

create or replace function login_email(p_id text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare e text; pw text; fails int; lid text := lower(coalesce(p_id, ''));
begin
  select count(*) into fails from login_attempts where login_id = lid and at > now() - interval '15 minutes';
  if fails >= 10 then raise exception 'too many attempts'; end if;
  select u.email, u.encrypted_password into e, pw
    from auth.users u join profiles p on p.user_id = u.id
   where p.login_id = lid;
  if e is null or pw is null or crypt(coalesce(p_password, ''), pw) <> pw then
    insert into login_attempts (login_id) values (lid);
    delete from login_attempts where at < now() - interval '1 day';
    return null;
  end if;
  return e;
end $$;

revoke all on function login_email(text, text), login_id_available(text) from public;
grant execute on function login_email(text, text), login_id_available(text) to anon, authenticated;

notify pgrst, 'reload schema';
