# DB のバックアップと復元

本番 DB(Neon の Postgres)は、サービス内の履歴機能だけに頼らず、自分たちでも毎日バックアップを取る。
壊れたとき・誤って消したとき・Neon を使えなくなったときに、ここから戻す。

## 仕組み

- 毎日 03:00(JST)に GitHub Actions(`.github/workflows/db-backup.yml`)が動く
- `pg_dump` でダンプを作り、**空の別の DB へ実際に復元して**、表の一覧と適用済みマイグレーションが元と一致するか確かめる(`scripts/db-backup.sh`)。確認に失敗したら保存しない
- 確認できたダンプだけを Cloudflare R2(非公開のバケット)の `db/` に保存する。30日より古いものは消す(最新7件は常に残す)
- 失敗すると、GitHub からメールが届く(Actions の通知設定が既定のままなら)

ダンプの中身は、氏名・ふりがな・Discord の ID・活動の記録。ダンプを置くバケットは**公開しない**。リポジトリ自体は公開でも、Actions の成果物(artifact)には保存しない。

## 用意するもの(最初の1回)

Cloudflare R2:
1. Cloudflare ダッシュボードの R2 で、バケットを作る(例: `tc-manager-backup`)。公開設定は**オフ**のまま
2. R2 の「API トークンを管理」から、そのバケットだけに「オブジェクトの読み取りと書き込み」を許すトークンを作る。**Access Key ID** と **Secret Access Key** が出る(Secret は1回しか表示されない)

GitHub のリポジトリ設定(Settings → Secrets and variables → Actions)に、次の5つを登録する(マイグレーション用の `DATABASE_URL` とは別):

| 名前 | 値 |
| --- | --- |
| `BACKUP_DATABASE_URL` | 本番 DB の接続文字列のうち、**プーラー経由でない直接の URL**(ホスト名に `-pooler` が入らないもの。Neon の Connect 画面で Connection pooling をオフにして取れる)。`pg_dump` はプーラー経由だと失敗することがある。マイグレーション用の `DATABASE_URL` とは別の値 |
| `R2_ACCOUNT_ID` | Cloudflare のアカウント ID |
| `R2_ACCESS_KEY_ID` | 上で作ったトークンの Access Key ID |
| `R2_SECRET_ACCESS_KEY` | 同じく Secret Access Key |
| `R2_BUCKET` | バケット名 |

登録したら、Actions の「DB backup」で **Run workflow** を押して、1回動かす。緑になり、R2 に `db/tc_manager-….dump` ができていれば完了。

## 復元の手順

**壊れた DB を直すときは、いきなり本番を上書きしない。** まず別の場所へ復元して、中身を確かめる。

1. R2 の `db/` から、戻したい日のダンプをダウンロードする(日付はファイル名)
2. 復元先の DB を用意する。Neon で新しいブランチ、または新しいプロジェクトを作り、**空の DB** にする
3. 復元する(`pg_restore` は、DB のバージョンと同じかそれ以上のものを使う):

   ```bash
   pg_restore --no-owner --no-privileges --exit-on-error \
     --dbname 'postgresql://…復元先の接続文字列…' tc_manager-YYYYMMDDTHHMMSSZ.dump
   ```

4. 確かめる: `schema_migrations` に 0001〜の行があること、`users` の人数が想定どおりであること
5. 本番に切り替えるときは、Vercel と Workers の `DATABASE_URL` を、復元先の接続文字列に変えて再デプロイする(Workers は `cd workers && npm run push-secrets`)
6. 古い DB は、原因が分かるまで消さずに残す

ダンプには、変更の履歴(`audit_log`)も含まれる。戻したい時点より後の変更は失われるため、失われた分は履歴と Vercel の Logs から手作業で補う。

## 復元の訓練(年1回)

バックアップは、**戻せて初めて意味がある**。毎日の自動確認は「ダンプが空の DB に復元できる」ことまでを見ている。年に1回は、上の手順を、人の手で最後までやってみる。

- [ ] 直近のダンプをダウンロードできた
- [ ] 新しい Neon ブランチに復元できた
- [ ] 人数・活動数が、本番とおおむね一致した
- [ ] 復元先に向けて、アプリを起動できた(ログインまで)
- [ ] かかった時間を記録した(目標: 1時間以内)
- [ ] 訓練用のブランチを消した

訓練をしたら、日付と気づいた点を、この文書の末尾に1行追記する。

### 訓練の記録

(まだありません)

## 補足

- Neon 自体にも、一定期間さかのぼれる復元機能(Backup & Restore)がある。期間は契約のプランで変わる。**これは補助であり、この文書の仕組みとは別に、自前のバックアップを持つ**
- ダンプを暗号化していない。R2 のバケットを非公開にし、トークンを必要最小限の権限にすることで守る。暗号化が必要になったら、保存前に `age` で暗号化する(復元時は、秘密鍵を持つ人が復号する)
