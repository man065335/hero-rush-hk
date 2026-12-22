-- 會員資料保護。要先行過 deals.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   1. 帖子嘅電話／社交帳號唔再公開：要登入先可以逐個攞，每人每日最多 30 個，防止有人用程式大量抄走。
--   2. 檢舉要登入，同一個人對同一個帖只計一次（3 個唔同嘅人檢舉先會自動隱藏）。
--   3. 帖子落架或者過期 30 日後，自動清走聯絡方法、暱稱、備註同相片記錄。
--   4. 會員可以自己刪除帳戶（連埋所有資料），亦可以下載自己嘅資料。
--   5. 落架之後，放帖人可以刪走自己上載嘅相片。

-- ---------- 1. 聯絡方法要登入先攞到 ----------
-- 公開檢視：contact 淨係自己嘅帖先有；其他人見到 null（dm = 只用站內私訊）。其餘欄位同 messages.sql 一樣；保持 security_invoker = false（唔好撳 Autofix）
create or replace view public_listings with (security_invoker = false) as
  select id, created_at, updated_at, expires_at, type, card_id, lang, price, qty, condition,
         area, contact_type, case when contact_type = 'dm' or (user_id is not null and user_id = auth.uid()) then contact end as contact, nickname, note, items, photos,
         game, (user_id is not null and user_id = auth.uid()) as mine,
         left(encode(sha256(('seller:' || user_id::text)::bytea), 'hex'), 16) as seller
  from listings
  where status = 'active' and expires_at > now() and reports < 3;
grant select on public_listings to anon, authenticated;

create table if not exists contact_views (
  user_id    uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references listings (id) on delete cascade,
  at         timestamptz not null default now(),
  primary key (user_id, listing_id)
);
alter table contact_views enable row level security;
revoke all on contact_views from anon, authenticated;

create or replace function listing_contact(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c text;
begin
  if uid is null then raise exception 'login required'; end if;
  select contact into c from listings where id = p_id and status = 'active' and expires_at > now() and reports < 3;
  if c is null then raise exception 'no owner'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 1));
  delete from contact_views where at < now() - interval '1 day';
  if not exists (select 1 from contact_views where user_id = uid and listing_id = p_id) then
    if (select count(*) from contact_views where user_id = uid) >= 30 then raise exception 'too many contacts'; end if;
    insert into contact_views (user_id, listing_id) values (uid, p_id);
  end if;
  return c;
end $$;

-- ---------- 2. 檢舉：要登入，一人一次 ----------
create table if not exists listing_reports (
  listing_id uuid not null references listings (id) on delete cascade,
  reporter   uuid not null references auth.users (id) on delete cascade,
  reason     text not null check (reason in ('fake', 'price', 'spam', 'bad', 'other')),
  created_at timestamptz not null default now(),
  primary key (listing_id, reporter)
);
alter table listing_reports enable row level security;
revoke all on listing_reports from anon, authenticated;
drop function if exists report_listing(uuid);
drop function if exists report_listing(uuid, text);
drop function if exists report_listing(uuid, text, text);
create or replace function report_listing(p_id uuid, p_ts text default null, p_reason text default 'other') returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if exists (select 1 from listings where id = p_id and user_id = uid) then raise exception 'own listing'; end if;
  if (select count(*) from listing_reports where reporter = uid and created_at > now() - interval '1 day') >= 20 then raise exception 'too many reports'; end if;
  insert into listing_reports (listing_id, reporter, reason)
  select id, uid, case when p_reason in ('fake', 'price', 'spam', 'bad') then p_reason else 'other' end from listings where id = p_id
  on conflict do nothing;
  if found then update listings set reports = reports + 1 where id = p_id; end if;
end $$;

-- ---------- 3. 舊帖自動清走個人資料 ----------
-- 有人放新帖嗰陣順手清（唔使另外設定定時工作）
create or replace function purge_old_listings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update listings set contact_type = 'dm', contact = 'dm', nickname = null, note = null, photos = null, area = null
   where (contact <> 'dm' or nickname is not null or note is not null or photos is not null or area is not null)
     and ((status = 'done' and updated_at < now() - interval '30 days') or expires_at < now() - interval '30 days');
  return null;
end $$;
drop trigger if exists purge_old_listings on listings;
create trigger purge_old_listings after insert on listings for each statement execute function purge_old_listings();

-- ---------- 4. 下載資料、刪除帳戶 ----------
create or replace function my_export() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  return jsonb_build_object(
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at, 'login_id', (select login_id from profiles where user_id = uid)) from auth.users u where u.id = uid),
    'info', my_info(),
    'listings', coalesce((select jsonb_agg(to_jsonb(l) - 'key_hash' - 'user_id' - 'reports') from listings l where user_id = uid), '[]'),
    'collection', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id') from collection_items c where user_id = uid), '[]'),
    'cart', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id') from cart_items c where user_id = uid), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'body', body)) from chat_messages where sender = uid), '[]'),
    'deals', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'sold', seller = uid, 'game', game, 'items', items, 'status', status)) from deals where uid in (seller, buyer)), '[]'),
    'ratings_given', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'good', good, 'note', note)) from deal_ratings where rater = uid), '[]'));
end $$;

-- 刪除自己個帳戶：要再輸入密碼（用電郵連結登入、冇設定密碼嘅就唔使）。回傳 false = 密碼唔啱（唔用錯誤，等試錯次數記得低）。
-- 會刪走：登入資料、會員資料、帖子、購物車、卡冊、私訊對話、評價。已確認嘅成交價會留低，但唔再同任何人連住。
create or replace function delete_my_account(p_password text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); pw text; lid text;
begin
  if uid is null then raise exception 'login required'; end if;
  select encrypted_password into pw from auth.users where id = uid;
  select login_id into lid from profiles where user_id = uid;
  if coalesce(pw, '') <> '' then
    if (select count(*) from login_attempts where login_id = coalesce(lid, uid::text) and at > now() - interval '15 minutes') >= 10 then raise exception 'too many attempts'; end if;
    if crypt(coalesce(p_password, ''), pw) <> pw then
      insert into login_attempts (login_id) values (coalesce(lid, uid::text));
      return false;
    end if;
  end if;
  delete from listings where user_id = uid;
  delete from auth.users where id = uid;
  return true;
end $$;

-- ---------- 5. 相片：可以睇同刪自己上載嘅 ----------
drop policy if exists "listing photos: own delete" on storage.objects;
create policy "listing photos: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and owner_id = auth.uid()::text);
drop policy if exists "listing photos: own select" on storage.objects;
create policy "listing photos: own select" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and owner_id = auth.uid()::text);

revoke all on function listing_contact(uuid), report_listing(uuid, text, text), purge_old_listings(), my_export(), delete_my_account(text), handle_new_user() from public, anon, authenticated;
grant execute on function listing_contact(uuid), report_listing(uuid, text, text), my_export(), delete_my_account(text) to authenticated;

notify pgrst, 'reload schema';
