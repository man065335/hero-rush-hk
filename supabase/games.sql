-- 交易區可以放帖嘅遊戲：加 gundam（高達卡牌遊戲），同埋預留 pokemon
-- 喺 Supabase SQL Editor 執行（測試場同正式場都要）
alter table listings drop constraint if exists listings_game_check;
alter table listings add constraint listings_game_check check (game in ('hero-rush', 'one-piece', 'gundam', 'pokemon'));
