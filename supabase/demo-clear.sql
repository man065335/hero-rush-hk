-- 清走 demo.sql 放入嘅示範資料。只可以喺測試資料庫行
do $$
declare me uuid;
begin
  select user_id into me from profiles where login_id = 'test5';
  if me is null then raise exception '呢個資料庫冇 test5，唔好喺正式資料庫行'; end if;
  -- 只會清走示範資料（編號 d0d0d0d0 開頭，或者時間尾數係 .777777 秒），其他嘢唔會郁
  delete from deals where id::text like 'd0d0d0d0-%';
  delete from listings where id::text like 'd0d0d0d0-%';
  delete from chat_messages m using chats c where c.id = m.chat_id and me in (c.a, c.b) and extract(microseconds from m.created_at)::bigint % 1000000 = 777777;
  delete from chats where id::text like 'd0d0d0d0-%';
  delete from watch_items where user_id = me and extract(microseconds from created_at)::bigint % 1000000 = 777777;
  delete from user_decks where user_id = me and id like 'demo-%';
  delete from collection_items where user_id = me and extract(microseconds from created_at)::bigint % 1000000 = 777777;
  delete from follows where user_id = me and extract(microseconds from created_at)::bigint % 1000000 = 777777;
end $$;
