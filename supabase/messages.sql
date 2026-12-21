-- 站內私訊 + 會員資料。要先行過 auth.sql 同 login-id.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   * 全部經函數讀寫，要登入；兩個人之間得一個對話，只有佢哋兩個睇到。
--   * 開新對話一定要由一個交易帖開始（唔可以隨便搵人），每日最多 30 個新對話，每分鐘最多 20 個訊息。
--   * 會員資料（暱稱、電話、地區）只有自己讀到；暱稱會喺私訊顯示俾對方睇。

-- ---------- 會員資料 ----------
create table if not exists member_info (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  nickname   text check (char_length(nickname) between 1 and 30),
  phone      text check (phone ~ '^[0-9+ ()-]{8,20}$'),
  area       text check (char_length(area) between 1 and 30),
  updated_at timestamptz not null default now()
);
alter table member_info enable row level security;
revoke all on member_info from anon, authenticated;

create or replace function my_info() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  return coalesce((select jsonb_build_object('nickname', nickname, 'phone', phone, 'area', area) from member_info where user_id = auth.uid()), '{}');
end $$;

create or replace function save_my_info(p_nickname text, p_phone text, p_area text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  insert into member_info (user_id, nickname, phone, area)
  values (auth.uid(), nullif(trim(p_nickname), ''), nullif(trim(p_phone), ''), nullif(trim(p_area), ''))
  on conflict (user_id) do update set nickname = excluded.nickname, phone = excluded.phone, area = excluded.area, updated_at = now();
end $$;

-- ---------- 私訊 ----------
create table if not exists chats (
  id         uuid primary key default gen_random_uuid(),
  a          uuid not null references auth.users (id) on delete cascade, -- 開對話嗰個
  b          uuid not null references auth.users (id) on delete cascade, -- 帖主
  a_read     bigint not null default 0,   -- 睇到邊個訊息
  b_read     bigint not null default 0,
  a_block    boolean not null default false, -- a 封鎖咗對方
  b_block    boolean not null default false,
  created_at timestamptz not null default now(),
  check (a <> b)
);
create unique index if not exists chats_pair_idx on chats (least(a, b), greatest(a, b));
create index if not exists chats_a_idx on chats (a);
create index if not exists chats_b_idx on chats (b);
create table if not exists chat_messages (
  id         bigint generated always as identity primary key,
  chat_id    uuid not null references chats (id) on delete cascade,
  sender     uuid not null references auth.users (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_chat_idx on chat_messages (chat_id, id desc);
create index if not exists chat_messages_sender_idx on chat_messages (sender, created_at desc);
create table if not exists chat_reports (
  chat_id    uuid not null references chats (id) on delete cascade,
  reporter   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (chat_id, reporter)
);
alter table chats enable row level security;
alter table chat_messages enable row level security;
alter table chat_reports enable row level security;
revoke all on chats, chat_messages, chat_reports from anon, authenticated;

-- 對方見到嘅名：暱稱 → 登入 ID → 「會員」（內部用）
create or replace function member_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nickname from member_info where user_id = p_user), (select login_id from profiles where user_id = p_user), '會員');
$$;

-- 撳「私訊」：回傳帖主嘅名，同埋之前嘅對話（未傾過就係 null）
create or replace function chat_with(p_listing uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); peer uuid;
begin
  if uid is null then raise exception 'login required'; end if;
  select user_id into peer from listings where id = p_listing;
  if peer is null then raise exception 'no owner'; end if;
  if peer = uid then raise exception 'own listing'; end if;
  return jsonb_build_object('name', member_name(peer),
    'chat', (select id from chats where least(a, b) = least(uid, peer) and greatest(a, b) = greatest(uid, peer)));
end $$;

-- 傳訊息。第一個訊息用 p_listing 開對話，之後用 p_chat。回傳對話 id
create or replace function chat_send(p_chat uuid, p_listing uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); peer uuid; c chats; mid bigint;
begin
  if uid is null then raise exception 'login required'; end if;
  p_body := trim(p_body);
  if char_length(coalesce(p_body, '')) not between 1 and 1000 then raise exception 'bad message'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0)); -- 同一個人逐個嚟，次數限制先準
  if (select count(*) from chat_messages where sender = uid and created_at > now() - interval '1 minute') >= 20 then raise exception 'too many messages'; end if;
  if p_chat is not null then
    select * into c from chats where id = p_chat and uid in (a, b);
    if not found then raise exception 'no chat'; end if;
  else
    select user_id into peer from listings where id = p_listing;
    if peer is null then raise exception 'no owner'; end if;
    if peer = uid then raise exception 'own listing'; end if;
    select * into c from chats where least(a, b) = least(uid, peer) and greatest(a, b) = greatest(uid, peer);
    if not found then
      if not exists (select 1 from listings where id = p_listing and status = 'active' and expires_at > now() and reports < 3) then raise exception 'no owner'; end if;
      if (select count(*) from chats where a = uid and created_at > now() - interval '1 day') >= 30 then raise exception 'too many messages'; end if;
      insert into chats (a, b) values (uid, peer) on conflict do nothing;
      select * into c from chats where least(a, b) = least(uid, peer) and greatest(a, b) = greatest(uid, peer);
    end if;
  end if;
  if c.a_block or c.b_block then raise exception 'blocked'; end if;
  insert into chat_messages (chat_id, sender, body) values (c.id, uid, p_body) returning id into mid;
  update chats set a_read = case when a = uid then mid else a_read end, b_read = case when b = uid then mid else b_read end where id = c.id;
  return c.id;
end $$;

-- 對話列表：最新排先，n = 未讀數，blocked = 自己封鎖咗對方
create or replace function chat_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', member_name(case when c.a = uid then c.b else c.a end),
             'last', left(m.body, 80), 'at', m.created_at, 'mine', m.sender = uid,
             'blocked', case when c.a = uid then c.a_block else c.b_block end,
             'n', (select count(*) from chat_messages x where x.chat_id = c.id and x.sender <> uid and x.id > case when c.a = uid then c.a_read else c.b_read end)
           ) order by m.id desc)
      from (select * from chats where uid in (a, b)) c
      cross join lateral (select * from chat_messages where chat_id = c.id order by id desc limit 1) m), '[]');
end $$;

-- 一個對話嘅訊息（最新 200 個，舊排先），同時當成已讀
create or replace function chat_read(p_chat uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c chats; r jsonb; top bigint;
begin
  if uid is null then raise exception 'login required'; end if;
  select * into c from chats where id = p_chat and uid in (a, b);
  if not found then raise exception 'no chat'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'me', sender = uid, 't', body, 'at', created_at) order by id), '[]'), max(id) into r, top
    from (select * from chat_messages where chat_id = c.id order by id desc limit 200) m;
  if c.a = uid and c.a_read < top then update chats set a_read = top where id = c.id;
  elsif c.b = uid and c.b_read < top then update chats set b_read = top where id = c.id; end if;
  return jsonb_build_object('name', member_name(case when c.a = uid then c.b else c.a end), 'msgs', r,
    'blocked', case when c.a = uid then c.a_block else c.b_block end);
end $$;

-- 封鎖／解除封鎖；p_report：同時檢舉（管理員喺 chat_reports 睇）
create or replace function chat_block(p_chat uuid, p_on boolean, p_report boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  update chats set a_block = case when a = uid then p_on else a_block end, b_block = case when b = uid then p_on else b_block end
   where id = p_chat and uid in (a, b);
  if not found then raise exception 'no chat'; end if;
  if p_report then insert into chat_reports (chat_id, reporter) values (p_chat, uid) on conflict do nothing; end if;
end $$;

revoke all on function my_info(), save_my_info(text, text, text), member_name(uuid), chat_with(uuid), chat_send(uuid, uuid, text), chat_list(), chat_read(uuid), chat_block(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function my_info(), save_my_info(text, text, text), chat_with(uuid), chat_send(uuid, uuid, text), chat_list(), chat_read(uuid), chat_block(uuid, boolean, boolean) to authenticated;

-- ---------- 交易帖 ----------
-- 放帖可以揀「只用站內私訊」，唔使公開電話
alter table listings drop constraint if exists listings_contact_type_check;
alter table listings add constraint listings_contact_type_check check (contact_type in ('whatsapp', 'ig', 'fb', 'telegram', 'other', 'dm'));
-- 公開檢視加 seller（分辨係咪同一個賣家，唔會洩露帳戶 id）。新欄要放最後；保持 security_invoker = false（唔好撳 Autofix）
create or replace view public_listings with (security_invoker = false) as
  select id, created_at, updated_at, expires_at, type, card_id, lang, price, qty, condition,
         area, contact_type, contact, nickname, note, items, photos,
         game, (user_id is not null and user_id = auth.uid()) as mine,
         left(encode(sha256(('seller:' || user_id::text)::bytea), 'hex'), 16) as seller
  from listings
  where status = 'active' and expires_at > now() and reports < 3;
grant select on public_listings to anon, authenticated;

notify pgrst, 'reload schema';
