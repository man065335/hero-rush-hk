-- 交易帖上載卡牌相片。喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
-- 要先行過 schema.sql 同 turnstile.sql。
--
-- 做法：
--   * Storage bucket「listing-photos」：公開可睇，每張最多 1 MB，只收 JPEG／WebP。
--   * 瀏覽器會先將相片縮細（長邊 1600px）再上載，順手清走相片入面嘅 GPS／拍攝資料。
--   * 訪客只可以「新增」相片，唔可以列出、覆蓋或者刪除任何相片。
--   * 檔名係隨機 32 位 hex 資料夾 + 0–3 號，例如 3f9c…a1/0.jpg；帖入面只可以引用真係存在嘅相。
--   * 每個帖最多 4 張相；帖被檢舉 3 次隱藏時，相片亦唔會再喺網站顯示。
--   * 要刪相：Supabase → Storage → listing-photos，揀相刪除。

-- 1. bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 1048576, array['image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 2. 訪客只可以上載（insert），而且檔名要符合格式
drop policy if exists "listing photos: anon upload" on storage.objects;
create policy "listing photos: anon upload" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'listing-photos' and name ~ '^[0-9a-f]{32}/[0-3]\.(jpg|webp)$');

-- 3. 帖子加相片欄
alter table listings add column if not exists photos text[]
  check (photos is null or (cardinality(photos) between 1 and 4
         and array_to_string(photos, ',') ~ '^[0-9a-f]{32}/[0-3]\.(jpg|webp)(,[0-9a-f]{32}/[0-3]\.(jpg|webp))*$'));

-- 4. 公開檢視加 photos（新欄要放最後；保持 security_invoker = false，唔好撳 Autofix）
create or replace view public_listings with (security_invoker = false) as
  select id, created_at, updated_at, expires_at, type, card_id, lang, price, qty, condition,
         area, contact_type, contact, nickname, note, items, photos
  from listings
  where status = 'active' and expires_at > now() and reports < 3;
grant select on public_listings to anon, authenticated;

-- 5. 放帖：多咗 p_photos（Turnstile 照舊）
drop function if exists create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text);
create or replace function create_listing(
  p_key text, p_type text, p_card_id text, p_lang text, p_price numeric, p_qty int,
  p_condition text, p_area text, p_contact_type text, p_contact text, p_nickname text, p_note text,
  p_items jsonb default null, p_ts text default null, p_photos text[] default null
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int;
begin
  if not verify_turnstile(p_ts) then raise exception 'captcha failed'; end if;
  if char_length(coalesce(p_key, '')) < 20 then raise exception 'bad key'; end if;
  if cardinality(p_photos) = 0 then p_photos := null; end if;
  -- 相片一定要係真係上載咗嘅檔案
  if p_photos is not null and (select count(*) from storage.objects
      where bucket_id = 'listing-photos' and name = any(p_photos)) <> cardinality(p_photos) then
    raise exception 'bad photos';
  end if;
  select count(*) into recent from listings
   where created_at > now() - interval '10 minutes' and key_hash = crypt(p_key, key_hash);
  if recent >= 10 then raise exception 'too many posts, try later'; end if;
  insert into listings (type, card_id, lang, price, qty, condition, area, contact_type, contact, nickname, note, items, photos, key_hash)
  values (p_type, p_card_id, p_lang, p_price, least(coalesce(p_qty, 1), 99), nullif(p_condition, ''), nullif(p_area, ''),
          p_contact_type, p_contact, nullif(p_nickname, ''), nullif(p_note, ''), p_items, p_photos, crypt(p_key, gen_salt('bf')))
  returning id into new_id;
  return new_id;
end $$;
grant execute on function create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text, text[]) to anon, authenticated;

notify pgrst, 'reload schema';
