-- 「我的」頁：收藏同牌組跟帳號、成交紀錄、帖子成效、追蹤賣家。要先行過 deals.sql、members.sql 同 settings.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。重複行都冇問題。
--
--   * 全部資料表對外唔開放，只可以經下面嘅函數讀寫自己嗰份。
--   * 瀏覽次數淨係得一個數，唔會記低邊個睇過；查詢人數要記低係邊個先唔會重複計，但帖主淨係見到數目。
--   * 追蹤邊個淨係自己知，賣家唔會知道。

-- ---------- 1. 收藏 ----------
create table if not exists watch_items (
  user_id    uuid not null references auth.users (id) on delete cascade,
  game       text not null check (game ~ '^[a-z0-9-]{2,20}$'),
  card_id    text not null check (char_length(card_id) between 3 and 40),
  lang       text not null check (lang ~ '^[a-z]{2}$'),
  price      numeric(12,4) check (price is null or price between 0 and 10000000), -- 收藏嗰陣嘅最平價，減價標示用
  created_at timestamptz not null default now(),
  primary key (user_id, game, card_id, lang)
);
alter table watch_items add column if not exists alert numeric(10,1) check (alert is null or alert between 0.1 and 1000000); -- 減價通知嘅目標價（HK$），冇設定 = null
alter table watch_items enable row level security;
revoke all on watch_items from anon, authenticated;

-- 同 collection_sync 一樣嘅做法：[{"g":遊戲,"c":卡號,"l":語言,"p":收藏時價錢或 null,"t":收藏時間（毫秒）,"a":目標價或 null}]
-- 冇 "a" 呢個欄（舊版 App、舊版網頁）：目標價照舊，唔好整唔見
-- p_merge：啱啱登入，合併呢部機嘅收藏；帳號已經有嗰張就跟帳號（帳號嗰張未有目標價，就用呢部機嗰個）
create or replace function watch_sync(p_set jsonb default '[]', p_del jsonb default '[]', p_merge boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if jsonb_typeof(p_set) <> 'array' or jsonb_typeof(p_del) <> 'array' or jsonb_array_length(p_set) > 2000 or jsonb_array_length(p_del) > 2000 then
    raise exception 'bad watch';
  end if;
  delete from watch_items w using jsonb_to_recordset(p_del) as d(g text, c text, l text)
   where w.user_id = uid and w.game = d.g and w.card_id = d.c and w.lang = d.l;
  insert into watch_items as w (user_id, game, card_id, lang, price, created_at, alert)
  select distinct on (s.g, s.c, s.l) uid, s.g, s.c, s.l, case when s.p between 0 and 10000000 then s.p end,
         case when s.t between 1500000000000 and extract(epoch from now()) * 1000 then to_timestamp(s.t / 1000) else now() end,
         case when e ? 'a' then case when s.a between 0.1 and 1000000 then s.a end
              else (select o.alert from watch_items o where o.user_id = uid and o.game = s.g and o.card_id = s.c and o.lang = s.l) end
    from jsonb_array_elements(p_set) as e, jsonb_to_record(e) as s(g text, c text, l text, p numeric, t numeric, a numeric)
   where s.g ~ '^[a-z0-9-]{2,20}$' and char_length(s.c) between 3 and 40 and s.l ~ '^[a-z]{2}$'
  on conflict (user_id, game, card_id, lang) do update
    set price = case when p_merge then w.price else excluded.price end,
        created_at = case when p_merge then w.created_at else excluded.created_at end,
        alert = case when p_merge then coalesce(w.alert, excluded.alert) else excluded.alert end;
  if (select count(*) from watch_items where user_id = uid) > 2000 then raise exception 'watch full'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('g', game, 'c', card_id, 'l', lang, 'p', price, 't', floor(extract(epoch from created_at) * 1000), 'a', alert) order by created_at, game, card_id, lang)
                     from watch_items where user_id = uid), '[]');
end $$;

-- ---------- 2. 牌組 ----------
create table if not exists user_decks (
  user_id    uuid not null references auth.users (id) on delete cascade,
  game       text not null check (game ~ '^[a-z0-9-]{2,20}$'),
  id         text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  name       text not null check (char_length(name) between 1 and 60),
  cards      jsonb not null check (jsonb_typeof(cards) = 'object' and length(cards::text) <= 20000),   -- {"卡號": 張數}
  prices     jsonb not null default '{}' check (jsonb_typeof(prices) = 'object' and length(prices::text) <= 20000), -- 自訂單價
  created_at timestamptz not null default now(),
  primary key (user_id, game, id)
);
alter table user_decks enable row level security;
revoke all on user_decks from anon, authenticated;

-- [{"g":遊戲,"i":牌組 id,"n":名,"c":{卡號:張數},"p":{卡號:單價}}]。空牌組唔使傳
create or replace function deck_sync(p_set jsonb default '[]', p_del jsonb default '[]', p_merge boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if jsonb_typeof(p_set) <> 'array' or jsonb_typeof(p_del) <> 'array' or jsonb_array_length(p_set) > 200 or jsonb_array_length(p_del) > 200 then
    raise exception 'bad deck';
  end if;
  delete from user_decks k using jsonb_to_recordset(p_del) as d(g text, i text)
   where k.user_id = uid and k.game = d.g and k.id = d.i;
  insert into user_decks as k (user_id, game, id, name, cards, prices)
  select distinct on (s.g, s.i) uid, s.g, s.i, coalesce(nullif(left(trim(s.n), 60), ''), '未命名'), s.c, coalesce(s.p, '{}')
    from jsonb_to_recordset(p_set) as s(g text, i text, n text, c jsonb, p jsonb)
  on conflict (user_id, game, id) do update
    set name = case when p_merge then k.name else excluded.name end,
        cards = case when p_merge then k.cards else excluded.cards end,
        prices = case when p_merge then k.prices else excluded.prices end;
  if (select count(*) from user_decks where user_id = uid) > 200 then raise exception 'decks full'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('g', game, 'i', id, 'n', name, 'c', cards, 'p', prices) order by created_at, game, id)
                     from user_decks where user_id = uid), '[]');
end $$;

-- ---------- 3. 成交紀錄 ----------
-- 自己買過、賣過嘅所有成交（最近 300 單）。欄位同 chat_deals 一樣，加埋對方個名同私訊編號
create or replace function my_deals() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'chat', d.chat_id, 'game', d.game, 'lang', d.lang, 'items', d.items, 'status', d.status,
             'at', coalesce(d.done_at, d.created_at), 'sell', d.seller is not distinct from uid, 'who', case when d.peer is not null then member_name(d.peer) end,
             'ask', d.status = 'pending' and uid = case when d.by_seller then d.buyer else d.seller end,
             'mine', (select jsonb_build_object('good', r.good, 'note', r.note) from deal_ratings r where r.deal_id = d.id and r.rater = uid),
             'got', (select jsonb_build_object('good', r.good, 'note', r.note) from deal_ratings r where r.deal_id = d.id and r.ratee = uid
                       and exists (select 1 from deal_ratings m where m.deal_id = d.id and m.rater = uid))) order by d.created_at desc)
      from (select *, case when seller = uid then buyer else seller end as peer from deals
             where uid in (seller, buyer) and status <> 'no' order by created_at desc limit 300) d), '[]');
end $$;

-- ---------- 4. 帖子成效 ----------
create table if not exists listing_stats (
  listing_id uuid primary key references listings (id) on delete cascade,
  views      int not null default 0
);
create table if not exists listing_asks (
  listing_id uuid not null references listings (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);
alter table listing_stats enable row level security;
alter table listing_asks enable row level security;
revoke all on listing_stats, listing_asks from anon, authenticated;

-- 有人睇到呢啲帖。每部機每日每個帖只會報一次（網頁自己記）；自己睇自己嘅唔計
create or replace function post_seen(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 60 then raise exception 'bad ids'; end if;
  insert into listing_stats as s (listing_id, views)
  select l.id, 1 from listings l
   where l.id = any (p_ids) and l.status = 'active' and l.expires_at > now() and l.reports < 3 and (auth.uid() is null or l.user_id is distinct from auth.uid())
   order by l.id
  on conflict (listing_id) do update set views = least(s.views + 1, 1000000);
end $$;

-- 自己有效帖嘅數字：{ 帖子編號: [瀏覽次數, 查詢人數] }
create or replace function my_post_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  return coalesce((select jsonb_object_agg(l.id, jsonb_build_array(coalesce(s.views, 0), (select count(*) from listing_asks a where a.listing_id = l.id)))
                     from listings l left join listing_stats s on s.listing_id = l.id
                    where l.user_id = uid and l.status = 'active' and l.expires_at > now()), '{}');
end $$;

-- 查詢 = 睇過聯絡方法，或者由呢個帖傳過私訊
create or replace function count_ask() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into listing_asks (listing_id, user_id) select l.id, new.user_id from listings l where l.id = new.listing_id and l.user_id <> new.user_id on conflict do nothing;
  return new;
end $$;
drop trigger if exists contact_views_ask on contact_views;
create trigger contact_views_ask after insert on contact_views for each row execute function count_ask();

-- 同 messages.sql 一樣，淨係加咗最尾「記低查詢」嗰句。p_chat 同 p_listing 可以一齊傳：之前傾過偈，今次由另一個帖搵佢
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
  insert into listing_asks (listing_id, user_id) select l.id, uid from listings l where l.id = p_listing and l.user_id in (c.a, c.b) and l.user_id <> uid on conflict do nothing;
  return c.id;
end $$;

-- ---------- 5. 追蹤賣家 ----------
create table if not exists follows (
  user_id    uuid not null references auth.users (id) on delete cascade,
  seller     uuid not null references auth.users (id) on delete cascade,
  seen_at    timestamptz not null default now(), -- 呢個時間之後嘅帖先算新
  created_at timestamptz not null default now(),
  primary key (user_id, seller),
  check (user_id <> seller)
);
alter table follows enable row level security;
revoke all on follows from anon, authenticated;

-- 內部用：追蹤緊嘅賣家而家公開緊嘅放售帖。暫停交易、互相封鎖咗嘅唔計
create or replace function follow_posts(p_user uuid) returns table (seller uuid, id uuid, game text, card_id text, lang text, price numeric, items jsonb, created_at timestamptz, fresh boolean)
language sql stable security definer set search_path = public as $$
  select f.seller, l.id, l.game, l.card_id, l.lang, l.price, l.items, l.created_at, l.created_at > f.seen_at
    from follows f join listings l on l.user_id = f.seller left join member_info i on i.user_id = f.seller
   where f.user_id = p_user and l.type = 'sell' and l.status = 'active' and l.expires_at > now() and l.reports < 3 and i.paused is not true
     and not exists (select 1 from chats c where least(c.a, c.b) = least(p_user, f.seller) and greatest(c.a, c.b) = greatest(p_user, f.seller) and (c.a_block or c.b_block));
$$;

-- 由佢嘅帖開始追蹤，回傳賣家編號（同 public_listings 嘅 seller 一樣）
create or replace function follow_seller(p_listing uuid) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o uuid;
begin
  if uid is null then raise exception 'login required'; end if;
  select user_id into o from listings where id = p_listing and status = 'active' and expires_at > now() and reports < 3;
  if o is null then raise exception 'no owner'; end if;
  if o = uid then raise exception 'own listing'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 3));
  if (select count(*) from follows where user_id = uid) >= 200 then raise exception 'too many follows'; end if;
  insert into follows (user_id, seller) values (uid, o) on conflict do nothing;
  return seller_code(o);
end $$;
create or replace function unfollow_seller(p_seller text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  delete from follows where user_id = auth.uid() and seller_code(seller) = p_seller;
end $$;
-- 睇過喇：之後嘅先算新帖
create or replace function follows_seen() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  update follows set seen_at = now() where user_id = auth.uid();
end $$;
-- 追蹤緊嘅賣家：名、編號、幾多個帖、幾多個新、最近 5 個。有新帖嘅排先
create or replace function my_follows() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('s', seller_code(f.seller), 'name', member_name(f.seller), 'no', member_no(f.seller), 'n', p.n, 'new', p.fresh, 'posts', p.posts) order by p.fresh desc, p.last desc nulls last, f.created_at desc)
      from follows f cross join lateral (
        select count(*) n, count(*) filter (where x.fresh) fresh, max(x.created_at) last,
               coalesce(jsonb_agg(jsonb_build_object('g', x.game, 'c', x.card_id, 'l', x.lang, 'p', x.price, 'k', coalesce(jsonb_array_length(x.items), 1), 'at', x.created_at, 'new', x.fresh) order by x.created_at desc) filter (where x.rn <= 5), '[]') posts
          from (select q.*, row_number() over (order by q.created_at desc) rn from follow_posts(uid) q where q.seller = f.seller) x) p
     where f.user_id = uid), '[]');
end $$;

-- ---------- 6. 會員卡：有幾多樣嘢等你處理 ----------
-- good／bad 同 market_rep 一樣（同一個人只計最新一次）；rate = 最近 30 日未評價嘅成交；soon = 7 日內過期嘅帖
create or replace function my_todo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  return (select jsonb_build_object('good', count(*) filter (where good), 'bad', count(*) filter (where not good))
            from (select distinct on (rater) good from deal_ratings where ratee = uid order by rater, created_at desc) r)
    || jsonb_build_object(
      'ask', (select count(*) from deals where status = 'pending' and uid = case when by_seller then buyer else seller end),
      'rate', (select count(*) from deals d where status = 'ok' and uid in (seller, buyer) and seller is not null and buyer is not null and done_at > now() - interval '30 days'
                  and not exists (select 1 from deal_ratings r where r.deal_id = d.id and r.rater = uid)),
      'soon', coalesce((select jsonb_object_agg(game, n) from (select game, count(*) n from listings where user_id = uid and status = 'active' and expires_at between now() and now() + interval '7 days' group by game) x), '{}'),
      'follow', coalesce((select jsonb_agg(seller_code(seller)) from follows where user_id = uid), '[]'),
      'news', (select count(*) from follow_posts(uid) where fresh));
end $$;

-- 「下載我嘅資料」加埋收藏、牌組、追蹤同查詢過嘅帖；其餘同 settings.sql 一樣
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
    'favourites', coalesce((select jsonb_agg(to_jsonb(w) - 'user_id') from watch_items w where user_id = uid), '[]'),
    'decks', coalesce((select jsonb_agg(to_jsonb(k) - 'user_id') from user_decks k where user_id = uid), '[]'),
    'cart', coalesce((select jsonb_agg(to_jsonb(c) - 'user_id') from cart_items c where user_id = uid), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'body', body)) from chat_messages where sender = uid), '[]'),
    'deals', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'sold', seller = uid, 'game', game, 'items', items, 'status', status)) from deals where uid in (seller, buyer)), '[]'),
    'ratings_given', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'good', good, 'note', note)) from deal_ratings where rater = uid), '[]'),
    'following', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'member', 'M' || member_no(seller))) from follows where user_id = uid), '[]'),
    'enquired', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'listing', listing_id)) from listing_asks where user_id = uid), '[]'),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'body', body, 'page', page, 'device', device)) from feedback where user_id = uid), '[]'));
end $$;

revoke all on function watch_sync(jsonb, jsonb, boolean), deck_sync(jsonb, jsonb, boolean), my_deals(), post_seen(uuid[]), my_post_stats(), count_ask(), chat_send(uuid, uuid, text), follow_posts(uuid),
  follow_seller(uuid), unfollow_seller(text), follows_seen(), my_follows(), my_todo(), my_export() from public, anon, authenticated;
grant execute on function watch_sync(jsonb, jsonb, boolean), deck_sync(jsonb, jsonb, boolean), my_deals(), my_post_stats(), chat_send(uuid, uuid, text),
  follow_seller(uuid), unfollow_seller(text), follows_seen(), my_follows(), my_todo(), my_export() to authenticated;
grant execute on function post_seen(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
