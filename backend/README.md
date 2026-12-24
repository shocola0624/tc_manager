# サークルマネジメントアプリ — バックエンド

FastAPI で書いた API。画面(`frontend/`)と Discord からのボタン操作を受けて、データ(Postgres)を読み書きする。全体の構成は、リポジトリルートの [README.md](../README.md) を参照。

担当するのは次の3つ。

- Discord OAuth2 によるログインと、初回登録
- 権限の確認と、入力の検証つきの読み書き(活動日・出欠・持ち物・器具の割り当て・タスク・買い物と予算)
- Discord Interactions(出欠ボタン)の受け口

データの正は Postgres(Neon)。`DATABASE_URL` が無いと、起動時にエラーを返す。スプレッドシートはこのバックエンドから使っていない。

## セットアップ

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env
```

`.env` に次の値を入れる。名前だけを下の表にまとめ、取得方法は各節に書く。値は秘密なので、コミットしない(`.env` は `.gitignore` 済み)。本番の値は Vercel の環境変数に置く。

| 変数 | 必須 | 内容 |
|---|---|---|
| `DATABASE_URL` | ○ | Postgres の接続文字列(下の「データベース」) |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` / `DISCORD_REDIRECT_URI` | ○ | Discord OAuth2(ログイン) |
| `DISCORD_BOT_TOKEN` / `DISCORD_GUILD_ID` | ○ | Bot とサークルのサーバー |
| `DISCORD_PUBLIC_KEY` | ○ | Interactions の署名検証 |
| `DISCORD_ANNOUNCE_CHANNEL_ID` / `DISCORD_CONFIRM_ANNOUNCE_CHANNEL_ID` | ○ | 告知と、確定情報の投稿先チャンネル |
| `DISCORD_ADMIN_ROLE_ID` / `DISCORD_OFFICER_ROLE_ID` | | 幹部(admin)・運営チーム(officer)に対応する Discord のロール |
| `SESSION_SECRET_KEY` / `FRONTEND_BASE_URL` / `COOKIE_SECURE` | ○ | ログイン状態と画面との連携(下の「セッション」) |
| `TEST_DATABASE_URL` | | DB を使うテスト用(未設定ならそのテストは飛ばす) |

必須の変数が足りないときは、アプリは落ちずに、足りない変数の名前を全リクエストへのエラーとして返す。

### データベース(Postgres)

- 接続先は `DATABASE_URL`。Neon なら、プーラー経由の URL を使う。
- 表の定義は `db/migrations/NNNN_*.sql`。スキーマを変えるときは、番号付きの SQL を足す(既存のファイルは書き換えない)。
- 適用は次のコマンド。本番へは、GitHub の Actions 画面から **DB migrate** を手動で実行する。

```bash
cd backend && DATABASE_URL=... python -m db.migrate
```

- 形の違う表(活動日の対象者、器具の割り当て、予算、サークル所有の持ち物)は、`db/adapters.py` が、ルータの期待する形に見せる。
- 書き込みの履歴(誰が・いつ・何を、変更前後の値つき)は、`audit_log` 表に自動で残る(`db/audit.py`)。
- Workers(`workers/`)も同じ DB を使う。表の設計は [docs/db-redesign.md](../docs/db-redesign.md)。
- スプレッドシートを、DB から書き出す読み取り用のコピーにする機能は、まだない。

### Discord OAuth2 / Bot

1. [Discord Developer Portal](https://discord.com/developers/applications) で新規アプリケーションを作成する
2. **OAuth2** タブ
   - `Client ID` / `Client Secret` を控えて `.env` の `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` に設定する
   - **Redirects** にローカル開発用のリダイレクト URI を追加する:
     ```
     http://localhost:8000/auth/discord/callback
     ```
     (ポートを変える場合は `.env` の `DISCORD_REDIRECT_URI` もあわせて変更すること。本番用の URI を追加する場合もここに追記する)
   - このアプリはログインに `identify` スコープのみを要求する。他のスコープを追加する必要はない
3. **Bot** タブ
   - Bot を作成し、トークンを発行して `.env` の `DISCORD_BOT_TOKEN` に設定する
   - **特権 Gateway Intent(Server Members Intent 等)を有効にする必要はない。** このアプリは Gateway (WebSocket) 接続を使わず、ロール取得は REST API (`GET /guilds/{guild_id}/members/{user_id}`) をサーバー側から都度呼ぶだけのため(CLAUDE.md §3)
4. **OAuth2 → URL Generator** タブ
   - `SCOPES` で `bot` のみを選択(`bot` に対する追加権限は不要。メンバー情報の取得に特別な権限ビットは要らない)
   - 生成された URL を開き、Bot をサークルの Discord サーバーへ招待する
5. サークルの Discord サーバーの ID を調べて `.env` の `DISCORD_GUILD_ID` に設定する(ユーザー設定 → 詳細設定 → 開発者モードを ON にすると、サーバーアイコンを右クリックして「サーバーIDをコピー」できる)
6. `admin` / `officer` に自動割り当てたい Discord ロールをそれぞれ右クリック→「ロールIDをコピー」し、`.env` の `DISCORD_ADMIN_ROLE_ID` / `DISCORD_OFFICER_ROLE_ID` に設定する(どちらも省略可。省略した場合、そのロールへの自動昇格は行われず既定の `member` のままになる)
7. **General Information** タブの `Public Key` を控えて `.env` の `DISCORD_PUBLIC_KEY` に設定する(Interactions の Ed25519 署名検証に使う。CLAUDE.md §3)
8. アナウンス(出欠ボタン付きRSVP告知)を投稿したいテキストチャンネルの ID を調べて `.env` の `DISCORD_ANNOUNCE_CHANNEL_ID` に設定する(チャンネルを右クリック→「チャンネルIDをコピー」)。Bot をそのチャンネルに投稿できる権限(閲覧・メッセージ送信)で招待しておくこと
9. 「活動を確定する」ボタンで投稿する確定情報(器具・予算・タスク等をまとめた長文)は上記とは別のチャンネルに投稿する想定。投稿先チャンネルの ID を `.env` の `DISCORD_CONFIRM_ANNOUNCE_CHANNEL_ID` に設定する(同じチャンネルにしたい場合は `DISCORD_ANNOUNCE_CHANNEL_ID` と同じ値でよい)
10. 変更の履歴(誰が・いつ・何を、変更前後の値つき)は DB の `audit_log` に自動で残る。Discord には何も投稿しない。書き込みの失敗は、実行者と内容つきでサーバーのログ(Vercel の Logs)に残る

ロールの自動割り当ては **ログインのたびに** Discord 側のロールと再同期される。DB の `users` 表の `role` を手で書き換えても、次回ログイン時に Discord 側の状態で上書きされる点に注意(CLAUDE.md §6)。

### Interactions エンドポイント(出欠ボタン)

Discord は Gateway (WebSocket) ではなく HTTP で Interaction を送ってくる(CLAUDE.md §3)。**General Information** タブの `Interactions Endpoint URL` に、このアプリの公開 URL + `/discord/interactions` を設定する必要がある(例: `https://xxxx.example.com/discord/interactions`)。

- 保存時に Discord から `PING` が送られてくるので、サーバーが実際に起動していて `DISCORD_PUBLIC_KEY` が正しくないと保存できない
- ローカル開発では下記の「ローカルでの動作確認」を参照してトンネリングすること
- 本番相当の URL が決まるまでは Interactions Endpoint URL を未設定のままにしておいてよい(出欠ボタン以外の機能には影響しない)

### 常駐しない構成についての既知の制約

出欠ボタンの応答は、「deferred response を即返す → バックグラウンドで DB を更新 → follow-up を送る」という非同期の流れで実装している(CLAUDE.md §3)。後段の処理は FastAPI の `BackgroundTasks`(1リクエストの中で完結し、常駐ワーカーは作らない)で動かしている。

これは、レスポンスを返したあとも処理が続く実行環境を前提にした仕組みで、レスポンス送信後に処理が打ち切られる環境(Vercel Functions など)では、後段が最後まで走らない可能性がある。本番の Vercel での実際の挙動は、この README の時点では確認していない。ボタンを押しても follow-up の返信が届かないときは、まずこの点を疑う。

### セッション / フロントエンド連携

| 変数 | 内容 |
|---|---|
| `SESSION_SECRET_KEY` | セッション Cookie の署名鍵。以下で生成できる:<br>`python -c "import secrets; print(secrets.token_urlsafe(32))"` |
| `FRONTEND_BASE_URL` | フロントエンドのオリジン。ログイン完了後のリダイレクト先、および CORS の許可オリジンとして使う(例: `http://localhost:5173`) |
| `COOKIE_SECURE` | セッション Cookie の `Secure` 属性。ローカル開発(http)では `false`、本番(https)では `true` にする |

## 起動

```bash
uvicorn main:app --reload --port 8000
```

## テスト

```bash
python -m pytest
```

Discord API はテスト内でモックしており、実際の外部サービスへは接続しない。ルータなどのテストは偽のリポジトリを使うので、DB が無くても動く。

DB を使うテスト(`tests/dbtests`)は、`TEST_DATABASE_URL` を設定したときだけ動く。テストごとに専用のスキーマを作って消すので、空でない DB でも使える。

```bash
TEST_DATABASE_URL=postgresql://user@localhost/dbname python -m pytest tests/dbtests
```

## ローカルでの動作確認(Interactions エンドポイント)

Discord は Interactions Endpoint URL に対して実際に HTTP POST できる必要があるため、`localhost` のままでは検証できない。トンネリングツールで一時的に公開する。

```bash
# 例1: cloudflared(アカウント登録不要ですぐ使える)
cloudflared tunnel --url http://localhost:8000

# 例2: ngrok
ngrok http 8000
```

いずれかを実行すると `https://xxxx.trycloudflare.com` のような URL が発行される。

1. `uvicorn main:app --reload --port 8000` でバックエンドを起動しておく
2. 上記のトンネリングコマンドを別ターミナルで実行し、発行された URL を控える
3. [Discord Developer Portal](https://discord.com/developers/applications) の対象アプリ → **General Information** → `Interactions Endpoint URL` に `https://xxxx.trycloudflare.com/discord/interactions` を設定して保存する
4. 保存時に Discord からその場で `PING` が送られ、`{"type": 1}` が返れば検証成功として保存される(失敗する場合はサーバーが起動しているか、`DISCORD_PUBLIC_KEY` が正しいかを確認する)
5. `POST /api/activities/{activity_id}/announce` でアナウンスを投稿し、Discord 上でボタンを押して follow-up メッセージ(自分にしか見えない)が届くことを確認する

トンネリングの URL は再起動のたびに変わる(ngrok 無料プラン・cloudflared のクイックトンネルいずれも)。検証のたびに Interactions Endpoint URL を更新すること。

## エンドポイント一覧

起動中のアプリの `/docs`(Swagger UI)で、全エンドポイントの入出力を確認できる。ここでは、誰が呼べるかを中心にまとめる。「要ログイン」は、ログイン済みで、サーバーに在籍する有効なユーザーのこと。

### 認証(`/auth`)

| メソッド/パス | 認可 | 概要 |
|---|---|---|
| `GET /auth/discord/login` | 不要 | Discord の認可 URL(scope=`identify`)へリダイレクト |
| `GET /auth/discord/callback` | 不要 | OAuth のコールバック。サーバー在籍を確認し、登録状況に応じて画面の `/register` か `/` へリダイレクト |
| `POST /auth/register` | 登録待ちの cookie | 初回登録(本名 `name` と、ふりがな `name_kana`)。役割は自動で決まり、本人は選べない |
| `POST /auth/logout` | 要ログイン | セッションを破棄 |
| `GET /auth/me` | 要ログイン | 現在のユーザー情報 |
| `PATCH /auth/me` | 要ログイン | 自分の名前・ふりがな・学年を更新 |

### 活動日・出欠(`/api/activities`、`/api/attendance`)

| メソッド/パス | 認可 | 概要 |
|---|---|---|
| `GET /api/activities` | 要ログイン | 活動日の一覧(過去分を含む) |
| `GET /api/activities/current-window` | 要ログイン | ホーム画面向け。スプレッドシート時代は直近の分だけを返す軽量版だったが、DB では絞り込まず、`GET /api/activities` と同じ内容を返す |
| `POST /api/activities` | 幹部・運営チーム | 活動日の作成 |
| `PATCH /api/activities/{activity_id}` | 幹部・運営チーム | 活動日の編集 |
| `DELETE /api/activities/{activity_id}` | 幹部・運営チーム | 活動日の削除 |
| `POST /api/activities/{activity_id}/announce` | 幹部・運営チーム | Discord へ告知を投稿し、出欠ボタンを付ける(何度でも再投稿できる) |
| `POST /api/activities/{activity_id}/confirm` | 幹部・運営チーム | 確定情報(器具・予算・タスクなど)を Discord へ投稿 |
| `GET /api/attendance` | 要ログイン | 出欠の一覧 |
| `GET /api/attendance/current-window` | 要ログイン | ホーム画面向け。上と同じ理由で、`GET /api/attendance` と同じ内容を返す |
| `PUT /api/attendance/{activity_id}` | 要ログイン(本人の分だけ) | 自分の出欠を登録・更新 |

### 持ち物・器具の割り当て(`/api/items`、`/api/assignments`)

| メソッド/パス | 認可 | 概要 |
|---|---|---|
| `GET /api/items` | 要ログイン | 持ち物の一覧 |
| `POST /api/items`、`POST /api/items/bulk` | 要ログイン(本人の分。サークル所有は幹部・運営チーム) | 持ち物の登録(まとめて登録も可) |
| `PATCH /api/items/{item_id}`、`DELETE /api/items/{item_id}` | 持ち主本人(サークル所有は幹部・運営チーム、他人の分は幹部) | 持ち物の編集・削除 |
| `GET /api/assignments/candidates` | 要ログイン | 活動日に持参できる器具の候補 |
| `GET /api/assignments`、`GET /api/assignments/current` | 要ログイン | 割り当ての履歴と、現在の状態 |
| `POST /api/assignments`、`POST /api/assignments/remove` | 要ログイン(他人を持参担当に指名できるのは幹部・運営チーム) | 器具の割り当てと解除 |

### タスク・買い物・予算

| メソッド/パス | 認可 | 概要 |
|---|---|---|
| `GET /api/tasks`、`POST /api/tasks` | 要ログイン(公開範囲が自分の役割以下のもの) | タスクの一覧・作成 |
| `PATCH /api/tasks/{task_id}`、`DELETE /api/tasks/{task_id}` | 同上 | タスクの編集・削除 |
| `GET /api/task-presets`、`GET /api/shopping-presets` | 要ログイン | 定番のタスク・買い物の一覧 |
| `POST`、`PUT /{preset_id}`、`DELETE /{preset_id}`(上の2つのパス) | 幹部・運営チーム | 定番の追加・編集・削除 |
| `GET /api/budget-items` | 要ログイン | 買い物・予算の項目の一覧 |
| `POST /api/budget-items`、`DELETE /api/budget-items/{budget_item_id}` | 幹部・運営チーム | 項目の追加・削除 |
| `PATCH /api/budget-items/{budget_item_id}` | 要ログイン | 購入済みにする・担当する・個数を変える |

### ユーザー・Discord

| メソッド/パス | 認可 | 概要 |
|---|---|---|
| `GET /api/users` | 要ログイン | ユーザーの一覧(担当者の選択などに使う) |
| `PATCH /api/users/{discord_user_id}/active` | 幹部(admin)のみ | 退会(`is_active=false`)と復帰。自分自身は退会できない |
| `GET /api/attendance-checks/{activity_id}`、`PUT /api/attendance-checks/{activity_id}` | 要ログイン(出欠係は決めない) | 活動中に実際に来た人の記録。保存は全員分の入れ替えで、同時なら後から保存した方が残る。時間の制限はない。変更前後は `audit_log` に残る |
| `POST /discord/interactions` | Discord の署名(Ed25519) | Interactions の受け口。PING への応答と、出欠ボタンの押下(deferred ack + follow-up) |

## `scripts/` について

`scripts/` のファイルは、スプレッドシートを正としていた時期の、列やシートを足すための一回限りの手動スクリプト。DB に移したあとは使わない(表の変更は `db/migrations/`)。後片づけの予定は [docs/db-redesign.md](../docs/db-redesign.md) の付記にある。
