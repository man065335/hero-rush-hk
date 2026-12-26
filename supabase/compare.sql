-- 列出資料庫結構（表、欄、限制、函數、權限…），用嚟比較測試場同正式場係咪一樣。淨係讀，唔會改嘢，亦唔會顯示任何會員資料。
-- 上正式網站：依次序行 schema、turnstile、photos、auth、login-id、cart、messages、deals、collection、privacy、members、games、condition、settings、me、usage，再用呢個比對。
select json_build_object(
  'fn', (select json_object_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', md5(replace(pg_get_functiondef(p.oid), E'\r', '')) || ' ' || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a), '')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'),
  'col', (select json_object_agg(c.relname || '.' || a.attname, format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') || ' ' || a.attidentity::text) from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
  'con', (select json_object_agg(conrelid::regclass || '.' || conname, pg_get_constraintdef(oid)) from pg_constraint where connamespace = 'public'::regnamespace),
  'idx', (select json_object_agg(indexname, indexdef) from pg_indexes where schemaname = 'public'),
  'trg', (select json_object_agg(tgrelid::regclass || '.' || tgname, pg_get_triggerdef(oid)) from pg_trigger where not tgisinternal and tgfoid in (select oid from pg_proc where pronamespace = 'public'::regnamespace)),
  'pol', (select json_object_agg(tablename || '.' || policyname, cmd || ' ' || roles::text || ' ' || coalesce(qual, '') || ' / ' || coalesce(with_check, '')) from pg_policies where schemaname in ('public', 'storage')),
  'view', (select json_object_agg(n.nspname || '.' || c.relname, md5(pg_get_viewdef(c.oid)) || ' ' || coalesce(c.reloptions::text, '') || ' ' || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(c.relacl) a), '')) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'v' and n.nspname in ('public', 'admin')),
  'tab', (select json_object_agg(c.relname, c.relrowsecurity::text || ' ' || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(c.relacl) a), '')) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
  'sch', (select json_object_agg(nspname, coalesce((select string_agg(a::text, ',' order by a::text) from unnest(nspacl) a), '')) from pg_namespace where nspname in ('public', 'admin')),
  'buc', (select json_object_agg(id, public::text || ' ' || file_size_limit::text || ' ' || allowed_mime_types::text) from storage.buckets)
)::text
