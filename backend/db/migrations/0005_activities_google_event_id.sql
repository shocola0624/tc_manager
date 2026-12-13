-- 0005: Googleカレンダー同期(workers/)が、活動ごとに作ったイベントの id を覚えておく列。
-- 同期は決まった id で動くため、この列は「書き戻した記録」で、無くても重複は起きない。
ALTER TABLE activities ADD COLUMN google_event_id text;
