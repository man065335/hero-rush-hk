-- messages.sql 嘅自動測試（測試場用，要有 test1–test3 帳戶）。最後一定 raise exception 還原，唔會留低資料。全部 true 先算過
do $$
declare u1 uuid; u2 uuid; u3 uuid; l1 uuid; c uuid; r jsonb; log text := ''; ok boolean;
begin
  select user_id into u1 from profiles where login_id='test1'; select user_id into u2 from profiles where login_id='test2'; select user_id into u3 from profiles where login_id='test3';
  select id into l1 from listings where user_id=u1 and status='active' limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub',u2)::text, true);
  if auth.uid() <> u2 then raise exception 'claims'; end if;
  r := chat_with(l1); log := log || ' with:' || (r->>'name'='M'||member_no(u1) and r->>'chat' is null);
  c := chat_send(null,l1,' hello '); log := log || ' same:' || (chat_send(null,l1,'two')=c);
  r := chat_list(); log := log || ' list2:' || (jsonb_array_length(r)=1 and r->0->>'n'='0' and r->0->>'last'='two');
  perform save_my_info('阿二','9123 4567',''); log := log || ' info:' || (my_info()->>'phone'='9123 4567' and my_info()->>'area' is null);
  begin perform save_my_info('x','abc',''); log := log||' badphone:false'; exception when check_violation then log := log||' badphone:true'; end;
  begin perform chat_send(c,null,'   '); log := log||' empty:false'; exception when others then log := log||' empty:'||(sqlerrm='bad message'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u3)::text, true);
  begin perform chat_read(c); log := log||' spyread:false'; exception when others then log := log||' spyread:'||(sqlerrm='no chat'); end;
  begin perform chat_send(c,null,'x'); log := log||' spysend:false'; exception when others then log := log||' spysend:'||(sqlerrm='no chat'); end;
  begin perform chat_block(c,true); log := log||' spyblock:false'; exception when others then log := log||' spyblock:'||(sqlerrm='no chat'); end;
  log := log || ' spylist:' || (chat_list()='[]') || ' spyinfo:' || (my_info()-'no'='{}');
  perform set_config('request.jwt.claims', json_build_object('sub',u1)::text, true);
  r := chat_list(); log := log || ' unread:' || (r->0->>'n'='2' and r->0->>'name'='阿二');
  r := chat_read(c); log := log || ' read:' || (jsonb_array_length(r->'msgs')=2 and r->'msgs'->0->>'t'='hello' and (r->'msgs'->0->>'me')='false' and chat_list()->0->>'n'='0');
  begin perform chat_send(null,l1,'self'); log := log||' self:false'; exception when others then log := log||' self:'||(sqlerrm='own listing'); end;
  log := log || ' reply:' || (chat_send(c,null,'hi')=c);
  perform chat_block(c,true,true);
  begin perform chat_send(c,null,'x'); log := log||' blocker:false'; exception when others then log := log||' blocker:'||(sqlerrm='blocked'); end;
  perform set_config('request.jwt.claims', json_build_object('sub',u2)::text, true);
  begin perform chat_send(c,null,'x'); log := log||' blocked:false'; exception when others then log := log||' blocked:'||(sqlerrm='blocked'); end;
  log := log || ' hidden:' || (chat_list()->0->>'blocked'='false');
  update chats set b_block=false;
  begin for i in 1..25 loop perform chat_send(c,null,'n'||i); end loop; log := log||' rate:false'; exception when others then log := log||' rate:'||(sqlerrm='too many messages'); end;
  update listings set contact_type='dm', contact='dm' where id=l1;
  log := log || ' sellers:' || (select count(distinct seller) from public_listings where nickname like 'test_') || ' mine:' || (select count(*) from public_listings where mine);
  perform set_config('request.jwt.claims','{}',true);
  begin perform chat_list(); log := log||' anon:false'; exception when others then log := log||' anon:'||(sqlerrm='login required'); end;
  log := log || ' priv:' || (not has_function_privilege('anon','chat_list()','execute') and not has_function_privilege('authenticated','member_name(uuid)','execute') and not has_table_privilege('authenticated','chat_messages','select') and not has_table_privilege('authenticated','member_info','select') and has_function_privilege('authenticated','chat_send(uuid,uuid,text)','execute'));
  raise exception 'RESULT%', log;
end $$;
