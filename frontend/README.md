# サークルマネジメントアプリ — フロントエンド

React + TypeScript(Vite)で作った画面。全体の構成は、リポジトリルートの [README.md](../README.md) を参照。設計方針は `CLAUDE.md`。

## セットアップ

```bash
cd frontend
npm install
cp .env.example .env   # 必要なら VITE_API_BASE_URL をバックエンドの URL に合わせて変更
npm run dev
```

バックエンド(`../backend`)を先に起動しておくこと。

## テスト・型チェック・Lint

```bash
npm test       # Vitest(i18n・API クライアントなど純粋ロジックの単体テスト)
npx tsc -b     # 型チェック
npm run lint   # ESLint
```

## ディレクトリ

```
src/
  api/          API クライアント・型定義・TanStack Query のフック(endpoints.ts がバックエンドの入口の一覧)
  auth/         認証状態(AuthProvider)
  i18n/         t() / ロケール解決 / 日付整形(locales/ja.json が表示文字列)
  components/   画面をまたいで使う共通部品(メニュー、ボタン、モーダル、フォームの行など)
  styles/       デザインの変数(tokens.css)
  pages/        ログイン・登録・無効ユーザー・エラー・ホーム・プロフィール
  home/         ホームの部品(今月のカレンダー、活動の一覧、自分のタスク)
  activities/   活動日(一覧・詳細・作成/編集・器具の選択・予算の追加)
  items/        持ち物(一覧・追加・編集)
  tasks/        タスク(一覧・作成/編集・担当者の選択・リマインドの設定)
  shopping/     買い物の追加と、定番(買い物・タスク)の管理
  calendar/     カレンダー画面
  users/        ユーザー一覧の参照(担当者の表示など)
  router.tsx    認証状態に応じたルーティング
```

機能ごとにフォルダを分け、その機能の画面・部品・ロジック・テストを同じフォルダに置く。

## デプロイ(Vercel)

画面(`frontend/`)とバックエンド(`backend/`)は、**同じ Vercel プロジェクト `tc-manager` の中で動く**。`main` への push で自動デプロイされる。設定はすべてリポジトリのルートのファイルに置く(Vercel の管理画面の上書きは使わない)。

- `vercel.json`: ビルド手順(`frontend/` をビルドして `frontend/dist` を公開)と、転送設定。`/api/*` `/auth/*` `/discord/*` はバックエンド、それ以外は画面(`index.html`)へ送る
- `api/index.py`: バックエンド(`backend/main.py` の FastAPI)を Vercel の Python 関数として公開する入口
- `requirements.txt`: 関数が使う Python の依存。`backend/uv.lock` から自動生成する(`cd backend && uv export --no-dev --no-hashes --no-emit-project --format requirements-txt > ../requirements.txt`)。依存を変えたら必ず作り直す
- `.vercelignore`: アップロードしないもの(鍵・`.env`・テスト・`workers/` など)
- 画面とバックエンドは**同じドメイン**で配信する。ログインの Cookie が `SameSite=Lax` のため。画面のビルドでは `VITE_API_BASE_URL` を空にする(`vercel.json` の `buildCommand`)
- Vercel の Settings → General の **Root Directory は空**(リポジトリのルート)にする。`frontend` にすると `cd frontend` が失敗し、`vercel.json` も読まれない
- 秘密の値(Discord の鍵、DB の接続文字列、セッション鍵など)は、Vercel の Settings → Environment Variables に置く。リポジトリには入れない
- 反映されない・壊れたときは、Vercel の Deployments タブで該当コミットのデプロイを見る。直前の正常なデプロイへは Instant Rollback で戻せる
- Cloudflare Workers(`workers/`)は別の仕組みで、Vercel では動かない(`workers/README.md`)

注意: 2026-12-06 までは、`vercel.json` `api/` `requirements.txt` `.vercelignore` が git に入っておらず、手元から Vercel へ直接アップロードされていた。そのため、git の `main` だけをデプロイするとバックエンドが消えて、画面が「予期しないエラー」になった。デプロイに要るファイルは、必ず git に入れること。

## 規約

- **表示文字列は必ず `useI18n().t()` を経由する。** 日本語のハードコードは書かない(`src/i18n/locales/ja.json` に追記する)
- **日時の表示整形は `useI18n().formatDateTime()` を使う。** ISO 8601(保存形式)をそのまま画面に出さない
- **ブラウザキャッシュは TanStack Query(`src/api/queryClient.ts`)に一本化する。** 自動再取得は既定で無効化しているため、書き込み成功時は該当する `queryKey` を `invalidateQueries`、明示的な再読み込み操作では `refreshAll()` を呼ぶ
- **一覧系のレスポンスは `ListResponse<T>` 形式。** `invalid_rows` が含まれる場合は `components/InvalidRowsWarning` で表示する
