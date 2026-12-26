-- 影相放售使用統計：每個會員每個月用「影相放售」放咗幾多款、幾多張卡。淨係數目，唔記相，亦唔記係咩卡。
-- 要先行過 settings.sql。喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。重複行都冇問題。
--
--   * 網站同 App 由影相放售放嘅帖改用 create_scan_listing：放帖同記數一齊做，放唔到就唔會計。普通放帖照用 create_listing，唔會計。
--   * 第時要設免費額或者訂閱，就喺 create_scan_listing 放帖之前查。
--   * 淨係留最近 12 個月。刪除帳戶會一齊刪。
--   * 管理員睇數：Table Editor 左上角 schema 揀 admin → scan_usage。

create table if not exists scan_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month   date not null, -- 嗰個月 1 號（香港時間）
  kinds   int not null,  -- 幾多款
  cards   int not null,  -- 幾多張（連重複）
  primary key (user_id, month)
);
alter table scan_usage enable row level security;
revoke all on scan_usage from anon, authenticated;

create or replace function create_scan_listing(
  p_key text, p_type text, p_card_id text, p_lang text, p_price numeric, p_qty int,
  p_condition text, p_area text, p_contact_type text, p_contact text, p_nickname text, p_note text,
  p_items jsonb default null, p_ts text default null, p_photos text[] default null, p_game text default 'hero-rush'
) returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid; m date := date_trunc('month', now() at time zone 'Asia/Hong_Kong');
begin
  new_id := create_listing(p_key, p_type, p_card_id, p_lang, p_price, p_qty, p_condition, p_area, p_contact_type, p_contact,
                           p_nickname, p_note, p_items, p_ts, p_photos, p_game);
  insert into scan_usage as s (user_id, month, kinds, cards)
  values (auth.uid(), m, coalesce(jsonb_array_length(p_items), 1),
          coalesce((select sum((x ->> 'q')::int) from jsonb_array_elements(p_items) x), p_qty, 1))
  on conflict (user_id, month) do update set kinds = s.kinds + excluded.kinds, cards = s.cards + excluded.cards;
  delete from scan_usage where month < m - interval '11 months';
  return new_id;
end $$;

create or replace view admin.scan_usage as
  select to_char(s.month, 'YYYY-MM') as month, 'M' || public.member_no(s.user_id) as member_no, s.kinds, s.cards
  from public.scan_usage s order by s.month desc, s.cards desc;
revoke all on admin.scan_usage from public, anon, authenticated;

-- 「下載我嘅資料」加埋呢啲數目；其餘同 settings.sql 一樣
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
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'body', body, 'page', page, 'device', device)) from feedback where user_id = uid), '[]'),
    'scan_usage', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(month, 'YYYY-MM'), 'kinds', kinds, 'cards', cards) order by month) from scan_usage where user_id = uid), '[]'));
end $$;

revoke all on function create_scan_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text, text[], text), my_export() from public, anon, authenticated;
grant execute on function create_scan_listing(text, text, text, text, numeric, int, text, text, text, text, text, text, jsonb, text, text[], text), my_export() to authenticated;

notify pgrst, 'reload schema';
