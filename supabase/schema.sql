-- Hero Rush 交易區：喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次即可。
-- 玩家唔使登入：放帖時瀏覽器產生一條「修改密鑰」，之後用佢先可以改價／落架。
-- 所有寫入都經下面的函數；資料表本身對外完全唔開放。

create extension if not exists pgcrypto;

create table if not exists listings (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '30 days',
  type         text not null check (type in ('sell', 'want')),
  card_id      text not null check (char_length(card_id) between 3 and 30),
  lang         text not null default 'en' check (lang in ('en', 'zh')),
  price        numeric(10,1) check (price is null or (price >= 1 and price <= 100000)),
  qty          int not null default 1 check (qty between 1 and 99),
  condition    text check (condition in ('new', 'near', 'played')),
  area         text check (char_length(area) <= 30),
  contact_type text not null check (contact_type in ('whatsapp', 'ig', 'fb', 'telegram', 'other')),
  contact      text not null check (char_length(contact) between 2 and 120),
  nickname     text check (char_length(nickname) <= 30),
  note         text check (char_length(note) <= 200),
  status       text not null default 'active' check (status in ('active', 'done')),
  reports      int not null default 0,
  key_hash     text not null
);
-- 多卡帖（由牌組工具一鍵放帖）：items = [{"c": 卡號, "q": 數量, "p": 單價或 null}, ...]
alter table listings add column if not exists items jsonb
  check (items is null or (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60 and length(items::text) < 8000));

create index if not exists listings_card_idx on listings (card_id) where status = 'active';
create index if not exists listings_created_idx on listings (created_at desc);

-- 只准透過函數存取
alter table listings enable row level security;
revoke all on listings from anon, authenticated;

-- 公開可讀的檢視：只顯示有效帖、唔包密鑰、被檢舉 3 次自動隱藏
create or replace view public_listings with (security_invoker = false) as
  select id, created_at, updated_at, expires_at, type, card_id, lang, price, qty, condition,
         area, contact_type, contact, nickname, note, items
  from listings
  where status = 'active' and expires_at > now() and reports < 3;
grant select on public_listings to anon, authenticated;

-- 放帖（同一密鑰 10 分鐘內最多 10 個帖，防洗版）
drop function if exists create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text);
create or replace function create_listing(
  p_key text, p_type text, p_card_id text, p_lang text, p_price numeric, p_qty int,
  p_condition text, p_area text, p_contact_type text, p_contact text, p_nickname text, p_note text,
  p_items jsonb default null
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int;
begin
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

-- 修改價錢／數量／備註，並重新計 30 日有效期
create or replace function update_listing(p_id uuid, p_key text, p_price numeric, p_qty int, p_note text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  update listings set price = p_price, qty = coalesce(p_qty, qty), note = nullif(p_note, ''),
         updated_at = now(), expires_at = now() + interval '30 days'
   where id = p_id and key_hash = crypt(p_key, key_hash);
  if not found then raise exception 'not found or wrong key'; end if;
end $$;

-- 已成交／落架
create or replace function close_listing(p_id uuid, p_key text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  update listings set status = 'done', updated_at = now()
   where id = p_id and key_hash = crypt(p_key, key_hash);
  if not found then raise exception 'not found or wrong key'; end if;
end $$;

-- 檢舉（3 次自動隱藏；管理員可喺 Table Editor 把 reports 改返 0）
create or replace function report_listing(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update listings set reports = reports + 1 where id = p_id;
$$;

grant execute on function create_listing, update_listing, close_listing, report_listing to anon, authenticated;
