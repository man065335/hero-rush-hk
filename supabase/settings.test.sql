-- settings.sql 嘅自動測試（測試場用，要有 test1–test3 帳戶）。最後一定 raise exception 還原，唔會留低資料。全部 true 先算過
do $$
declare u uuid[]; l1 uuid; l2 uuid; c uuid; r jsonb; log text := '';
begin
  select array_agg(user_id order by login_id) into u from profiles where login_id in ('test1','test2','test3');
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-001','ja',100,'whatsapp','91234567','x',u[1],'one-piece') returning id into l1;
  insert into listings (condition, type, card_id, lang, price, contact_type, contact, key_hash, user_id, game) values ('binder','sell','TST-002','ja',100,'ig','othershop','x',u[3],'one-piece') returning id into l2;
  -- 暫停前：test2 同 test1 已經有對話
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true); c := chat_send(null,l1,'hi');
  begin perform set_config('request.jwt.claims','{}',true); perform set_paused(true); log := log||' anon:false'; exception when others then log := log||' anon:'||(sqlerrm='login required'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  perform save_my_info('阿一','9123 4567','旺角'); perform set_paused(true);
  r := my_info(); log := log || ' info:' || ((r->>'paused')::boolean and r->>'nickname'='阿一' and r ? 'no');
  perform save_my_info('阿二','9123 4567','旺角'); log := log || ' keep:' || ((my_info()->>'paused')::boolean);
  log := log || ' ownsee:' || exists (select 1 from public_listings where id=l1 and mine and contact='91234567');
  -- 其他人睇唔到、開唔到新私訊、攞唔到聯絡方法；舊對話照傳到；其他賣家唔受影響
  perform set_config('request.jwt.claims','{}',true);
  log := log || ' guest:' || (not exists (select 1 from public_listings where id=l1) and exists (select 1 from public_listings where id=l2));
  perform set_config('request.jwt.claims', json_build_object('sub',u[3])::text, true);
  log := log || ' hidden:' || not exists (select 1 from public_listings where id=l1);
  begin perform chat_send(null,l1,'hi'); log := log||' newchat:'||exists (select 1 from chats where least(a,b)=least(u[1],u[3]) and greatest(a,b)=greatest(u[1],u[3]) and created_at < now()); exception when others then log := log||' newchat:'||(sqlerrm='no owner'); end;
  begin perform listing_contact(l1); log := log||' contact:false'; exception when others then log := log||' contact:'||(sqlerrm='no owner'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u[2])::text, true);
  log := log || ' oldchat:' || (chat_send(c,null,'still here')=c) || ' other:' || (listing_contact(l2)='othershop');
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true); perform set_paused(false);
  perform set_config('request.jwt.claims','{}',true);
  log := log || ' resume:' || exists (select 1 from public_listings where id=l1 and contact is null and member_no is not null);
  -- 回報問題
  delete from feedback;
  perform send_feedback('  登入唔到呀  ','/one-piece/','UA');
  log := log || ' fbguest:' || exists (select 1 from feedback where user_id is null and body='登入唔到呀' and page='/one-piece/');
  begin perform send_feedback('abc'); log := log||' fbshort:false'; exception when others then log := log||' fbshort:'||(sqlerrm='bad feedback'); end;
  begin perform send_feedback(repeat('a',1001)); log := log||' fblong:false'; exception when others then log := log||' fblong:'||(sqlerrm='bad feedback'); end;
  for i in 2..50 loop perform send_feedback('guest report '||i); end loop;
  begin perform send_feedback('one too many'); log := log||' fbguestcap:false'; exception when others then log := log||' fbguestcap:'||(sqlerrm='too many feedback'); end;
  update feedback set created_at = now() - interval '181 days' where body='登入唔到呀';
  perform set_config('request.jwt.claims', json_build_object('sub',u[1])::text, true);
  for i in 1..10 loop perform send_feedback('my report '||i); end loop;
  begin perform send_feedback('one too many'); log := log||' fbcap:false'; exception when others then log := log||' fbcap:'||(sqlerrm='too many feedback'); end;
  log := log || ' fbold:' || not exists (select 1 from feedback where body='登入唔到呀');
  r := my_export(); log := log || ' export:' || (jsonb_array_length(r->'feedback')=10 and r ? 'ratings_given' and r->'info' ? 'paused');
  log := log || ' admin:' || (select count(*)=10 from admin.feedback where member_no = 'M'||member_no(u[1]));
  delete from auth.users where id=u[1];
  log := log || ' erase:' || not exists (select 1 from feedback where body like 'my report%');
  log := log || ' locked:' || (not (has_table_privilege('anon','feedback','select') or has_table_privilege('authenticated','feedback','select') or has_table_privilege('authenticated','feedback','insert') or has_table_privilege('authenticated','member_info','select')
    or has_schema_privilege('authenticated','admin','usage') or has_function_privilege('anon','set_paused(boolean)','execute') or has_function_privilege('anon','my_info()','execute') or has_function_privilege('authenticated','check_paused()','execute')))
    || ' open:' || (has_function_privilege('anon','send_feedback(text,text,text)','execute') and has_function_privilege('authenticated','set_paused(boolean)','execute') and has_table_privilege('anon','public_listings','select'));
  raise exception 'RESULT%', log;
end $$;
