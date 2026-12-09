-- 0001: 初期スキーマ(docs/db-redesign.md §4)。
-- 方針: 型・NOT NULL・CHECK・FK・UNIQUE を DB に持たせ、アプリ側の防御コードを減らす。
-- 履歴が必要な表は論理削除(is_active)、それ以外は物理削除+audit_log。

CREATE TABLE users (
    discord_user_id text PRIMARY KEY,
    name            text NOT NULL CHECK (name <> ''),
    role            text NOT NULL CHECK (role IN ('admin', 'officer', 'member')),
    is_active       boolean NOT NULL DEFAULT true,
    locale          text NOT NULL DEFAULT 'ja',
    registered_at   timestamptz,
    grade           text NOT NULL DEFAULT '',
    -- サークル所有(CIRCLE)など、人ではない行。一覧・出欠・担当者の候補に出さない
    is_system       boolean NOT NULL DEFAULT false
);
INSERT INTO users (discord_user_id, name, role, is_system)
VALUES ('CIRCLE', 'サークル', 'member', true);

CREATE TABLE items (
    item_id   text PRIMARY KEY,
    owner_id  text NOT NULL REFERENCES users (discord_user_id),
    name      text NOT NULL CHECK (name <> ''),
    maker     text NOT NULL DEFAULT '',
    category  text NOT NULL CHECK (category IN
              ('dripper', 'grinder', 'scale', 'kettle', 'pot', 'scoop', 'thermometer', 'server', 'other')),
    storage   text NOT NULL CHECK (storage IN ('clubroom', 'owner', 'other')),
    note      text NOT NULL DEFAULT '',
    quantity  integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    is_active boolean NOT NULL DEFAULT true
);
CREATE INDEX items_owner_id_idx ON items (owner_id);

CREATE TABLE activities (
    activity_id         text PRIMARY KEY,
    starts_at           timestamptz NOT NULL,
    duration_min        integer NOT NULL CHECK (duration_min > 0),
    location            text NOT NULL DEFAULT '',
    title               text NOT NULL CHECK (title <> ''),
    description         text NOT NULL DEFAULT '',
    target_participants boolean NOT NULL DEFAULT false,
    target_note         text NOT NULL DEFAULT '',
    owner_id            text NOT NULL REFERENCES users (discord_user_id),
    note                text NOT NULL DEFAULT '',
    announce_message_id text,
    is_active           boolean NOT NULL DEFAULT true
);
CREATE INDEX activities_starts_at_idx ON activities (starts_at);

-- 出欠の自己申告(旧 attendance シート)
CREATE TABLE rsvps (
    activity_id     text NOT NULL REFERENCES activities (activity_id),
    discord_user_id text NOT NULL REFERENCES users (discord_user_id),
    status          text NOT NULL CHECK (status IN ('attending', 'absent', 'undecided')),
    updated_at      timestamptz NOT NULL,
    PRIMARY KEY (activity_id, discord_user_id)
);
CREATE INDEX rsvps_user_idx ON rsvps (discord_user_id);

-- 活動開始時に、実際に来た人を責任者・役員が確認する記録(RSVP とは別の事実)
CREATE TABLE attendance_checks (
    activity_id     text NOT NULL REFERENCES activities (activity_id),
    discord_user_id text NOT NULL REFERENCES users (discord_user_id),
    present         boolean NOT NULL,
    checked_by      text NOT NULL REFERENCES users (discord_user_id),
    checked_at      timestamptz NOT NULL,
    PRIMARY KEY (activity_id, discord_user_id)
);

-- 活動ごとの持ち物の割り当て(旧 assignments の畳み込み結果を直接持つ)
CREATE TABLE activity_items (
    id          bigserial PRIMARY KEY,
    activity_id text NOT NULL REFERENCES activities (activity_id),
    item_id     text REFERENCES items (item_id),
    custom_name text,
    assignee_id text REFERENCES users (discord_user_id),
    quantity    integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    updated_by  text REFERENCES users (discord_user_id),
    -- 登録済みの器具か手入力かのどちらか一方
    CONSTRAINT activity_items_item_xor_name CHECK ((item_id IS NULL) <> (custom_name IS NULL))
);
CREATE UNIQUE INDEX activity_items_item_uq ON activity_items (activity_id, item_id) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX activity_items_name_uq ON activity_items (activity_id, custom_name) WHERE custom_name IS NOT NULL;

CREATE TABLE budget_lines (
    budget_item_id text PRIMARY KEY,
    activity_id    text NOT NULL REFERENCES activities (activity_id),
    label          text NOT NULL CHECK (label <> ''),
    amount_jpy     integer NOT NULL CHECK (amount_jpy >= 0),
    is_active      boolean NOT NULL DEFAULT true
);
CREATE INDEX budget_lines_activity_idx ON budget_lines (activity_id);

CREATE TABLE shopping_lines (
    budget_item_id text PRIMARY KEY,
    activity_id    text NOT NULL REFERENCES activities (activity_id),
    label          text NOT NULL CHECK (label <> ''),
    quantity       integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    unit_price_jpy integer NOT NULL CHECK (unit_price_jpy >= 0),
    purchased      boolean NOT NULL DEFAULT false,
    assignee_id    text REFERENCES users (discord_user_id),
    is_active      boolean NOT NULL DEFAULT true
);
CREATE INDEX shopping_lines_activity_idx ON shopping_lines (activity_id);

CREATE TABLE tasks (
    task_id             text PRIMARY KEY,
    title               text NOT NULL CHECK (title <> ''),
    description         text NOT NULL DEFAULT '',
    due_at              timestamptz,
    status              text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
    visibility          text NOT NULL CHECK (visibility IN ('admin', 'officer', 'member')),
    related_activity_id text REFERENCES activities (activity_id),
    reminder_offsets    text NOT NULL DEFAULT '',
    google_event_id     text,
    is_active           boolean NOT NULL DEFAULT true,
    created_by          text NOT NULL REFERENCES users (discord_user_id),
    created_at          timestamptz NOT NULL,
    updated_at          timestamptz NOT NULL
);
CREATE INDEX tasks_due_at_idx ON tasks (due_at);

CREATE TABLE task_assignees (
    id        bigserial PRIMARY KEY,
    task_id   text NOT NULL REFERENCES tasks (task_id) ON DELETE CASCADE,
    member_id text REFERENCES users (discord_user_id),
    label     text,
    CONSTRAINT task_assignees_member_xor_label CHECK ((member_id IS NULL) <> (label IS NULL))
);
CREATE UNIQUE INDEX task_assignees_member_uq ON task_assignees (task_id, member_id) WHERE member_id IS NOT NULL;
CREATE UNIQUE INDEX task_assignees_label_uq ON task_assignees (task_id, label) WHERE label IS NOT NULL;

CREATE TABLE task_presets (
    preset_id       text PRIMARY KEY,
    title           text NOT NULL CHECK (title <> ''),
    due_offset_days integer,
    due_time        text NOT NULL DEFAULT '',
    assignee_id     text NOT NULL DEFAULT '',
    is_active       boolean NOT NULL DEFAULT true
);

CREATE TABLE shopping_presets (
    preset_id        text PRIMARY KEY,
    label            text NOT NULL CHECK (label <> ''),
    unit_price_jpy   integer NOT NULL CHECK (unit_price_jpy >= 0),
    default_quantity integer NOT NULL DEFAULT 1 CHECK (default_quantity >= 1),
    is_active        boolean NOT NULL DEFAULT true
);

-- Workers が送ったリマインドの記録。UNIQUE で二重送信を DB が弾く
CREATE TABLE reminder_log (
    task_id    text NOT NULL REFERENCES tasks (task_id) ON DELETE CASCADE,
    offset_key text NOT NULL,
    channel    text NOT NULL,
    member_id  text NOT NULL,
    sent_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (task_id, offset_key, channel, member_id)
);

-- 履歴・監査として残す追記専用ログ(アプリの接続ユーザーには UPDATE/DELETE を与えない運用)
CREATE TABLE audit_log (
    id         bigserial PRIMARY KEY,
    at         timestamptz NOT NULL DEFAULT now(),
    actor_id   text NOT NULL,
    table_name text NOT NULL,
    row_key    text NOT NULL,
    operation  text NOT NULL CHECK (operation IN ('insert', 'update', 'delete', 'legacy_import')),
    before     jsonb,
    after      jsonb
);
CREATE INDEX audit_log_table_row_idx ON audit_log (table_name, row_key, at);

-- シート同期の実行記録。排他制御(同時に1つだけ)にも使う
CREATE TABLE sync_runs (
    id          bigserial PRIMARY KEY,
    started_at  timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    status      text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'failed')),
    row_counts  jsonb,
    error       text
);
