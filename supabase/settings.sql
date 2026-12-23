-- 設定頁：暫停交易、回報問題。要先行過 members.sql 同 condition.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。重複行都冇問題。
--
--   * 暫停交易：開咗之後，自己所有帖其他人即刻睇唔到，亦開唔到新私訊、攞唔到聯絡方法；自己照樣睇到。帖子到期日照計。
--   * 回報問題：唔登入都寫得（登入唔到先最需要回報）。登入咗每人每日 10 個，未登入嘅全站每日合共 50 個。180 日後自動刪除。
--   * 管理員睇回報：Table Editor 左上角 schema 揀 admin → feedback。

-- ---------- 暫停交易 ----------
alter table member_info add column if not exists paused boolean not null default false;

create or replace function set_paused(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into member_info (user_id, paused) values (auth.uid(), p_on is true)
  on conflict (user_id) do update set paused = excluded.paused, updated_at = now();
end $$;

-- 其餘欄位同 members.sql 一樣；保持 security_invoker = false（唔好撳 Autofix）
create or replace view public_listings with (security_invoker = false) as
  select l.id, l.created_at, l.updated_at, l.expires_at, l.type, l.card_id, l.lang, l.price, l.qty, l.condition,
         l.area, l.contact_type, case when l.contact_type = 'dm' or (l.user_id is not null and l.user_id = auth.uid()) then l.contact end as contact, l.nickname, l.note, l.items, l.photos,
         l.game, (l.user_id is not null and l.user_id = auth.uid()) as mine,
         left(encode(sha256(('seller:' || l.user_id::text)::bytea), 'hex'), 16) as seller,
         m.no as member_no
  from listings l left join member_numbers m on m.user_id = l.user_id left join member_info i on i.user_id = l.user_id
  where l.status = 'active' and l.expires_at > now() and l.reports < 3 and (i.paused is not true or l.user_id = auth.uid());
grant select on public_listings to anon, authenticated;

create or replace function my_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  return coalesce((select jsonb_build_object('nickname', nickname, 'phone', phone, 'area', area, 'paused', paused) from member_info where user_id = auth.uid()), '{}')
    || jsonb_build_object('no', member_no(auth.uid()));
end $$;

-- 帖主暫停緊：就算對方知道帖子編號，都開唔到新私訊、攞唔到聯絡方法（同落架一樣）
create or replace function check_paused() returns trigger
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  if tg_table_name = 'chats' then o := new.b;
  else select user_id into o from listings where id = new.listing_id; end if;
  if exists (select 1 from member_info where user_id = o and paused) then raise exception 'no owner'; end if;
  return new;
end $$;
drop trigger if exists chats_paused on chats;
create trigger chats_paused before insert on chats for each row execute function check_paused();
drop trigger if exists contact_views_paused on contact_views;
create trigger contact_views_paused before insert on contact_views for each row execute function check_paused();

-- ---------- 回報問題 ----------
create table if not exists feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete cascade, -- 冇登入 = null
  body       text not null check (char_length(body) between 5 and 1000),
  page       text,
  device     text,
  created_at timestamptz not null default now()
);
create index if not exists feedback_user_idx on feedback (user_id, created_at desc);
alter table feedback enable row level security;
revoke all on feedback from anon, authenticated;

create or replace function send_feedback(p_body text, p_page text default null, p_device text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  p_body := trim(p_body);
  if char_length(coalesce(p_body, '')) not between 5 and 1000 then raise exception 'bad feedback'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(uid::text, 'guest'), 2)); -- 逐個嚟，次數限制先準
  if (select count(*) from feedback where user_id is not distinct from uid and created_at > now() - interval '1 day') >= (case when uid is null then 50 else 10 end)
    then raise exception 'too many feedback'; end if;
  delete from feedback where created_at < now() - interval '180 days';
  insert into feedback (user_id, body, page, device) values (uid, p_body, left(p_page, 200), left(p_device, 300));
end $$;

create or replace view admin.feedback as
  select f.created_at, 'M' || public.member_no(f.user_id) as member_no, f.body, f.page, f.device, f.id from public.feedback f order by f.created_at desc;
revoke all on admin.feedback from public, anon, authenticated;

-- 「下載我嘅資料」加埋回報過嘅問題；其餘同 privacy.sql 一樣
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
    'ratings_given', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'good', good, 'note', note)) from deal_ratings where rater = uid), '[]'),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'body', body, 'page', page, 'device', device)) from feedback where user_id = uid), '[]'));
end $$;

revoke all on function set_paused(boolean), my_info(), check_paused(), send_feedback(text, text, text), my_export() from public, anon, authenticated;
grant execute on function set_paused(boolean), my_info(), my_export() to authenticated;
grant execute on function send_feedback(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
