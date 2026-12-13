# Techspresso for Students(tc_manager)

コーヒーサークル TECHSPRESSO FOR STUDENTS の運営を支える Web アプリ。部員、持ち物、活動日、出欠、器具の割り当て、タスク、買い物・予算を管理する。

## 何ができるか

- Discord アカウントでログインし、部員・幹事・管理者の権限に応じた画面を見る
- 活動日を作り、Discord へ告知して、ボタンで出欠を集める
- 出席者の持ち物から、その日に使う器具を割り当てる
- タスクと買い物・予算を管理する。期限が近いタスクは Discord にリマインドされ、活動日とタスクは Google カレンダーにも反映される

## 全体像

アプリは3つの部品と、それらが頼る外部サービスからなる。

```
ブラウザ ── 画面(React) ─┐
                         ├─ Vercel ── API(FastAPI) ──┐
Discord のボタン ────────┘                            ├── Postgres(Neon)= データの正
                                                      │
Cloudflare Workers(毎時0分) ─────────────────────────┘
   ├─ タスクの期限リマインドを Discord へ投稿
   └─ 活動・タスクを Google カレンダーへ一方向に同期
```

| 部品 | 場所 | 役割 | 詳細 |
|---|---|---|---|
| フロントエンド | `frontend/` | React + TypeScript(Vite)の画面 | [frontend/README.md](./frontend/README.md) |
| バックエンド | `backend/` | FastAPI の API。ログイン、権限、書き込み、Discord Interactions の受け口 | [backend/README.md](./backend/README.md) |
| Workers | `workers/` | 毎時0分に動く定期処理(リマインド、カレンダー同期)。常駐しない | [workers/README.md](./workers/README.md) |
| 設計・調査メモ | `docs/` | DB の設計(`db-redesign.md`)、監査ログの設計案(`audit-log-design.md`) | |

画面とバックエンドは同じ Vercel プロジェクトで、同じドメインから配信する。Workers は Vercel とは別に Cloudflare で動く。データは Postgres に置き、バックエンドと Workers が同じ DB を読み書きする。

### 現在の状態(2026-12-13 時点)

データの正は、スプレッドシートから **Postgres(Neon)へ移した**。コードでは `DATABASE_URL` が無いと起動時にエラーになり、スプレッドシートへ黙って戻ることはない。

- スプレッドシートを人間向けの読み取り用コピーとして書き出す機能は、まだない(設計は `docs/db-redesign.md`)
- [`CLAUDE.md`](./CLAUDE.md) と `backend/README.md` の一部に「スプレッドシートが正」という旧方針の記述が残っている。DB を正とする方針が今の実装なので、食い違うときは `docs/db-redesign.md` と実際のコードを優先する(書き換えは `docs/db-redesign.md` の後片づけ項目に入っている)

## 手元で動かす

バックエンドを先に起動し、別のターミナルでフロントエンドを起動する。必要なもの: Python 3.11 以上、Node.js、Postgres(Neon の無料枠でよい)。

```bash
# ターミナル1: バックエンド
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env   # DATABASE_URL と Discord の各値を埋める(backend/README.md 参照)
DATABASE_URL=postgresql://... python -m db.migrate   # 表を作る(初回と、migrations を足したとき)
uvicorn main:app --reload --port 8000
```

```bash
# ターミナル2: フロントエンド
cd frontend
npm install
cp .env.example .env
npm run dev
```

`http://localhost:5173` で開く。Discord の出欠ボタンをローカルで試すには、外部から届くトンネルが要る([backend/README.md の「ローカルでの動作確認」](./backend/README.md#ローカルでの動作確認interactions-エンドポイント))。Workers を試す手順は [workers/README.md](./workers/README.md) にある。

## テスト

```bash
# バックエンド(DB を使うテストは TEST_DATABASE_URL を設定したときだけ動く)
cd backend && python -m pytest

# フロントエンド
cd frontend && npm test && npx tsc -b && npm run lint && npm run build

# Workers
cd workers && npm test
```

## 開発とデプロイ

`main` は本番に直結している。`main` へ入ると Vercel が自動で本番を入れ替えるため、直接 push せず、作業ブランチから Pull Request を出す。PR には Vercel の Preview URL が付く。流れの全文と Preview の限界は [`CLAUDE.md` §10](./CLAUDE.md) にある。

- 本番の設定は git に入れる(`vercel.json`、`api/index.py`、`requirements.txt`、`.vercelignore`)。Python の依存を変えたら `requirements.txt` を `backend/uv.lock` から作り直す
- スキーマの変更は `backend/db/migrations/` に番号付きの SQL を足す。既存のファイルは書き換えない。本番への適用は、GitHub の Actions 画面から **DB migrate** を手動で実行する
- Workers は `workers/` で `npm run deploy`(手順は [workers/README.md](./workers/README.md))

秘密の値(トークン、鍵、DB の接続文字列、セッション鍵)はリポジトリに入れない。Vercel の環境変数、Workers の secret、GitHub の Secrets に置く。公開リポジトリなので、履歴は外から読まれる前提で書く。

## 止まったとき

1. 画面が開かない・エラーになる: Vercel の Deployments で直前の正常なデプロイへ **Instant Rollback** する。原因の調査はその後に、Vercel の Logs で行う
2. Discord にリマインドが届かない: Cloudflare ダッシュボードで Worker `tc-manager-reminders` の Logs を見る(毎時0分に動く)
3. データがおかしい: Neon のコンソールで DB を確認する。書き込みの記録は Discord のログチャンネルにも投稿される

各サービス(Vercel、Neon、Cloudflare、Discord、Google Cloud)のアカウントの持ち主と引継ぎ手順は、まだ文書になっていない。
