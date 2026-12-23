-- 卡況改做三款：美品（mint）、有大細邊（offcenter）、入簿品（binder）。
-- 出售帖一定要揀卡況；美品同有大細邊一定要有相。舊帖嘅卡況（new／near／played）照留。
-- 喺 games.sql 之後行一次；重複行都冇問題。
alter table listings drop constraint if exists listings_condition_check;
alter table listings add constraint listings_condition_check
  check (condition in ('mint', 'offcenter', 'binder', 'new', 'near', 'played'));

create or replace function check_condition() returns trigger language plpgsql set search_path = public as $$
begin
  if new.condition is null or new.condition not in ('mint', 'offcenter', 'binder') then
    raise exception '卡況選項改咗，請重新整理網頁或者更新 App，再揀一次卡況';
  end if;
  if new.condition <> 'binder' and coalesce(cardinality(new.photos), 0) = 0 then
    raise exception '美品同有大細邊嘅卡一定要放相，請加最少一張卡牌相片';
  end if;
  return new;
end $$;
revoke execute on function check_condition() from public, anon, authenticated;

drop trigger if exists listings_condition on listings;
create trigger listings_condition before insert on listings
  for each row when (new.type = 'sell') execute function check_condition();
