-- privacy.sql 嘅自動測試（測試場用，要有 test1–test5 帳戶）。最後一定 raise exception 還原，唔會留低資料。全部 true 先算過
do $$
declare u uuid[]; l1 uuid; l2 uuid; lx uuid; c uuid; d uuid; r jsonb; n int; log text := '';
begin
  select array_agg(user_id order by login_id) into u from profiles where login_id in ('test1','test2','test3','test4','test5');
  insert into listings (condition, type, card_id, lang, price, qty, contact_type, contact, nickname, note, key_hash, user_id, game) values ('binder','sell','TST-001','ja',100,3,'whatsapp','91234567','阿一','備註','x',u[1],'one-piece') returning id into l1;
  perform set_config('request.jwt.claims','{}',true);
  log := log || ' hidden:' || (select contact is null and contact_type='whatsapp' from public_listings where id=l1);
  begin perform listing_contact(l1); log := log||' anon:false'; exception when others then log := log||' anon:'||(sqlerrm='login required'); end;
  begin perform report_listing(l1); log := log||' anonreport:false'; exception when others then log := log||' anonreport:'||(sqlerrm='login required'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  log := log || ' own:' || (select contact='91234567' from public_listings where id=l1);
  begin perform report_listing(l1); log := log||' ownreport:false'; exception when others then log := log||' ownreport:'||(sqlerrm='own listing'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true);
  log := log || ' reveal:' || (listing_contact(l1)='91234567' and (select contact is null from public_listings where id=l1));
  for i in 1..29 loop
    insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-001','ja',1,'ig','abc'||i,'x',u[1],'one-piece') returning id into lx; perform listing_contact(lx);
  end loop;
  log := log || ' again:' || (listing_contact(l1)='91234567');
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-001','ja',1,'ig','abcz','x',u[1],'one-piece') returning id into lx;
  begin perform listing_contact(lx); log := log||' limit:false'; exception when others then log := log||' limit:'||(sqlerrm='too many contacts'); end;
  perform report_listing(l1,null,'fake'); perform report_listing(l1,null,'spam'); perform report_listing(l1);
  log := log || ' once:' || (select reports=1 from listings where id=l1);
  perform set_config('request.jwt.claims', json_build_object('sub',u[3])::text, true); perform report_listing(l1,null,'bad');
  log := log || ' two:' || exists (select 1 from public_listings where id=l1);
  perform set_config('request.jwt.claims', json_build_object('sub',u[4])::text, true); perform report_listing(l1,null,'zzz');
  log := log || ' three:' || not exists (select 1 from public_listings where id=l1);
  update listings set status='done', updated_at=now()-interval '31 days', photos=null where id=l1;
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-001','ja',1,'ig','keepme','x',u[1],'one-piece') returning id into l2;
  log := log || ' purge:' || (select contact='dm' and nickname is null and note is null from listings where id=l1) || ' keep:' || (select contact='keepme' from listings where id=l2);
  -- 刪除帳戶
  update auth.users set encrypted_password = crypt('right-pass-1', gen_salt('bf',4)) where id=u[1];
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true); c := chat_send(null,l2,'hi');
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true); perform chat_send(c,null,'ok');
  d := deal_create(c,l2,'[{"c":"TST-001","q":1,"p":77}]');
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true); perform deal_answer(d,true); perform deal_rate(d,true,'good');
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  perform save_my_info('阿一','9123 4567','旺角'); perform collection_sync('[{"g":"one-piece","c":"OP01-001","l":"ja","q":1,"p":null}]');
  r := my_export(); log := log || ' export:' || (r->'info'->>'phone'='9123 4567' and jsonb_array_length(r->'listings')>=30 and jsonb_array_length(r->'collection')>=1 and r::text not like '%key_hash%' and r::text not like '%encrypted%');
  log := log || ' wrongpw:' || (not delete_my_account('nope'));
  log := log || ' logged:' || (exists (select 1 from auth.users where id=u[1]) and exists (select 1 from login_attempts where login_id='test1'));
  log := log || ' delete:' || delete_my_account('right-pass-1');
  select (select count(*) from auth.users where id=u[1]) + (select count(*) from profiles where user_id=u[1]) + (select count(*) from member_info where user_id=u[1]) + (select count(*) from listings where user_id=u[1])
       + (select count(*) from collection_items where user_id=u[1]) + (select count(*) from cart_items where user_id=u[1]) + (select count(*) from chats where u[1] in (a,b)) + (select count(*) from chat_messages where sender=u[1]) + (select count(*) from deal_ratings where u[1] in (rater,ratee)) into n;
  log := log || ' gone:' || (n=0) || ' price:' || ((card_deals('one-piece','TST-001','ja')->0->>'p')='77') || ' unlinked:' || (select seller is null and chat_id is null and listing_id is null from deals where id=d);
  log := log || ' priv:' || (not has_function_privilege('anon','listing_contact(uuid)','execute') and not has_function_privilege('anon','delete_my_account(text)','execute') and not has_function_privilege('anon','my_export()','execute') and not has_function_privilege('anon','report_listing(uuid,text,text)','execute') and not has_table_privilege('authenticated','contact_views','select') and not has_table_privilege('authenticated','listing_reports','select'));
  raise exception 'RESULT%', log;
end $$;
