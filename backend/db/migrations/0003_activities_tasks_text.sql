-- 0003: activities.tasks(自由記述)を一時的に残す。
-- 保存先の切替では API の形を変えない方針のため、フロントが使っている間は列を持つ。
-- tasks テーブルへの一本化(docs/db-redesign.md §4.4)と同時に、この列を削除する。
ALTER TABLE activities ADD COLUMN tasks text NOT NULL DEFAULT '';
