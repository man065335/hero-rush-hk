-- 登入功能：放帖一定要登入（Supabase Auth）。要先行過 schema.sql、turnstile.sql、photos.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   * 每個帖記低係邊個帳戶放（user_id），用同一個帳戶喺任何裝置都可以改價／落架。
--   * 舊帖（登入功能之前放嘅）照舊用瀏覽器入面嘅修改密鑰。
--   * 帖子分遊戲（game），為 One Piece 交易區準備；One Piece 版本：ja（日文）／tc（繁中）／en（英文）。
--   * 公開檢視唔會顯示 user_id，只會話俾登入咗嘅人知邊啲帖係佢自己（mine）。

alter table listings add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table listings add column if not exists game text not null default 'hero-rush'
  check (game in ('hero-rush', 'one-piece'));
create index if not exists listings_user_idx on listings (user_id) where status = 'active';

alter table listings drop constraint if exists listings_lang_check;
alter table listings add constraint listings_lang_check check (lang in ('en', 'zh', 'ja', 'tc'));

-- 公開檢視：新欄要放最後；保持 security_invoker = false（唔好撳 Autofix）
create or replace view public_listings with (security_invoker = false) as
  select id, created_at, updated_at, expires_at, type, card_id, lang, price, qty, condition,
         area, contact_type, contact, nickname, note, items, photos,
         game, (user_id is not null and user_id = auth.uid()) as mine
  from listings
  where status = 'active' and expires_at > now() and reports < 3;
grant select on public_listings to anon, authenticated;

-- 放帖：要登入；同一帳戶 10 分鐘內最多 10 個帖
drop function if exists create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text, text[]);
create or replace function create_listing(
  p_key text, p_type text, p_card_id text, p_lang text, p_price numeric, p_qty int,
  p_condition text, p_area text, p_contact_type text, p_contact text, p_nickname text, p_note text,
  p_items jsonb default null, p_ts text default null, p_photos text[] default null, p_game text default 'hero-rush'
) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare new_id uuid; recent int; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if not verify_turnstile(p_ts) then raise exception 'captcha failed'; end if;
  if char_length(coalesce(p_key, '')) < 20 then raise exception 'bad key'; end if;
  if cardinality(p_photos) = 0 then p_photos := null; end if;
  if p_photos is not null and (select count(*) from storage.objects
      where bucket_id = 'listing-photos' and name = any(p_photos)) <> cardinality(p_photos) then
    raise exception 'bad photos';
  end if;
  select count(*) into recent from listings where created_at > now() - interval '10 minutes' and user_id = uid;
  if recent >= 10 then raise exception 'too many posts, try later'; end if;
  insert into listings (type, card_id, lang, price, qty, condition, area, contact_type, contact, nickname, note, items, photos,
                        key_hash, user_id, game)
  values (p_type, p_card_id, p_lang, p_price, least(coalesce(p_qty, 1), 99), nullif(p_condition, ''), nullif(p_area, ''),
          p_contact_type, p_contact, nullif(p_nickname, ''), nullif(p_note, ''), p_items, p_photos,
          crypt(p_key, gen_salt('bf')), uid, coalesce(p_game, 'hero-rush'))
  returning id into new_id;
  return new_id;
end $$;

-- 改價／落架：自己帳戶嘅帖，或者有修改密鑰（舊帖）
create or replace function update_listing(p_id uuid, p_key text, p_price numeric, p_qty int, p_note text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  update listings set price = p_price, qty = coalesce(p_qty, qty), note = nullif(p_note, ''),
         updated_at = now(), expires_at = now() + interval '30 days'
   where id = p_id and ((user_id is not null and user_id = auth.uid()) or key_hash = crypt(coalesce(p_key, ''), key_hash));
  if not found then raise exception 'not found or wrong key'; end if;
end $$;

create or replace function close_listing(p_id uuid, p_key text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  update listings set status = 'done', updated_at = now()
   where id = p_id and ((user_id is not null and user_id = auth.uid()) or key_hash = crypt(coalesce(p_key, ''), key_hash));
  if not found then raise exception 'not found or wrong key'; end if;
end $$;

grant execute on function create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text, text[], text) to authenticated;
revoke execute on function create_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text, text[], text) from anon, public;
grant execute on function update_listing, close_listing to anon, authenticated;

-- 相片：只有登入咗嘅人可以上載
drop policy if exists "listing photos: anon upload" on storage.objects;
drop policy if exists "listing photos: user upload" on storage.objects;
create policy "listing photos: user upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'listing-photos' and name ~ '^[0-9a-f]{32}/[0-3]\.(jpg|webp)$');

notify pgrst, 'reload schema';
