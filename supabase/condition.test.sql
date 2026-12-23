-- condition.sql 嘅自動測試（測試場用，要有 test1 帳戶）。最後一定 raise exception 還原，唔會留低帖。全部 true 先算過
do $$
declare u1 uuid; t text[]; ok boolean; msg text; log text := '';
begin
  select user_id into u1 from profiles where login_id='test1';
  -- 類型, 卡況, 相片數, 應唔應該放得到
  foreach t slice 1 in array array[
    ['sell','mint','0','n'], ['sell','mint','1','y'], ['sell','offcenter','0','n'], ['sell','offcenter','1','y'],
    ['sell','binder','0','y'], ['sell','binder','1','y'], ['sell','','0','n'], ['sell','new','1','n'], ['sell','bad','1','n'], ['want','','0','y']] loop
    begin
      insert into listings (type, card_id, lang, price, contact_type, contact, key_hash, user_id, game, condition, photos)
      values (t[1],'TST-001','ja',1,'dm','dm','x',u1,'one-piece', nullif(t[2],''), case when t[3] = '1' then array[repeat('a', 32) || '/0.jpg'] end);
      ok := true;
    exception when others then ok := false; msg := sqlerrm; end;
    log := log || format(' %s/%s/%s:%s', t[1], t[2], t[3], ok = (t[4] = 'y') and (ok or msg ~ '^(卡況選項改咗|美品同有大細邊)'));
  end loop;
  raise exception 'RESULT%', log;
end $$;
