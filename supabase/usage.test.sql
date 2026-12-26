-- usage.sql 嘅自動測試（測試場用，要有 test1、test2 帳戶）。最後一定 raise exception 還原，唔會留低帖同數目。全部 true 先算過
do $$
declare u uuid[]; r jsonb; id1 uuid; log text := ''; k text := repeat('k', 24); m date := date_trunc('month', now() at time zone 'Asia/Hong_Kong');
  its jsonb := '[{"c":"TST-001","q":1,"p":5},{"c":"TST-002","q":2,"p":5},{"c":"TST-003","q":3,"p":5}]';
begin
  select array_agg(user_id order by login_id) into u from profiles where login_id in ('test1','test2');
  execute 'create or replace function verify_turnstile(p_token text) returns boolean language sql as ''select true'''; -- 喺 SQL 度過唔到機械人檢查，暫時當過；完咗會還原
  delete from scan_usage;
  perform set_config('request.jwt.claims','{}',true);
  begin perform create_scan_listing(k,'sell','TST-001','ja',5,2,'binder',null,'dm','dm',null,null,null,null,null,'one-piece'); log := log||' anon:false'; exception when others then log := log||' anon:'||(sqlerrm='login required'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  -- 普通放帖唔計；影相放售先計
  perform create_listing(k,'sell','TST-001','ja',5,9,'binder',null,'dm','dm',null,null,null,null,null,'one-piece');
  log := log || ' normal:' || not exists (select 1 from scan_usage);
  id1 := create_scan_listing(k,'sell','TST-001','ja',5,2,'binder','旺角','dm','dm','阿一','備註',null,null,null,'one-piece');
  log := log || ' one:' || exists (select 1 from scan_usage where user_id=u[1] and month=m and kinds=1 and cards=2)
    || ' post:' || exists (select 1 from listings where id=id1 and user_id=u[1] and type='sell' and card_id='TST-001' and lang='ja' and price=5 and qty=2 and condition='binder' and area='旺角' and contact_type='dm' and nickname='阿一' and note='備註' and game='one-piece' and items is null and photos is null);
  id1 := create_scan_listing(k,'sell','TST-001','ja',null,6,'binder',null,'dm','dm',null,null,its,null,null,'one-piece');
  log := log || ' merged:' || exists (select 1 from scan_usage where user_id=u[1] and month=m and kinds=4 and cards=8) || ' items:' || exists (select 1 from listings where id=id1 and items=its and qty=6);
  -- 放唔到就唔計
  begin perform create_scan_listing(k,'sell','TST-001','ja',5,1,null,null,'dm','dm',null,null,null,null,null,'one-piece'); log := log||' nocond:false'; exception when others then log := log||' nocond:'||(sqlerrm like '卡況%'); end;
  begin perform create_scan_listing(k,'sell','TST-001','ja',5,1,'mint',null,'dm','dm',null,null,null,null,array[repeat('a',32)||'/0.jpg'],'one-piece'); log := log||' nophoto:false'; exception when others then log := log||' nophoto:'||(sqlerrm='bad photos'); end;
  log := log || ' failfree:' || exists (select 1 from scan_usage where user_id=u[1] and month=m and kinds=4 and cards=8);
  -- 各自計；淨係留 12 個月
  insert into scan_usage values (u[1], m - interval '12 months', 7, 7), (u[1], m - interval '11 months', 3, 5);
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true);
  perform create_scan_listing(k,'sell','TST-009','ja',5,1,'binder',null,'dm','dm',null,null,null,null,null,'one-piece');
  log := log || ' apart:' || (exists (select 1 from scan_usage where user_id=u[2] and month=m and kinds=1 and cards=1) and exists (select 1 from scan_usage where user_id=u[1] and month=m and kinds=4 and cards=8))
    || ' keep12:' || ((select count(*) from scan_usage where user_id=u[1])=2 and exists (select 1 from scan_usage where user_id=u[1] and kinds=3));
  -- 每 10 分鐘 10 個帖嘅限制照舊，過咗限都唔計
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  for i in 4..10 loop perform create_scan_listing(k,'sell','TST-001','ja',5,1,'binder',null,'dm','dm',null,null,null,null,null,'one-piece'); end loop;
  begin perform create_scan_listing(k,'sell','TST-001','ja',5,1,'binder',null,'dm','dm',null,null,null,null,null,'one-piece'); log := log||' limit:false'; exception when others then log := log||' limit:'||(sqlerrm like 'too many posts%'); end;
  log := log || ' sum:' || exists (select 1 from scan_usage where user_id=u[1] and month=m and kinds=11 and cards=15);
  -- 下載我嘅資料：淨係自己嗰份，舊欄冇少到；管理員睇到會員編號
  r := my_export();
  log := log || ' export:' || (r->'scan_usage' = jsonb_build_array(jsonb_build_object('month',to_char(m - interval '11 months','YYYY-MM'),'kinds',3,'cards',5), jsonb_build_object('month',to_char(m,'YYYY-MM'),'kinds',11,'cards',15)))
    || ' oldkeys:' || (r ?& array['account','info','listings','collection','cart','messages_sent','deals','ratings_given','feedback'])
    || ' admin:' || (select count(*)=1 from admin.scan_usage where month=to_char(m,'YYYY-MM') and member_no='M'||member_no(u[1]) and kinds=11 and cards=15);
  delete from auth.users where id=u[1];
  log := log || ' erase:' || (not exists (select 1 from scan_usage where user_id=u[1]) and exists (select 1 from scan_usage where user_id=u[2]));
  k := '(text,text,text,text,numeric,int,text,text,text,text,text,text,jsonb,text,text[],text)';
  log := log || ' locked:' || (not (has_table_privilege('anon','scan_usage','select') or has_table_privilege('authenticated','scan_usage','select,insert,update,delete') or has_schema_privilege('authenticated','admin','usage')
    or has_function_privilege('anon','create_scan_listing'||k,'execute') or has_function_privilege('anon','my_export()','execute')) and (select relrowsecurity from pg_class where oid='scan_usage'::regclass))
    || ' open:' || (has_function_privilege('authenticated','create_scan_listing'||k,'execute') and has_function_privilege('authenticated','create_listing'||k,'execute') and has_function_privilege('authenticated','my_export()','execute'));
  raise exception 'RESULT%', log;
end $$;
