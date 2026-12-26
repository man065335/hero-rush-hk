-- collection.sql 嘅自動測試（測試場用，要有 test1、test2 帳戶）。最後一定 raise exception 還原，唔會留低資料。全部 true 先算過
do $$
declare u1 uuid; u2 uuid; r jsonb; log text := '';
begin
  select user_id into u1 from profiles where login_id='test1'; select user_id into u2 from profiles where login_id='test2';
  delete from collection_items where user_id in (u1, u2);
  perform set_config('request.jwt.claims', json_build_object('sub',u1)::text, true);
  r := collection_sync('[{"g":"one-piece","c":"OP01-001","l":"ja","q":2,"p":120.5},{"g":"pokemon","c":"sv1-001","l":"en","q":1,"p":null}]');
  log := log || ' add:' || (jsonb_array_length(r)=2 and exists (select 1 from jsonb_array_elements(r) e where e->>'c'='OP01-001' and e->>'q'='2' and (e->>'p')::numeric=120.5 and (e->>'t')::numeric > 1.7e12));
  r := collection_sync('[{"g":"one-piece","c":"OP01-001","l":"ja","q":5,"p":null}]');
  log := log || ' edit:' || exists (select 1 from jsonb_array_elements(r) e where e->>'c'='OP01-001' and e->>'q'='5' and e->>'p' is null);
  r := collection_sync('[{"g":"one-piece","c":"OP01-001","l":"ja","q":3,"p":99}]', '[]', true);
  log := log || ' merge:' || exists (select 1 from jsonb_array_elements(r) e where e->>'c'='OP01-001' and e->>'q'='5' and (e->>'p')::numeric=99);
  r := collection_sync('[{"g":"one-piece","c":"OP01-001","l":"ja","q":5000,"p":-5},{"g":"BAD GAME","c":"OP01-001","l":"ja","q":1},{"g":"gundam","c":"GD01-001","l":"japan","q":1}]');
  log := log || ' clean:' || (jsonb_array_length(r)=2 and exists (select 1 from jsonb_array_elements(r) e where e->>'c'='OP01-001' and e->>'q'='999' and e->>'p' is null));
  perform set_config('request.jwt.claims', json_build_object('sub',u2)::text, true);
  log := log || ' private:' || (collection_sync()='[]');
  perform collection_sync('[]', '[{"g":"one-piece","c":"OP01-001","l":"ja"}]');
  perform set_config('request.jwt.claims', json_build_object('sub',u1)::text, true);
  log := log || ' otherdel:' || (jsonb_array_length(collection_sync())=2);
  log := log || ' del:' || (jsonb_array_length(collection_sync('[]', '[{"g":"one-piece","c":"OP01-001","l":"ja"}]'))=1);
  begin perform collection_sync((select jsonb_agg(jsonb_build_object('g','one-piece','c','X'||lpad(i::text,5,'0'),'l','ja','q',1)) from generate_series(1,2000) i)); log := log||' full:false'; exception when others then log := log||' full:'||(sqlerrm='collection full'); end;
  begin perform collection_sync('{}'); log := log||' bad:false'; exception when others then log := log||' bad:'||(sqlerrm='bad collection'); end;
  perform set_config('request.jwt.claims','{}',true);
  begin perform collection_sync(); log := log||' anon:false'; exception when others then log := log||' anon:'||(sqlerrm='login required'); end;
  log := log || ' priv:' || (not has_function_privilege('anon','collection_sync(jsonb,jsonb,boolean)','execute') and has_function_privilege('authenticated','collection_sync(jsonb,jsonb,boolean)','execute') and not has_table_privilege('authenticated','collection_items','select') and not has_table_privilege('anon','collection_items','select'));
  raise exception 'RESULT%', log;
end $$;
