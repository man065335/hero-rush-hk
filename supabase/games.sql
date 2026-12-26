-- 交易區可以放帖嘅遊戲（同 js/games.js 一致）。加新遊戲就喺呢度加個名再執行
-- 喺 Supabase SQL Editor 執行（測試場同正式場都要）
alter table listings drop constraint if exists listings_game_check;
alter table listings add constraint listings_game_check check (game in (
  'hero-rush', 'one-piece', 'gundam', 'pokemon', 'riftbound', 'digimon', 'union-arena', 'weiss-schwarz',
  'yugioh', 'lorcana', 'ultraman', 'nikke', 'fusion-world', 'godzilla'));
