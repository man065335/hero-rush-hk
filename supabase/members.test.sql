-- members.sql 嘅自動測試（測試場用，要有 test1、test2 帳戶）。最後一定 raise exception 還原，唔會留低資料。全部 true 先算過
do $$
declare u1 uuid; u2 uuid; l1 uuid; c uuid; n1 int; nid uuid := gen_random_uuid(); r jsonb; log text := '';
begin
  select user_id into u1 from profiles where login_id='test1'; select user_id into u2 from profiles where login_id='test2';
  log := log || ' all:' || (select count(*) = (select count(*) from auth.users) from member_numbers where user_id is not null);
  select no into n1 from member_numbers where user_id = u1;
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-001','ja',1,'whatsapp','91234567','x',u1,'one-piece') returning id into l1;
  perform set_config('request.jwt.claims','{}',true);
  log := log || ' post:' || (select member_no = n1 and contact is null from public_listings where id = l1);
  perform set_config('request.jwt.claims', json_build_object('sub',u2)::text, true);
  log := log || ' mine:' || ((my_info()->>'no')::int = (select no from member_numbers where user_id=u2)) || ' with:' || ((chat_with(l1)->>'no')::int = n1);
  c := chat_send(null,l1,'hi'); r := chat_read(c); log := log || ' read:' || ((r->>'no')::int = n1 and jsonb_array_length(r->'msgs') >= 1);
  insert into auth.users (id) values (nid);
  log := log || ' new:' || exists (select 1 from member_numbers where user_id = nid);
  select no into n1 from member_numbers where user_id = nid; delete from auth.users where id = nid;
  log := log || ' retired:' || (select user_id is null from member_numbers where no = n1);
  log := log || ' admin:' || (select count(*) = (select count(*) from auth.users) from admin.members) || ' found:' || (select login_id='test1' from admin.members where user_id = u1);
  perform report_listing(l1,null,'fake'); log := log || ' reports:' || (select reason='fake' and post_owner like 'M%' from admin.reports where listing_id = l1);
  log := log || ' priv:' || (not has_schema_privilege('anon','admin','usage') and not has_schema_privilege('authenticated','admin','usage') and not has_table_privilege('authenticated','member_numbers','select') and not has_function_privilege('authenticated','member_no(uuid)','execute') and has_function_privilege('authenticated','my_info()','execute') and not has_function_privilege('anon','my_info()','execute'));
  raise exception 'RESULT%', log;
end $$;
