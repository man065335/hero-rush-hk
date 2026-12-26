-- 購物車同步：登入咗，網站同 App（同埋唔同遊戲）用同一架購物車。要先行過 auth.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   * 每行一張卡：遊戲 + 卡號 + 賣家帖子（'' = 未揀賣家）。只可以經 cart_sync() 讀寫自己嗰架。
--   * 裝置只傳自己改過嘅行，所以兩部機同時用都唔會互相蓋走。

create table if not exists cart_items (
  user_id    uuid not null references auth.users (id) on delete cascade,
  game       text not null check (game ~ '^[a-z0-9-]{2,20}$'),
  card_id    text not null check (char_length(card_id) between 3 and 30),
  listing    text not null default '' check (char_length(listing) <= 40),
  qty        int not null check (qty between 1 and 99),
  price      numeric(10,1) check (price is null or price between 1 and 100000),
  created_at timestamptz not null default now(),
  primary key (user_id, game, card_id, listing)
);
alter table cart_items enable row level security;
revoke all on cart_items from anon, authenticated;

-- p_set / p_del：呢部機改過／刪咗嘅行 [{"g":遊戲,"c":卡號,"l":帖子或 null,"q":數量,"p":單價或 null}]
-- p_merge：啱啱登入，將未登入時揀嘅卡合併入去（張數取大嗰個）。回傳成架購物車。
create or replace function cart_sync(p_set jsonb default '[]', p_del jsonb default '[]', p_merge boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if jsonb_typeof(p_set) <> 'array' or jsonb_typeof(p_del) <> 'array' or jsonb_array_length(p_set) > 300 or jsonb_array_length(p_del) > 300 then
    raise exception 'bad cart';
  end if;
  delete from cart_items t using jsonb_to_recordset(p_del) as d(g text, c text, l text)
   where t.user_id = uid and t.game = d.g and t.card_id = d.c and t.listing = coalesce(d.l, '');
  insert into cart_items as t (user_id, game, card_id, listing, qty, price)
  select distinct on (s.g, s.c, coalesce(s.l, '')) uid, s.g, s.c, coalesce(s.l, ''), least(99, greatest(1, s.q))::int,
         case when s.p between 1 and 100000 then s.p end
    from jsonb_to_recordset(p_set) as s(g text, c text, l text, q numeric, p numeric)
   where s.g ~ '^[a-z0-9-]{2,20}$' and char_length(s.c) between 3 and 30 and char_length(coalesce(s.l, '')) <= 40 and s.q is not null
  on conflict (user_id, game, card_id, listing) do update
    set qty = case when p_merge then greatest(t.qty, excluded.qty) else excluded.qty end,
        price = case when p_merge then coalesce(t.price, excluded.price) else excluded.price end;
  if (select count(*) from cart_items where user_id = uid) > 300 then raise exception 'cart full'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('g', game, 'c', card_id, 'l', nullif(listing, ''), 'q', qty, 'p', price) order by created_at, game, card_id)
                     from cart_items where user_id = uid), '[]');
end $$;
revoke all on function cart_sync(jsonb, jsonb, boolean) from public, anon;
grant execute on function cart_sync(jsonb, jsonb, boolean) to authenticated;

notify pgrst, 'reload schema';
