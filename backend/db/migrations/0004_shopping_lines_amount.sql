-- 0004: 買い物の行に合計金額(amount_jpy)を持たせ、単価は任意にする。
-- 予算の追加では「単価なしで金額だけ・すでに買った・担当あり」が起こりうるため
-- (routers/budget_items.py)。単価があれば amount_jpy = 単価 × 個数 をアプリが書く。
ALTER TABLE shopping_lines ALTER COLUMN unit_price_jpy DROP NOT NULL;
ALTER TABLE shopping_lines ADD COLUMN amount_jpy integer NOT NULL DEFAULT 0 CHECK (amount_jpy >= 0);
