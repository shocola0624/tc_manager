# DB設計の見直し: データベースを正にし、スプレッドシートは読み取り用コピーにする(設計案)

作成: 2026-12-08 / 状態: **提案(方針の一部を回答済み・全体は未承認)。コードは変更していない。** 承認後に実装へ進む。
回答済み(2026-12-09 オーナー): ④`CIRCLE` は `users` に特別な行を置く(ユーザー一覧には出さない) ⑤`activities.tasks` は廃止して `tasks` に一本化 ⑥買い物と予算は別テーブル ①同期は最大1時間遅れ・シートは人間にとって読み取り専用でよい。シート→DB の反映は一切しない ②無料枠のアイドル停止は許容 ③予算の金額は部員に見せる
事実(コードで確認したもの)には `ファイル:行` の根拠を付ける。調べた外部の数値は「要再確認」と書く。見積もりは「見積もり」と書く。

## 0. 結論(先に)

目的は「保存の仕組み」と「非エンジニアが見る入口」を分けること。そのうえで、次の構成を推奨する。

1. **正(SSOT)は PostgreSQL(Neon の無料枠)。** アプリの読み書きはすべて DB に向ける。
2. **スプレッドシートは、1時間ごとに DB から全件を書き出す読み取り専用のコピー。** 書き出しは Cloudflare Workers の cron で動かし、アプリ(Vercel)とは独立させる。失敗してもアプリは止まらない。逆方向の同期はしない。
3. **Cloudflare D1 は採用しない。** Vercel の Python から使うには HTTP の REST しかなく、トランザクションが使いにくいため(§3)。
4. **障害時の手修正は別シート(`manual_edits`)に書く。** 同期されるシートは上書きされるので、人は触らない。
5. DB のバックアップはシート同期とは別に、毎日 `pg_dump` を取る(§5.6)。

## 1. 現状のデータ構造とデータフロー

### 1.1 構造

シート(タブ)は13枚。`SheetRepository` が列名でアクセスする(`backend/sheets/repository.py`)。

| 種類 | シート | 備考 |
|---|---|---|
| 人・物 | `users`, `items` | `items` は `is_active` による論理削除 |
| 活動 | `activities`, `attendance`, `budget_items` | `attendance` は (activity_id, discord_user_id) で一意(アプリが守る) |
| 割り当て | `assignments` | 追記専用ログ。`fold_assignment_log` で現在状態を導出(`backend/sheets/assignments_state.py:21`) |
| タスク | `tasks`, `task_assignees`, `task_presets`, `shopping_presets` | `task_assignees` だけ `replace_all`(全消し→書き直し、`routers/tasks.py:55`) |
| 派生 | `view_activities_current`, `view_attendance_current`, `view_assignments_current` | FILTER 数式。読み取りの軽量化用 |
| 運用 | `reminder_log` | Workers が書く |

### 1.2 データフロー

```mermaid
flowchart LR
  B[ブラウザ\nReact + TanStack Query] -->|/api| V[Vercel\nFastAPI]
  D[Discord\nボタン操作] -->|Interactions| V
  V -->|Sheets API v4\n全シートGET / 行更新| S[(Google Sheets\n= 正)]
  W[Cloudflare Workers\ncron] -->|batchGet / append| S
  W --> G[Google Calendar]
  W --> D2[Discord 通知]
  V -->|書き込みログ| D2
```

- 読み: 1リクエストごとに、対象シートの全行と見出し行を取得する(`repository.py` の `read_all`)。
- 更新: 全行を読んで行番号を探し、その行を書く read-modify-write(`update_by_key`)。
- 出欠: `attendance_service.set_attendance` が `upsert_by_keys` を呼び、成否を Discord に投稿する(`backend/attendance_service.py:35`)。
- Workers: リマインダーとカレンダー同期のために、`batchGet` で読み、`reminder_log` へ追記、`google_event_id` を書き戻す(`workers/src/sheets.ts`)。**Workers も Sheets に書く**ので、移行後は DB 側へ付け替えが要る。

## 2. 現状の問題

| # | 問題 | 根拠 |
|---|---|---|
| 1 | 行ロックと制約がない。同時更新は上書きされる。一意・外部キー・型はアプリの注意だけで守る | `repository.py` の `update_by_key` は読んでから書く |
| 2 | その回避策が複雑さを生んでいる: 追記専用ログ+畳み込み、`replace_all` の例外、FILTER ビュー+フォールバック | `assignments_state.py`, `ViewBackedRepository`, `CLAUDE.md §9` |
| 3 | 読む範囲が画面の必要量より広い。全行を毎回読む | `read_all`。差分取得の計画まで `sheets-scaling-prompt.md` にある |
| 4 | 閲覧権限を守れない。予算の金額を部員に隠せない | `CLAUDE.md §4` 未決定事項 |
| 5 | 構造化できない。`activities.tasks`・`target` は1セルの自由記述。`budget_items` に買い物と予算が同居する | `CLAUDE.md §4`, `schemas/budget_items.py` |
| 6 | 監査が弱い。Discord 投稿は1000字で切れ、変更前の値がなく、投稿失敗は握りつぶす | `discord_bot/write_log.py:14,58` |
| 7 | スキーマ変更が手作業。列追加は単発のスクリプトを人が実行する | `backend/scripts/add_*_column.py` |
| 8 | **`replace_all` は競合しうる**(同時に2人が担当者を直すと片方が消える) | `routers/tasks.py:55`。docs でも例外として認めている |

### 設計書(CLAUDE.md)と実装の相違

実際のコードを根拠とする。

- §4 のデータモデルに `tasks` / `task_assignees` / `task_presets` / `shopping_presets` / `reminder_log` がない。コードには `routers/tasks.py` 等があり、すでに使われている。
- §4 の `budget_items` は4列だが、実装は買い物用の項目(単価など)を持つ(`schemas/budget_items.py`、`routers/budget_items.py`)。
- §4 は `activities.tasks` を自由記述1セルとするが、実装では `tasks` シートへ移りつつある。**両方ある状態**で、どちらが正かが文書に書かれていない。
- §6 は「出欠回答は全 `is_active` ユーザー」。実際には `get_current_user` がサーバー在籍を別に確認する(`auth/dependencies.py`、PR #24)。文書が追いついていない。
- docs の「`replace_all` は低競合のみ」という注意は、コードのコメントにしかなく、§8 の「read-modify-write を書かない」と矛盾して読める。

## 3. DB の選定

### 3.1 前提(コードから)

- バックエンドは Vercel の Python 関数(`vercel.json`、`maxDuration: 30`)。接続は関数ごとに作り直されるので、**接続プールが持てない**。HTTP 経由か、プーラー付きのサービスが向く。
- Workers の cron も DB を読む(同期・リマインダー)。
- 無料中心、1人開発、引継ぎやすさが優先。

### 3.2 比較

| 観点 | Neon Postgres | Cloudflare D1 | Supabase Postgres | Turso(libSQL) |
|---|---|---|---|---|
| Vercel の Python から | 標準ドライバ(psycopg)。プーラー付き | **REST API のみ**(トークン+HTTP往復)。公式バインディングは Workers 専用 | 標準ドライバ | HTTP/WebSocket クライアント |
| トランザクション | フル(複数文) | REST では `batch` のみ。途中で読んで分岐する処理が書けない | フル | 対話型は限定的 |
| 制約(FK・UNIQUE・CHECK) | 全部 | FK・UNIQUE あり(SQLite) | 全部 | 同左 |
| 無料枠 | 約0.5〜1GB、一定時間アイドルで停止(要再確認) | 500MB/DB、読み取り 500万・書き込み10万/日(旧メモからの引用。要再確認) | 500MB、約1週間無操作で停止(要再確認) | 5GB 級(要再確認) |
| バックアップ | 履歴からの時点復元(無料枠は期間が短い。要再確認) | Time Travel 7日 | 無料枠は自動バックアップなし(要再確認) | あり |
| 引継ぎやすさ | 標準 SQL。担当者が一番多い | 独自の運用(wrangler)を覚える | 標準 SQL。管理画面が親切 | 利用者が少ない |
| Workers からの同期 | `@neondatabase/serverless`(HTTP)で読める | **バインディングで一番簡単** | HTTP は REST 経由 | 可 |

### 3.3 選定: Neon Postgres

- 理由: ① Vercel の Python から標準の方法で使える。② 同時書き込みを DB のトランザクションと制約で守れるのが、今回の目的の中心。③ 標準 SQL なので、引継ぎ・移行(別ホストへ `pg_dump`)が楽。④ 無料で足りる(§9)。
- D1 を採らない理由: 同期は Workers のほうが楽だが、**アプリの書き込み経路が Vercel の REST 呼び出しになる**。出欠登録の集中時に、HTTP往復のたびに遅くなり、複数文の判断つきトランザクションも書けない。同期の楽さのためにアプリ本体を不利にするのは本末転倒。
- Supabase を採らない理由: 無料枠が約1週間の無操作で止まる。活動が週1回のこのサークルでは、休止期間をまたぐと目覚めが遅い。バックアップも弱い(要再確認)。
- Turso を採らない理由: 担当者が見つけにくく、引継ぎの目的に反する。
- **リスク**: 無料枠のアイドル停止(コールドスタート数百ミリ秒〜数秒、要再確認)。1時間ごとの同期が事実上のウォームアップになる。長く伸びたら有料(月数ドル)に上げる判断を、§11 の確認事項に入れた。

## 4. 新しいテーブル設計

方針: シートの1:1転記はしない。主キーは文字列のアプリ採番(`item_id` など)を維持し、Sheets・Discord との突合せに使えるようにする。

### 4.1 ER 図

```mermaid
erDiagram
  users ||--o{ items : owns
  users ||--o{ activities : "responsible"
  activities ||--o{ rsvps : has
  users ||--o{ rsvps : answers
  activities ||--o{ attendance_checks : has
  users ||--o{ attendance_checks : "present"
  activities ||--o{ activity_items : needs
  items ||--o{ activity_items : "used in"
  users ||--o{ activity_items : "brings"
  activities ||--o{ budget_lines : budgets
  activities ||--o{ shopping_lines : buys
  activities ||--o{ tasks : "related"
  tasks ||--o{ task_assignees : has
  users ||--o{ task_assignees : "assigned"
  users ||--o{ audit_log : acts
  sync_runs
  task_presets
  shopping_presets
  reminder_log
```

### 4.2 テーブル

| テーブル | 主キー | 要点(NOT NULL・UNIQUE・FK など) |
|---|---|---|
| `users` | `discord_user_id` | `display_name` NOT NULL。`role`(Discord から導出した最終値の控え。アプリでは編集不可)。`is_active` NOT NULL DEFAULT true(幹部が切替)。`locale` |
| `items` | `item_id` | `owner_id` → users または固定値 `CIRCLE`(FKにするため `circle` 行を `users` ではなく別の扱いにするか確認事項)。`category` / `storage` は CHECK。`quantity` CHECK ≥ 1。`is_active`。**同一所有者・同一グループキー・同一保管場所の有効行は UNIQUE**(部分一意索引)にして、現状のアプリ側の加算を DB で保証する |
| `activities` | `activity_id` | `starts_at` timestamptz NOT NULL。`duration_min` CHECK > 0。`owner_id` → users。`target_participants` bool と `target_note` text(§4.4)。`announce_message_id`。`is_active` |
| `rsvps` | (`activity_id`, `discord_user_id`) | 出欠の自己申告(今の `attendance`)。`status` CHECK IN (attending, absent, undecided)。`updated_at`。複合主キーが一意制約を兼ねる。UPSERT は `ON CONFLICT DO UPDATE` |
| `attendance_checks` | (`activity_id`, `discord_user_id`) | **活動開始時の出欠確認(新機能)。** 実際に来た人。`checked_by` → users。`checked_at`。RSVP とは別の事実なので別テーブル |
| `activity_items` | `id`(serial) | 現在の割り当て(`assignments` の畳み込み結果を直接持つ)。`item_id` と `custom_name` は CHECK で排他。`assignee_id` NULL 可。`quantity` CHECK ≥ 1。UNIQUE(activity_id, item_id) と UNIQUE(activity_id, custom_name) をそれぞれ部分一意索引で |
| `budget_lines` | `budget_item_id` | `activity_id` FK。`label`, `amount_jpy` CHECK ≥ 0。`is_active` |
| `shopping_lines` | `budget_item_id` | **買い物は予算と分ける**(§4.4 の確認事項)。品名・数量・単価など現行の追加列を明示的な列にする |
| `tasks` | `task_id` | `status` CHECK。`visibility` CHECK。`related_activity_id` FK NULL 可。`reminder_offsets` は配列(`int[]`)にして、現状の文字列検証を不要にする。`google_event_id` |
| `task_assignees` | `id` | `task_id` FK ON DELETE CASCADE。`member_id` と `label` は CHECK でどちらか一方。(task_id, member_id) UNIQUE。担当者の入れ替えは1トランザクション(`replace_all` の競合をなくす) |
| `task_presets`, `shopping_presets` | `preset_id` | 現行の列を継承。`is_active` |
| `reminder_log` | (`task_id`, `offset_min`) | 二重通知防止の記録。UNIQUE で重複挿入を弾く。Workers が `ON CONFLICT DO NOTHING` で書く |
| `audit_log` | `id`(bigserial) | **履歴・監査として残す追記専用**。`at`, `actor_id`, `table_name`, `row_key`, `operation`, `before` jsonb, `after` jsonb。UPDATE/DELETE 権限を付与しない |
| `sync_runs` | `id` | 同期の実行記録(開始・終了・結果・件数・エラー)。排他制御にも使う(§5.4) |

索引: `activities(starts_at)`、`rsvps(discord_user_id)`、`activity_items(activity_id)`、`tasks(due_at)`、`items(owner_id)`。主キー・UNIQUE の索引で足りるものは追加しない。

### 4.3 追記ログの扱い

追記専用にしていた理由は2種類ある。分けて扱う。

| 現状のログ | 理由 | 新設計 |
|---|---|---|
| `assignments`(追記+畳み込み) | 同時更新の上書きを防ぐ | **不要になる。** `activity_items` を直接更新する(DB が行ロックと制約を担う)。畳み込み `fold_assignment_log` は廃止 |
| 同じ `assignments` の「誰がいつ変えたか」 | 履歴・監査 | **残す。** `audit_log` に変更前後を入れる |
| Discord の書き込みログ | 運用の可視化 | `audit_log` が正になる。**Discord への投稿は廃止**(2026-12-13 オーナー。ログチャンネルの環境変数も削除)。失敗はサーバーのログに残る |
| `reminder_log` | 二重通知防止 | 残す(`UNIQUE` 制約付きのテーブルへ) |

### 4.4 その他の設計判断

- **同時実行**: 出欠登録は `INSERT ... ON CONFLICT DO UPDATE` の1文で完結し、競合しない。担当者の入れ替えと、個数の更新は1トランザクション。予約枠の上限などの在庫的な制約は今のところない。
- **削除方針**: `users` / `items` / `activities` は、過去の出欠・割り当てが参照し続けるため**論理削除(`is_active`)を維持**。`budget_lines`・`shopping_lines`・`task_assignees` は、親の活動・タスクが残っていれば履歴価値が低いので、**物理削除+`audit_log` に前の値を残す**。
- **対象者**: 現状の1セル自由記述を、「イベント参加者を対象にするか(bool)」と「記述(text)」の2列にする(直近の UI 修正と一致)。
- **ロール**: Discord が正で、アプリは編集しない。`users.role` はログイン時に Discord から取り直して更新する控え。**控えを持たない選択肢もある**(確認事項)。
- **日時**: `timestamptz` に統一(現状は ISO 文字列)。
- **真偽値・コード値**: シートの `TRUE`/`FALSE` 文字列ではなく bool、コード値は CHECK(CLAUDE.md §7 の方針は維持)。

## 5. 同期設計(DB → Sheets、1時間ごと、全件)

### 5.1 どこで動かすか

**Cloudflare Workers の cron。** 理由: 既存の基盤(`workers/`)で、無料。Vercel の cron は無料プラン(Hobby)では1日1回までのため、1時間ごとにはできない(要再確認)。さらに、**Vercel のアプリと別の実行基盤**になるので、アプリが落ちていても同期は動く(逆も同じ)。幹部の手動同期は、管理画面のボタンが Worker の URL(認証つき)を呼ぶ。

### 5.2 手順

1. **ロックを取る**(§5.4)。
2. **一貫した読み取り**: 1つのトランザクション(`REPEATABLE READ`・読み取り専用)で、全表を読む。途中で出欠が更新されても、シート上の表同士が食い違わない。
3. **人が読める形へ変換**: ID を表示名・品名へ結合して列を並べる。突合せ用に ID 列は残す(右側)。**資格情報・トークン・Discord 以外の秘密は含めない**。`users` からは `discord_user_id`・表示名・ロール・is_active のみ。
4. **一括書き込み**: 1回の `spreadsheets.batchUpdate`(複数シート分のデータとすべての範囲のクリア)で書く。1リクエストなので、API 呼び出しは同期1回あたり1〜数回。
5. **消えた行の削除**: データ範囲の下の古い行を、同じリクエストでクリアする。全件上書き方式なので、DB から消えた行はシートからも消える。
6. **最終同期時刻の更新**: 1〜5 が全部成功したときだけ、`sync_status` シートに時刻を書く(各シートの先頭行にも `=sync_status!B1` で表示)。
7. **記録**: `sync_runs` に結果を書き、ロックを解放する。

### 5.3 失敗時

- **中途半端なデータを出さない**: 1リクエストなので、適用前に失敗すれば何も変わらない(Sheets の `batchUpdate` が原子的かは要再確認。保証されない場合は「各シートを一時範囲へ書いてから切り替える」方式へ替える)。
- **リトライ**: 5xx・429 は指数バックオフで3回まで。それでも失敗なら、その回は諦めて次の時刻に任せる。**最終同期時刻は更新しないので、シートを見た人に古さが分かる**。
- **通知**: 失敗が始まった回(1回目)に通知し、そのあと最初に成功したら復旧を1回だけ通知する。失敗が続いても再通知しない。1回目から通知するのは、1回の中で3回やり直したあとの失敗は設定のずれなど続く原因が多く、待つ意味が薄いため(2026-12-20 オーナー指示)。**通知先は、既存の幹部用 Discord チャンネル**(`DISCORD_TASK_CHANNEL_ADMIN_ID`。新しい環境変数を増やさないため。2026-12-18 実装時に仮決定)。通知は失敗の開始と復旧の1回ずつだけで、成功時は何も送らない。

### 5.4 二重実行の防止

`sync_runs` に「実行中」の行を `INSERT ... WHERE NOT EXISTS(実行中かつ開始から10分以内)` で入れる。取れなければ即終了。Worker が異常終了しても、10分で自動的に解ける。

### 5.5 Sheets API の制限

- 書き込み: 1分あたり300回(プロジェクト)。同期は1回あたり数回なので、余裕がある。
- 1リクエストの大きさ: 公式は約2MBを推奨(要再確認)。現状の規模(§9)は数百KB以下。**超えそうなら、シート単位に分けて複数リクエストにする**。
- セル数上限は1,000万セル。現状の0.1%未満。

### 5.6 DB バックアップは別

**シートのコピーは、バックアップの代わりにならない**。コピーは人が読む用で、外部キーも型も失われ、DB へ戻す手順が自明でないため。

- 毎日1回、GitHub Actions の cron で `pg_dump` を取り、暗号化して保存する(保存先は要確認。候補: 非公開リポジトリのリリース/Actions のアーティファクト(保持90日)/ Drive)。
- Neon の履歴からの時点復元も使う(無料枠の保持期間は要再確認)。
- **復元手順を `docs/` に書き、年1回、実際に復元して確かめる**(引継ぎの条件)。

### 5.7 障害時の運用

- 同期されるシートは**読み取り専用**として扱う(警告つき保護。サービスアカウントだけが編集できる)。
- アプリ・DB が止まったときの手修正は、別シート **`manual_edits`** に書く(日時・対象・内容・記入者)。このシートは同期の対象外なので、再同期で消えない。
- 復旧後、幹部が `manual_edits` を見て、DB へ**手で**反映する(シート→DB の自動反映は作らない。オーナー確認済み)。反映済みの行には印を付ける。
- 「止まっても運営が続く」目的はこれで残る。**ただし、止まっている間は最大1時間前の情報**になる。許容できるかを確認事項に入れた。

### 5.8 全件同期が問題になるときの代替

数千行・1MB 超になったら、①シート単位に分けて書く、②「過去の活動」を別タブへ分離して、現役分だけを毎時、過去分を毎日書く、の順で対応する。差分同期は、上書きを検知する複雑さが増えるので、**採らない**。

## 6. 既存機能への影響

| 機能 | 影響 |
|---|---|
| ログイン・権限 | `users` が DB になる。サーバー在籍確認は変更なし。ロールは Discord から導出 |
| 活動・予算・買い物・タスク | リポジトリ層を DB 版へ差し替え。ルータの入出力(Pydantic)は維持して、フロントの変更を最小にする |
| 出欠(RSVP) | `set_attendance` を `ON CONFLICT` の1文へ。Discord ボタンも同じ |
| 持ち物の割り当て | `activity_items` へ直接。候補判定(`assignment_candidates.py`)の業務ロジックは維持 |
| リマインダー・カレンダー(Workers) | **Sheets 読み書き → DB 読み書きへ付け替え**(`workers/src/sheets.ts` を置き換え) |
| Discord アナウンス | `announce_message_id` の保存先が DB に |
| 部員の「シートを直接見る」運用 | 読み取り専用のコピーになる(最大1時間遅れ)。**直接編集はできなくなる** |
| 新機能(出欠確認・ユーザー一覧) | 新テーブル `attendance_checks` と `users` の管理画面で、素直に載る |

## 7. 削除・簡素化できる仕組み

| 仕組み | 判断 | 理由 |
|---|---|---|
| 通常運用での Sheets API の読み書き(`SheetsClient` の呼び出し) | 同期の Worker だけに縮める | アプリは DB を読む |
| `SheetRepository` / `AppendOnlyRepository` / `ViewBackedRepository` | **削除** | 列名アクセス・全件走査・フォールバックが不要 |
| `assignments` の追記ログ+`fold_assignment_log` | **削除** | DB の行ロックで足りる。履歴は `audit_log` |
| `view_*_current` と `setup_read_views.py` | **削除** | インデックス付きの SQL で足りる |
| アーカイブ(§9 の計画) | **不要** | 容量・読み取りの制約が消える |
| Discord への書き込みログ(`log_write`) | **廃止** | `audit_log` が正。失敗はサーバーのログへ。同期障害の通知先は幹部用チャンネル(§5.3) |
| 全件取得+集計コード(`item_grouping` の一部、`parsing.py`) | **大半を削除** | SQL の集計に。文字列・日付のパースがなくなる |
| 「不正な行」の表示 | **削除** | CHECK・型で入らない |
| `backend/scripts/add_*_column.py` | **移行ツールに置換** | スキーマ変更をマイグレーションで管理 |
| ブラウザ側のキャッシュ(TanStack Query) | **維持** | 画面の体感速度のため。Sheets 向けの調整だけ見直す |
| 候補判定、`item_grouping` のグループキー | **維持** | 業務ロジックで、保存方式と無関係 |

## 8. 既存データの移行

**移行しない(2026-12-13 オーナー確認)。** 現在シートにあるデータはすべてテスト用で、本番の DB は**空から始める**。移行ツール(旧 PR #27)は作ったが、不要になったので採用せず閉じた。

1. **スキーマ作成**: `python -m db.migrate` で §4 のテーブルを作る。`CIRCLE`(サークル所有)の行はマイグレーションが作る。
2. **切替**: Vercel の環境変数 `DATABASE_URL` を入れて、アプリを DB 版へ。Workers も DB へ。
3. **登録し直し**: 部員は最初のログインで、通常の登録画面から登録し直す(ロールは Discord から決まる)。
4. **ロールバック**: 古い Sheets 版のデプロイへ Instant Rollback で戻せる(DB に入れたデータは Sheets へ戻らない)。元のシートは、しばらく消さずに残す。

## 9. 想定負荷とコスト

- 現状: 運営者20〜30人・活動週約1回。将来: 約100人・週約2回。**書き込みは出欠登録の前後に集中**(見積もり: 100人が10分以内に押して100件)。
- DB: 数千〜数万行。1行が小さく、数 MB で収まる(見積もり)。無料枠で足りる。
- 同期: 毎時1回。DB 側は数表の全件 SELECT を1トランザクションで。アプリへの負荷は無視できる(見積もり)。Sheets 側は1回数リクエスト。
- 費用: Neon 無料、Workers 無料(cron は無料プランの範囲)、Vercel 現状維持。**追加費用は0円**の見込み。有料に上げる条件は、無料枠のアイドル停止が運営に響くと分かったとき(月数ドル、要再確認)。

## 10. 実装手順とテスト方針

| 段階 | 内容 | テスト・確認 |
|---|---|---|
| 0 | 本設計の承認。確認事項(§11)の回答 | - |
| 1 | スキーマ+マイグレーション、リポジトリ層の差し替え口(インターフェースは維持) | 制約テスト(一意・CHECK・FK)、同時実行テスト(出欠100件の並行 UPSERT) |
| 2 | 保存先を DB 版へ(`DATABASE_URL` で切替。API の形は変えない) | 既存のテストは Sheets 版のまま通し、DB 版は実 Postgres でルータ越しに確認 |
| 3 | `audit_log` と Discord ログの置換 | 変更前後が残ること、失敗時の通知 |
| 4 | Workers の付け替え(リマインダー・カレンダー) | 既存の Workers テストを DB モックで |
| 5 | 同期 Worker | 擬似 Sheets で: 全件上書き、消えた行の削除、途中失敗時に最終同期時刻が進まないこと、二重実行のロック、リトライ |
| 6 | (不要) 既存データは移行しない(§8) | - |
| 7 | 新機能(出欠確認・ユーザー一覧) | 権限(出欠確認は活動中なら誰でも可・2026-12-24 オーナー、is_active の切替は幹部のみ) |
| 8 | 切替・観察 | 本番でログイン→出欠→同期を確認。バックアップの復元を1回実演 |

方針: 各段階を1つのPRにし、`main` へは1つずつマージ(積み重ねない)。Preview は本物のシートにつながる(CLAUDE.md §10)ため、**DB 化後は Preview 用の別 DB ブランチ(Neon のブランチ機能、要再確認)を使えば、Preview の限界(本番データを変える)が解消する可能性がある**。

## 11. 確認事項(決めずに残したもの)

1. ~~同期の遅れ・読み取り専用~~ **回答済み: よい。** 読み取り専用は人間に対して。シート→DB の自動反映は存在しない(障害時の `manual_edits` も、幹部が見て DB へ手で入れる)。
2. ~~予算の金額の可視性~~ **回答済み: 部員に見せる。** `amount_jpy` を隠す仕組み(権限分岐・列の除外)は作らない。CLAUDE.md §4 の未決定事項は、実装時に解消として書き換える。
3. ~~アイドル停止の許容~~ **回答済み: 許容する。** 無料枠のまま始める。
4. ~~`CIRCLE` の持ち方~~ **回答済み: `users` に特別な行を置く。** `is_system` 列(bool)で区別し、ユーザー一覧・出欠・担当者の候補からは除外する。
5. `users.role` の控えを持つか。持たない場合、ロールを使う画面は毎回 Discord へ問い合わせる(遅くなる)。
6. ~~`activities.tasks` の廃止~~ **回答済み: 廃止して `tasks` に一本化。** 移行時に自由記述の中身は `tasks` 行へ変換する(変換できないものはレポートに出す)。
7. ~~買い物と予算の分離~~ **回答済み: 別テーブル(`shopping_lines` / `budget_lines`)。**
8. 移行日の作業時間(アプリを読み取り専用にする時間帯)。
9. バックアップの保存先(非公開リポジトリ・Drive・他)。

## 付録: 参照したコード

`backend/repositories.py`, `backend/sheets/{repository,client,config,assignments_state}.py`, `backend/sheets/schemas/*`, `backend/attendance_service.py`, `backend/discord_bot/write_log.py`, `backend/routers/*`, `workers/src/sheets.ts`, `vercel.json`, `CLAUDE.md` §1・§4・§6・§8・§9・§10, `sheets-scaling-prompt.md`。

## 付記: 段階2の実装方針(2026-12-13)

保存先の切替と API の形の変更を同時にやると、フロントも書き換えになり壊れやすい。そのため段階2は**API の形を変えず、保存先だけを差し替えた**。`db/adapters.py` が表の形の違いを吸収する。

- `activities.tasks`(自由記述)は、`tasks` への一本化(§4.4)までは**一時的に列を残す**(`0003`)。一本化のときに、フロントと `confirm_announce`(Discord の確定投稿)と一緒に消す。
- `shopping_lines` に合計金額 `amount_jpy` を持たせ、単価を任意にした(`0004`)。予算の追加で「単価なし・買った・担当あり」が起こるため。
- 買い物の行 = 単価あり / 買った / 担当あり / 個数2以上。それ以外は予算の行。予算の行に「買った」などを付けると、買い物の行へ移る。
- `assignments` の追記ログは廃止し、現在の状態(`activity_items`)を直接更新する。履歴は `audit_log`。
- **Sheets へのフォールバックは持たない**(2026-12-13 オーナー指摘)。正は DB だけで、`DATABASE_URL` が無ければ起動時にエラー。戻したいときは、Vercel の Instant Rollback で前のデプロイへ戻す。
- 残る後片づけ(段階8の前後): `sheets/client.py`・`scripts/` の Sheets 用スクリプト・ルータのテスト(いまは Sheets の偽物で書かれている)を DB 版へ移して消す。`CLAUDE.md` §1・§4・§8・§9 の「シートが正」の記述を、「DB が正・シートは読み取り用コピー」に書き換える。
- 段階3(`audit_log` の全操作化。Discord への書き込みログは廃止)・段階4(Workers の DB 付け替え)は完了。段階5(同期 Worker)も実装済み(`workers/src/sheetSync.ts`)。残り: 新機能(段階7)。
