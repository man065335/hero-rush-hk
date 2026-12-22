-- 成交紀錄同評價。要先行過 messages.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   * 帖主撳「已成交」→ 揀同邊個傾過偈嘅人 → 填成交價；對方喺私訊確認先算數。兩個人都傳過訊息先可以記，減少造假。
--   * 確認咗之後，雙方可以互相俾好評／差評加一句。同一個人俾同一個賣家幾多次都只計最新一次。
--   * 任何人都睇到：每張卡嘅成交價同日期、每個賣家嘅評價。唔會顯示買賣雙方係邊個（賣家用 public_listings 嗰個 seller 編號）。
--   * 資料表本身對外完全唔開放，全部經函數。

create table if not exists deals (
  id         uuid primary key default gen_random_uuid(),
  chat_id    uuid references chats (id) on delete set null,
  listing_id uuid references listings (id) on delete set null,
  seller     uuid references auth.users (id) on delete set null,
  buyer      uuid references auth.users (id) on delete set null,
  by_seller  boolean not null,                 -- 邊個記低（另一個要確認）
  game       text not null,
  lang       text not null,
  condition  text,
  items      jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60), -- [{"c":卡號,"q":張數,"p":每張成交價}]
  status     text not null default 'pending' check (status in ('pending', 'ok', 'no')),
  created_at timestamptz not null default now(),
  done_at    timestamptz
);
create index if not exists deals_chat_idx on deals (chat_id, created_at desc);
create index if not exists deals_items_idx on deals using gin (items jsonb_path_ops) where status = 'ok';
create table if not exists deal_ratings (
  deal_id    uuid not null references deals (id) on delete cascade,
  rater      uuid not null references auth.users (id) on delete cascade,
  ratee      uuid not null references auth.users (id) on delete cascade,
  good       boolean not null,
  note       text check (char_length(note) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (deal_id, rater)
);
create index if not exists deal_ratings_ratee_idx on deal_ratings (ratee, rater, created_at desc);
alter table deals enable row level security;
alter table deal_ratings enable row level security;
revoke all on deals, deal_ratings from anon, authenticated;

-- 同 public_listings 嘅 seller 一樣（內部用）
create or replace function seller_code(p_user uuid) returns text language sql immutable set search_path = public as $$
  select left(encode(sha256(('seller:' || p_user::text)::bytea), 'hex'), 16);
$$;

-- 記低成交。p_items = [{"c":卡號,"q":張數,"p":每張成交價}]；p_close = 順手落架
create or replace function deal_create(p_chat uuid, p_listing uuid, p_items jsonb, p_close boolean default true) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l listings; c chats; peer uuid; new_id uuid; its jsonb; txt text;
begin
  if uid is null then raise exception 'login required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into l from listings where id = p_listing and user_id = uid and status = 'active';
  if not found then raise exception 'not your listing'; end if;
  select * into c from chats where id = p_chat and uid in (a, b);
  if not found then raise exception 'no chat'; end if;
  if c.a_block or c.b_block then raise exception 'blocked'; end if;
  peer := case when c.a = uid then c.b else c.a end;
  if (select count(distinct sender) from chat_messages where chat_id = c.id) < 2 then raise exception 'no reply yet'; end if;
  if (select count(*) from deals where created_at > now() - interval '1 day' and uid in (seller, buyer)) >= 30 then raise exception 'too many deals'; end if;
  if exists (select 1 from deals where listing_id = l.id and chat_id = c.id and status = 'pending') then raise exception 'already pending'; end if;
  -- 淨係收帖入面真係有嘅卡，張數唔可以多過帖入面寫嘅
  select jsonb_agg(jsonb_build_object('c', x.c, 'q', x.q, 'p', x.p)) into its
    from jsonb_to_recordset(p_items) as x(c text, q int, p numeric)
    join jsonb_to_recordset(coalesce(l.items, jsonb_build_array(jsonb_build_object('c', l.card_id, 'q', l.qty)))) as o(c text, q int) on o.c = x.c
   where x.q between 1 and o.q and x.p between 1 and 100000;
  if its is null or jsonb_array_length(its) <> jsonb_array_length(p_items) then raise exception 'bad items'; end if;
  insert into deals (chat_id, listing_id, seller, buyer, by_seller, game, lang, condition, items)
  values (c.id, l.id, case when l.type = 'sell' then uid else peer end, case when l.type = 'sell' then peer else uid end, l.type = 'sell', l.game, l.lang, l.condition, its)
  returning id into new_id;
  if p_close then update listings set status = 'done', updated_at = now() where id = l.id; end if;
  -- 對方會收到一個新訊息，入去就見到確認掣
  select '【成交】我記低咗呢單成交：' || string_agg((i->>'q') || '× ' || (i->>'c') || ' HK$' || (i->>'p'), '、') || '。請喺呢度確認。' into txt from jsonb_array_elements(its) i;
  perform chat_send(c.id, null, left(txt, 1000));
  return new_id;
end $$;

-- 對方確認（true）或者話唔啱（false）
create or replace function deal_answer(p_deal uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ch uuid;
begin
  if uid is null then raise exception 'login required'; end if;
  update deals set status = case when p_ok then 'ok' else 'no' end, done_at = now()
   where id = p_deal and status = 'pending' and uid = case when by_seller then buyer else seller end returning chat_id into ch;
  if not found then raise exception 'no deal'; end if;
  begin perform chat_send(ch, null, case when p_ok then '【成交】已確認，可以喺呢度互相評價。' else '【成交】我覺得資料唔啱，請再核對。' end);
  exception when others then null; end; -- 傳唔到訊息（例如封鎖咗）都照樣記低
end $$;

-- 評價對方（之後可以改）
create or replace function deal_rate(p_deal uuid, p_good boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); d deals;
begin
  if uid is null then raise exception 'login required'; end if;
  select * into d from deals where id = p_deal and status = 'ok' and uid in (seller, buyer);
  if not found or d.seller is null or d.buyer is null then raise exception 'no deal'; end if;
  insert into deal_ratings (deal_id, rater, ratee, good, note)
  values (d.id, uid, case when d.seller = uid then d.buyer else d.seller end, p_good, nullif(left(trim(p_note), 60), ''))
  on conflict (deal_id, rater) do update set good = excluded.good, note = excluded.note, created_at = now();
end $$;

-- 一個對話入面嘅成交（最新 5 單）。ask = 等我確認；mine = 我俾咗嘅評價；got = 對方俾我嘅（自己評咗先睇到，免得報復）
create or replace function chat_deals(p_chat uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if not exists (select 1 from chats where id = p_chat and uid in (a, b)) then raise exception 'no chat'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'game', d.game, 'lang', d.lang, 'items', d.items, 'status', d.status, 'at', d.created_at, 'sell', d.seller = uid,
             'ask', d.status = 'pending' and uid = case when d.by_seller then d.buyer else d.seller end,
             'mine', (select jsonb_build_object('good', r.good, 'note', r.note) from deal_ratings r where r.deal_id = d.id and r.rater = uid),
             'got', (select jsonb_build_object('good', r.good, 'note', r.note) from deal_ratings r where r.deal_id = d.id and r.ratee = uid
                       and exists (select 1 from deal_ratings m where m.deal_id = d.id and m.rater = uid))) order by d.created_at desc)
      from (select * from deals where chat_id = p_chat order by created_at desc limit 5) d), '[]');
end $$;

-- 一張卡最近 20 次玩家成交（公開，唔會話係邊個）
create or replace function card_deals(p_game text, p_card text, p_lang text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('p', (i->>'p')::numeric, 'q', (i->>'q')::int, 'cond', d.condition, 'd', to_char(d.done_at at time zone 'Asia/Hong_Kong', 'YYYY-MM-DD')) order by d.done_at desc), '[]')
    from (select * from deals where status = 'ok' and game = p_game and lang = p_lang and items @> jsonb_build_array(jsonb_build_object('c', p_card)) order by done_at desc limit 20) d
    cross join lateral jsonb_array_elements(d.items) i where i->>'c' = p_card;
$$;

-- 每個賣家嘅好評同差評數目：{ seller 編號: [好評, 差評] }。同一個人只計最新一次
create or replace function market_rep() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(seller_code(ratee), jsonb_build_array(g, b)), '{}')
    from (select ratee, count(*) filter (where good) g, count(*) filter (where not good) b
            from (select distinct on (ratee, rater) ratee, good from deal_ratings order by ratee, rater, created_at desc) x group by ratee) y;
$$;
-- 一個賣家最近 20 個評價（公開）
create or replace function seller_notes(p_seller text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('good', good, 'note', note, 'd', to_char(created_at at time zone 'Asia/Hong_Kong', 'YYYY-MM-DD')) order by created_at desc), '[]')
    from (select good, note, created_at from (select distinct on (ratee, rater) ratee, good, note, created_at from deal_ratings order by ratee, rater, created_at desc) x
           where seller_code(ratee) = p_seller order by created_at desc limit 20) y;
$$;

revoke all on function seller_code(uuid), deal_create(uuid, uuid, jsonb, boolean), deal_answer(uuid, boolean), deal_rate(uuid, boolean, text), chat_deals(uuid), card_deals(text, text, text), market_rep(), seller_notes(text) from public, anon, authenticated;
grant execute on function deal_create(uuid, uuid, jsonb, boolean), deal_answer(uuid, boolean), deal_rate(uuid, boolean, text), chat_deals(uuid) to authenticated;
grant execute on function card_deals(text, text, text), market_rep(), seller_notes(text) to anon, authenticated;

notify pgrst, 'reload schema';
