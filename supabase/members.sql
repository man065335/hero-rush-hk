-- 會員編號。要先行過 privacy.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   * 每個帳戶一個 7 位編號（顯示做 M4820173）。隨機派，睇唔到有幾多會員、邊個先註冊。
--   * 編號會公開喺交易帖同相片水印，等買家核對張相係咪賣家自己影。電郵、電話照舊只有本人睇到。
--   * 刪除咗嘅帳戶，編號會留空位，永遠唔會再派俾第二個人（舊相上面嘅水印先唔會撞）。
--   * 管理員用：Table Editor 左上角 schema 揀 admin → members（用編號搵會員）、reports（檢舉）。呢個 schema 外面攞唔到。

create table if not exists member_numbers (
  no         int primary key check (no between 1000000 and 9999999),
  user_id    uuid unique references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table member_numbers enable row level security;
revoke all on member_numbers from anon, authenticated;

create or replace function assign_member_no() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  loop
    insert into member_numbers (no, user_id) values (1000000 + floor(random() * 9000000)::int, new.id) on conflict (no) do nothing;
    exit when found;
  end loop;
  return new;
end $$;
drop trigger if exists on_auth_user_number on auth.users;
create trigger on_auth_user_number after insert on auth.users for each row execute function assign_member_no();
-- 已經註冊咗嘅會員補派
do $$
declare u uuid;
begin
  for u in select id from auth.users a where not exists (select 1 from member_numbers where user_id = a.id) loop
    loop
      insert into member_numbers (no, user_id) values (1000000 + floor(random() * 9000000)::int, u) on conflict (no) do nothing;
      exit when found;
    end loop;
  end loop;
end $$;

create or replace function member_no(p_user uuid) returns int
language sql stable security definer set search_path = public as $$ select no from member_numbers where user_id = p_user $$;
-- 對方見到嘅名：暱稱 → 會員編號（唔用登入 ID，費事洩漏登入資料）
create or replace function member_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nickname from member_info where user_id = p_user), 'M' || member_no(p_user), '會員');
$$;

-- ---------- 交易帖顯示編號 ----------
-- 新欄要放最後；其餘同 privacy.sql 一樣；保持 security_invoker = false（唔好撳 Autofix）
create or replace view public_listings with (security_invoker = false) as
  select l.id, l.created_at, l.updated_at, l.expires_at, l.type, l.card_id, l.lang, l.price, l.qty, l.condition,
         l.area, l.contact_type, case when l.contact_type = 'dm' or (l.user_id is not null and l.user_id = auth.uid()) then l.contact end as contact, l.nickname, l.note, l.items, l.photos,
         l.game, (l.user_id is not null and l.user_id = auth.uid()) as mine,
         left(encode(sha256(('seller:' || l.user_id::text)::bytea), 'hex'), 16) as seller,
         m.no as member_no
  from listings l left join member_numbers m on m.user_id = l.user_id
  where l.status = 'active' and l.expires_at > now() and l.reports < 3;
grant select on public_listings to anon, authenticated;

-- ---------- 自己嘅資料、私訊都顯示編號 ----------
create or replace function my_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  return coalesce((select jsonb_build_object('nickname', nickname, 'phone', phone, 'area', area) from member_info where user_id = auth.uid()), '{}')
    || jsonb_build_object('no', member_no(auth.uid()));
end $$;
create or replace function chat_with(p_listing uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); peer uuid;
begin
  if uid is null then raise exception 'login required'; end if;
  select user_id into peer from listings where id = p_listing;
  if peer is null then raise exception 'no owner'; end if;
  if peer = uid then raise exception 'own listing'; end if;
  return jsonb_build_object('name', member_name(peer), 'no', member_no(peer),
    'chat', (select id from chats where least(a, b) = least(uid, peer) and greatest(a, b) = greatest(uid, peer)));
end $$;
create or replace function chat_read(p_chat uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c chats; r jsonb; top bigint; peer uuid;
begin
  if uid is null then raise exception 'login required'; end if;
  select * into c from chats where id = p_chat and uid in (a, b);
  if not found then raise exception 'no chat'; end if;
  peer := case when c.a = uid then c.b else c.a end;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'me', sender = uid, 't', body, 'at', created_at) order by id), '[]'), max(id) into r, top
    from (select * from chat_messages where chat_id = c.id order by id desc limit 200) m;
  if c.a = uid and c.a_read < top then update chats set a_read = top where id = c.id;
  elsif c.b = uid and c.b_read < top then update chats set b_read = top where id = c.id; end if;
  return jsonb_build_object('name', member_name(peer), 'no', member_no(peer), 'msgs', r, 'blocked', case when c.a = uid then c.a_block else c.b_block end);
end $$;

-- ---------- 管理員用（外面攞唔到）----------
create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;
create or replace view admin.members as
  select 'M' || n.no as member_no, p.login_id, u.email, i.nickname, i.phone, i.area, u.created_at, u.last_sign_in_at,
         (select count(*) from public.listings l where l.user_id = u.id and l.status = 'active' and l.expires_at > now()) as active_posts,
         (select count(*) from public.listing_reports r join public.listings l on l.id = r.listing_id where l.user_id = u.id) as reports_received,
         (select count(*) from public.deals d where d.status = 'ok' and u.id in (d.seller, d.buyer)) as deals_done,
         (select count(*) from public.deal_ratings r where r.ratee = u.id and r.good) as good, (select count(*) from public.deal_ratings r where r.ratee = u.id and not r.good) as bad,
         u.id as user_id
  from auth.users u left join public.member_numbers n on n.user_id = u.id left join public.profiles p on p.user_id = u.id left join public.member_info i on i.user_id = u.id
  order by u.created_at desc;
create or replace view admin.reports as
  select r.created_at, r.reason, 'M' || public.member_no(l.user_id) as post_owner, 'M' || public.member_no(r.reporter) as reported_by, l.reports as total, l.status, l.game, l.card_id, l.price, l.nickname, l.note, l.id as listing_id
  from public.listing_reports r join public.listings l on l.id = r.listing_id order by r.created_at desc;
revoke all on admin.members, admin.reports from public, anon, authenticated;

revoke all on function assign_member_no(), member_no(uuid), my_info(), chat_with(uuid), chat_read(uuid) from public, anon, authenticated;
grant execute on function my_info(), chat_with(uuid), chat_read(uuid) to authenticated;

notify pgrst, 'reload schema';
