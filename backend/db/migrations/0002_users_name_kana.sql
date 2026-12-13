-- 0002: ユーザーのふりがな(ひらがな)。既存ユーザーは空のまま、本人が後から登録する
ALTER TABLE users ADD COLUMN name_kana text NOT NULL DEFAULT '';
