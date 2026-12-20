-- 交易區防洗版：放帖同檢舉要通過 Cloudflare Turnstile。
-- 喺 schema.sql 之後，於 Supabase → SQL Editor 貼上成個檔案按 Run 一次。
-- 資料庫會自己向 Cloudflare 驗證 token，所以就算有人跳過網站直接 call API 都要過 Turnstile。
-- 未存入 Turnstile secret key 之前唔會驗證（方便逐步上線）；存入之後就一定要有有效 token。

create extension if not exists http with schema extensions;

-- 私人設定：對外完全唔開放
create table if not exists private_settings (k text primary key, v text not null);
alter table private_settings enable row level security;
revoke all on private_settings from anon, authenticated;

create or replace function verify_turnstile(p_token text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare secret text; res extensions.http_response;
begin
  select v into secret from private_settings where k = 'turnstile_secret';
  if secret is null then return true; end if;              -- 未設定 = 唔驗證
  if char_length(coalesce(p_token, '')) < 10 then return false; end if;
  select * into res from extensions.http_post(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    'secret=' || extensions.urlencode(secret) || '&response=' || extensions.urlencode(p_token),
    'application/x-www-form-urlencoded');
  return res.status = 200 and coalesce((res.content::jsonb ->> 'success')::boolean, false);
exception when others then
  return false;                                            -- Cloudflare 連唔到就當失敗
end $$;
revoke all on function verify_turnstile(text) from public, anon, authenticated;

-- 放帖：多咗 p_ts（Turnstile token）
drop function if exists create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb);
create or replace function create_listing(
  p_key text, p_type text, p_card_id text, p_lang text, p_price numeric, p_qty int,
  p_condition text, p_area text, p_contact_type text, p_contact text, p_nickname text, p_note text,
  p_items jsonb default null, p_ts text default null
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int;
begin
  if not verify_turnstile(p_ts) then raise exception 'captcha failed'; end if;
  if char_length(coalesce(p_key, '')) < 20 then raise exception 'bad key'; end if;
  select count(*) into recent from listings
   where created_at > now() - interval '10 minutes' and key_hash = crypt(p_key, key_hash);
  if recent >= 10 then raise exception 'too many posts, try later'; end if;
  insert into listings (type, card_id, lang, price, qty, condition, area, contact_type, contact, nickname, note, items, key_hash)
  values (p_type, p_card_id, p_lang, p_price, least(coalesce(p_qty, 1), 99), nullif(p_condition, ''), nullif(p_area, ''),
          p_contact_type, p_contact, nullif(p_nickname, ''), nullif(p_note, ''), p_items, crypt(p_key, gen_salt('bf')))
  returning id into new_id;
  return new_id;
end $$;

-- 檢舉：都要過 Turnstile，防止有人用程式將所有帖檢舉到隱藏
drop function if exists report_listing(uuid);
create or replace function report_listing(p_id uuid, p_ts text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not verify_turnstile(p_ts) then raise exception 'captcha failed'; end if;
  update listings set reports = reports + 1 where id = p_id;
end $$;

grant execute on function create_listing, report_listing to anon, authenticated;
notify pgrst, 'reload schema';
