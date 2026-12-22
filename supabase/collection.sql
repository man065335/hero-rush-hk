-- 我的卡冊：記低自己有咩卡、幾多張、幾錢買，網站同 App 同步。要先行過 auth.sql。
-- 喺 Supabase → SQL Editor 貼上成個檔案，按 Run 一次。
--
--   * 每行一張卡：遊戲 + 卡號 + 語言。只可以經 collection_sync() 讀寫自己嗰份，其他人睇唔到。
--   * 同步方法同購物車（cart.sql）一樣：裝置只傳自己改過嘅行。

create table if not exists collection_items (
  user_id    uuid not null references auth.users (id) on delete cascade,
  game       text not null check (game ~ '^[a-z0-9-]{2,20}$'),
  card_id    text not null check (char_length(card_id) between 3 and 30),
  lang       text not null check (lang ~ '^[a-z]{2}$'),
  qty        int not null check (qty between 1 and 999),
  cost       numeric(10,1) check (cost is null or cost between 0 and 1000000), -- 每張買入價（港幣），null = 冇填
  created_at timestamptz not null default now(),
  primary key (user_id, game, card_id, lang)
);
alter table collection_items enable row level security;
revoke all on collection_items from anon, authenticated;

-- p_set / p_del：呢部機改過／刪咗嘅行 [{"g":遊戲,"c":卡號,"l":語言,"q":張數,"p":買入價或 null}]
-- p_merge：啱啱登入，將未登入時記低嘅卡合併入去（張數取大嗰個）。回傳成個卡冊（t = 加入時間，毫秒）。
create or replace function collection_sync(p_set jsonb default '[]', p_del jsonb default '[]', p_merge boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if jsonb_typeof(p_set) <> 'array' or jsonb_typeof(p_del) <> 'array' or jsonb_array_length(p_set) > 2000 or jsonb_array_length(p_del) > 2000 then
    raise exception 'bad collection';
  end if;
  delete from collection_items t using jsonb_to_recordset(p_del) as d(g text, c text, l text)
   where t.user_id = uid and t.game = d.g and t.card_id = d.c and t.lang = d.l;
  insert into collection_items as t (user_id, game, card_id, lang, qty, cost)
  select distinct on (s.g, s.c, s.l) uid, s.g, s.c, s.l, least(999, greatest(1, s.q))::int, case when s.p between 0 and 1000000 then s.p end
    from jsonb_to_recordset(p_set) as s(g text, c text, l text, q numeric, p numeric)
   where s.g ~ '^[a-z0-9-]{2,20}$' and char_length(s.c) between 3 and 30 and s.l ~ '^[a-z]{2}$' and s.q is not null
  on conflict (user_id, game, card_id, lang) do update
    set qty = case when p_merge then greatest(t.qty, excluded.qty) else excluded.qty end,
        cost = case when p_merge then coalesce(t.cost, excluded.cost) else excluded.cost end;
  if (select count(*) from collection_items where user_id = uid) > 2000 then raise exception 'collection full'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('g', game, 'c', card_id, 'l', lang, 'q', qty, 'p', cost, 't', floor(extract(epoch from created_at) * 1000)) order by created_at, game, card_id, lang)
                     from collection_items where user_id = uid), '[]');
end $$;
revoke all on function collection_sync(jsonb, jsonb, boolean) from public, anon;
grant execute on function collection_sync(jsonb, jsonb, boolean) to authenticated;

notify pgrst, 'reload schema';
