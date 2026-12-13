#!/usr/bin/env bash
# DB のバックアップを作り、復元できることを確かめる。
#
#   DATABASE_URL  バックアップ元(必須)
#   VERIFY_URL    復元の確認に使う「空の」DB の URL(必須)。本番とは別の場所にすること
#   OUT_DIR       出力先(既定: ./backup-out)
#
# 手順: pg_dump → 空の DB へ復元 → 表の一覧と適用済みマイグレーションが元と一致するか確認。
# 確認に失敗したら終了コード 1(ダンプは残るが、アップロードしない)。
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL が未設定です}"
: "${VERIFY_URL:?VERIFY_URL が未設定です}"
OUT_DIR="${OUT_DIR:-./backup-out}"
mkdir -p "$OUT_DIR"
DUMP="$OUT_DIR/tc_manager-$(date -u +%Y%m%dT%H%M%SZ).dump"

echo "1/3 ダンプを作る"
pg_dump --format=custom --no-owner --no-privileges --file "$DUMP" "$DATABASE_URL"
test -s "$DUMP"

echo "2/3 空の DB へ復元する"
pg_restore --no-owner --no-privileges --exit-on-error --dbname "$VERIFY_URL" "$DUMP"

echo "3/3 元と一致するか確かめる"
TABLES_SQL="SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1"
MIGRATIONS_SQL="SELECT version FROM schema_migrations ORDER BY 1"
src_tables="$(psql "$DATABASE_URL" -Atc "$TABLES_SQL")"
dst_tables="$(psql "$VERIFY_URL" -Atc "$TABLES_SQL")"
if [ "$src_tables" != "$dst_tables" ]; then
  echo "表の一覧が一致しません" >&2
  diff <(echo "$src_tables") <(echo "$dst_tables") >&2 || true
  exit 1
fi
src_mig="$(psql "$DATABASE_URL" -Atc "$MIGRATIONS_SQL")"
dst_mig="$(psql "$VERIFY_URL" -Atc "$MIGRATIONS_SQL")"
if [ "$src_mig" != "$dst_mig" ]; then
  echo "適用済みマイグレーションが一致しません" >&2
  exit 1
fi

# 件数は参考表示(確認の最中にも書き込みがあり得るため、一致は求めない)
echo "表ごとの件数(元 / 復元後):"
for t in $src_tables; do
  a="$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM \"$t\"")"
  b="$(psql "$VERIFY_URL" -Atc "SELECT count(*) FROM \"$t\"")"
  echo "  $t: $a / $b"
done

echo "OK: $DUMP ($(du -h "$DUMP" | cut -f1))"
echo "$DUMP" > "$OUT_DIR/latest-path.txt"
