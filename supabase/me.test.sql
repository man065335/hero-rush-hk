-- me.sql 嘅自動測試（測試場用，要有 test1–test3 帳戶）。最後一定 raise exception 還原，唔會留低資料。全部 true 先算過
do $$
declare u uuid[]; l1 uuid; l2 uuid; l3 uuid; c uuid; d uuid; r jsonb; s text; log text := '';
begin
  select array_agg(user_id order by login_id) into u from profiles where login_id in ('test1','test2','test3');
  delete from watch_items where user_id = any(u); delete from user_decks where user_id = any(u); delete from follows where user_id = any(u); delete from listing_asks where user_id = any(u);
  delete from chats where a = any(u) and b = any(u); delete from deals where seller = any(u) or buyer = any(u); delete from contact_views where user_id = any(u);
  delete from listings where user_id = any(u); delete from deal_ratings where ratee = any(u); update member_info set paused = false where user_id = any(u);
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-001','ja',100,'whatsapp','91234567','x',u[1],'one-piece') returning id into l1;
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-002','ja',50,'dm','dm','x',u[1],'digimon') returning id into l2;

  -- 收藏
  perform set_config('request.jwt.claims','{}',true);
  begin perform watch_sync(); log := log||' wanon:false'; exception when others then log := log||' wanon:'||(sqlerrm='login required'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true);
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":120.55,"t":1700000000000},{"g":"yugioh","c":"TST-009","l":"ja","p":null},{"g":"BAD GAME","c":"TST-009","l":"ja","p":1}]');
  log := log || ' watch:' || (jsonb_array_length(r)=2 and (r->0->>'p')::numeric=120.55 and (r->0->>'t')::numeric=1700000000000 and r->1->'p'='null');
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80}]','[]',true); log := log || ' wmerge:' || ((r->0->>'p')::numeric=120.55);
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80}]','[{"g":"yugioh","c":"TST-009","l":"ja"}]'); log := log || ' wset:' || (jsonb_array_length(r)=1 and (r->0->>'p')::numeric=80);
  -- 目標價：設定、舊版冇傳就照留、取消、亂填當冇、登入合併
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80,"a":60.5}]'); log := log || ' aset:' || ((r->0->>'a')::numeric=60.5);
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":75}]'); log := log || ' akeep:' || ((r->0->>'a')::numeric=60.5 and (r->0->>'p')::numeric=75);
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80,"a":10}]','[]',true); log := log || ' amerge:' || ((r->0->>'a')::numeric=60.5);
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80,"a":null}]'); log := log || ' aoff:' || (r->0->'a'='null');
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80,"a":10}]','[]',true); log := log || ' amove:' || ((r->0->>'a')::numeric=10);
  r := watch_sync('[{"g":"one-piece","c":"TST-001","l":"ja","p":80,"a":-5}]'); log := log || ' abad:' || (r->0->'a'='null');
  log := log || ' aexport:' || (my_export()->'favourites'->0 ? 'alert');
  begin perform watch_sync((select jsonb_agg(jsonb_build_object('g','one-piece','c','ZZZ-'||i,'l','ja')) from generate_series(1,2000) i)); log := log||' wfull:false'; exception when others then log := log||' wfull:'||(sqlerrm='watch full'); end;
  -- 牌組
  r := deck_sync('[{"g":"one-piece","i":"dabc1","n":"  紅魯夫  ","c":{"TST-001":4},"p":{"TST-001":12.5}},{"g":"digimon","i":"dabc2","n":"","c":{"TST-002":1}}]');
  log := log || ' deck:' || (jsonb_array_length(r)=2 and r @> '[{"i":"dabc1","n":"紅魯夫","c":{"TST-001":4},"p":{"TST-001":12.5}},{"i":"dabc2","n":"未命名","p":{}}]');
  r := deck_sync('[{"g":"one-piece","i":"dabc1","n":"改名","c":{"TST-001":2}}]','[{"g":"digimon","i":"dabc2"}]'); log := log || ' dset:' || (jsonb_array_length(r)=1 and r->0->>'n'='改名' and r->0->'c'='{"TST-001":2}');
  begin perform deck_sync('[{"g":"one-piece","i":"d x","n":"a","c":{}}]'); log := log||' dbad:false'; exception when check_violation then log := log||' dbad:true'; end;
  begin perform deck_sync(jsonb_build_array(jsonb_build_object('g','one-piece','i','big','n','a','c',(select jsonb_object_agg('CARD-'||i,1) from generate_series(1,3000) i)))); log := log||' dbig:false'; exception when check_violation then log := log||' dbig:true'; end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[3])::text, true);
  log := log || ' apart:' || (watch_sync()='[]' and deck_sync()='[]' and my_deals()='[]' and my_follows()='[]');

  -- 帖子成效：訪客同其他人計，帖主自己唔計；同一次重複嘅編號只計一次
  perform set_config('request.jwt.claims','{}',true); perform post_seen(array[l1,l1,l2]);
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true); perform post_seen(array[l1]);
  begin perform post_seen('{}'); log := log||' vempty:false'; exception when others then log := log||' vempty:'||(sqlerrm='bad ids'); end;
  begin perform post_seen((select array_agg(gen_random_uuid()) from generate_series(1,61))); log := log||' vmany:false'; exception when others then log := log||' vmany:'||(sqlerrm='bad ids'); end;
  perform listing_contact(l1); c := chat_send(null,l1,'hi'); perform chat_send(c,l2,'and this one'); perform chat_send(c,null,'hello?');
  perform set_config('request.jwt.claims', json_build_object('sub',u[3])::text, true); perform listing_contact(l1);
  log := log || ' spystats:' || (my_post_stats()='{}');
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true); perform post_seen(array[l1]);
  r := my_post_stats(); log := log || ' stats:' || (r->(l1::text)='[2, 2]' and r->(l2::text)='[1, 1]');

  -- 成交紀錄同會員卡
  perform chat_send(c,null,'ok'); d := deal_create(c,l1,'[{"c":"TST-001","q":1,"p":95}]',false);
  log := log || ' askself:' || (my_todo()->>'ask'='0' and my_deals()->0->>'ask'='false' and my_deals()->0->>'sell'='true');
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true);
  r := my_deals(); log := log || ' ask:' || (my_todo()->>'ask'='1' and r->0->>'ask'='true' and r->0->>'sell'='false' and r->0->>'chat'=c::text and r->0->>'who' is not null and r::text not like '%'||u[1]::text||'%');
  perform deal_answer(d,true); r := my_todo(); log := log || ' rate:' || (r->>'ask'='0' and r->>'rate'='1');
  perform deal_rate(d,true,'好'); log := log || ' rated:' || (my_todo()->>'rate'='0' and my_deals()->0->'mine'->>'good'='true' and my_deals()->0->'got'='null');
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  r := my_todo(); log := log || ' good:' || (r->>'good'='1' and r->>'bad'='0' and r->>'rate'='1' and my_deals()->0->'got'='null'); -- 自己未評，睇唔到對方嗰個
  update listings set expires_at = now() + interval '3 days' where id = l2; log := log || ' soon:' || (my_todo()->'soon'='{"digimon": 1}');

  -- 追蹤
  begin perform follow_seller(l1); log := log||' fself:false'; exception when others then log := log||' fself:'||(sqlerrm='own listing'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true);
  s := follow_seller(l1); perform follow_seller(l1);
  log := log || ' follow:' || (s=(select seller from public_listings where id=l1) and my_todo()->'follow'=jsonb_build_array(s) and my_todo()->>'news'='0');
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game, items, created_at) values ('binder','sell','TST-003','ja',null,'dm','dm','x',u[1],'gundam','[{"c":"TST-003","q":1,"p":5},{"c":"TST-004","q":1,"p":6}]', now() + interval '1 second') returning id into l3;
  r := my_follows(); log := log || ' news:' || (my_todo()->>'news'='1' and jsonb_array_length(r)=1 and r->0->>'n'='3' and r->0->>'new'='1' and r->0->'posts'->0->>'g'='gundam' and r->0->'posts'->0->>'k'='2' and r->0->'posts'->0->>'new'='true' and r->0->>'no' is not null and r::text not like '%'||u[1]::text||'%');
  update member_info set paused = true where user_id = u[1]; insert into member_info (user_id, paused) values (u[1], true) on conflict do nothing;
  log := log || ' paused:' || (my_todo()->>'news'='0' and my_follows()->0->>'n'='0'); update member_info set paused = false where user_id = u[1];
  update chats set b_block = true where id = c; log := log || ' blocked:' || (my_todo()->>'news'='0' and my_follows()->0->'posts'='[]'); update chats set b_block = false where id = c;
  update follows set seen_at = now() - interval '1 day' where user_id = u[2]; perform follows_seen(); log := log || ' seen:' || (my_todo()->>'news'='1'); -- 1 秒後嗰個仍然算新
  r := my_export(); log := log || ' export:' || (jsonb_array_length(r->'favourites')=1 and jsonb_array_length(r->'decks')=1 and r->'following'->0->>'member' like 'M%' and jsonb_array_length(r->'enquired')=2 and r ? 'feedback' and r ? 'collection' and r::text not like '%'||u[2]::text||'%');
  perform set_config('request.jwt.claims', json_build_object('sub',u[3])::text, true); perform unfollow_seller(s);
  log := log || ' notmine:' || exists (select 1 from follows where user_id=u[2]);
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true); perform unfollow_seller(s); log := log || ' unfollow:' || (my_follows()='[]');

  -- 刪除帖子、帳戶會一齊清走
  perform follow_seller(l1); delete from listings where id = l1; log := log || ' gone:' || not exists (select 1 from listing_stats where listing_id=l1 union all select 1 from listing_asks where listing_id=l1);
  log := log || ' cascade:' || (select count(*)=7 from pg_constraint where contype='f' and confdeltype='c' and conrelid in ('watch_items'::regclass,'user_decks'::regclass,'follows'::regclass,'listing_stats'::regclass,'listing_asks'::regclass) and (confrelid='auth.users'::regclass or confrelid='listings'::regclass));
  log := log || ' locked:' || not exists (select 1 from unnest(array['watch_items','user_decks','follows','listing_stats','listing_asks']) t, unnest(array['anon','authenticated']) w, unnest(array['select','insert','update','delete']) p where has_table_privilege(w,t,p));
  log := log || ' fn:' || (not exists (select 1 from unnest(array['watch_sync(jsonb,jsonb,boolean)','deck_sync(jsonb,jsonb,boolean)','my_deals()','my_post_stats()','follow_seller(uuid)','unfollow_seller(text)','follows_seen()','my_follows()','my_todo()','my_export()','chat_send(uuid,uuid,text)','follow_posts(uuid)','count_ask()']) f where has_function_privilege('anon',f,'execute'))
    and not has_function_privilege('authenticated','follow_posts(uuid)','execute') and not has_function_privilege('authenticated','count_ask()','execute') and has_function_privilege('anon','post_seen(uuid[])','execute') and has_function_privilege('authenticated','chat_send(uuid,uuid,text)','execute'));
  raise exception 'RESULT%', log;
end $$;
