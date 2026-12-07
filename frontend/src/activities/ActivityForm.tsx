import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  useCreateActivity,
  useCreateBudgetItem,
  useCreateTask,
  useUpdateActivity,
} from "../api/hooks";
import type { Activity } from "../api/types";
import { Button } from "../components/Button";
import { useI18n } from "../i18n/useI18n";
import type { User } from "../api/types";
import { combineDateAndTimeToJstIso, shiftDate, splitJstIso } from "./dateTime";
import { FormRow } from "../components/FormRow";
import formStyles from "../components/FormFields.module.css";
import {
  CalendarGridIcon,
  ClockIcon,
  ItemsIcon,
  PersonIcon,
  PinIcon,
  TasksIcon,
} from "../components/icons";
import detail from "./ActivityDetailPage.module.css";
import {
  NEW_ACTIVITY,
  activityDraftKey,
  clearStaged,
  loadStaged,
  saveStaged,
  type Staged,
} from "./stagedDraft";
import styles from "./ActivityForm.module.css";

/** 新しい活動日の初期値(いつもの活動に合わせている) */
const DEFAULT_START_TIME = "13:30";
const DEFAULT_DURATION_MIN = 150;
const DEFAULT_LOCATION = "滝プラザキッチン";

const DURATION_STEPS = [30, 60, 90, 120, 150, 180, 240, 300, 360];

interface ActivityFormProps {
  mode: "create" | "edit";
  activity?: Activity;
  currentUserId: string;
  activeUsers: User[];
  onDone: () => void;
}

interface ActivityDraft {
  title: string;
  date: string;
  time: string;
  durationMin: number;
  location: string;
  ownerId: string;
  description: string;
  target: string;
  tasks: string;
  note: string;
}

/** 新規作成中の下書きをブラウザに保存し、モーダルを誤って閉じても再度開けば続きから
 * 書けるようにする(CLAUDE.md §3: キャッシュはブラウザ側)。編集フォームは対象にしない。 */
function draftStorageKey(currentUserId: string): string {
  return activityDraftKey(currentUserId);
}

const PARTICIPANTS = "イベント参加者";
const TARGET_SEPARATOR = "・";

/** 対象者の文字列を、「イベント参加者」のチェックと「記述」に分ける。 */
function parseTarget(target: string): { participants: boolean; text: string } {
  if (target === PARTICIPANTS) return { participants: true, text: "" };
  if (target.startsWith(PARTICIPANTS + TARGET_SEPARATOR)) {
    return {
      participants: true,
      text: target.slice(PARTICIPANTS.length + TARGET_SEPARATOR.length),
    };
  }
  return { participants: false, text: target };
}

function composeTarget(
  participants: boolean,
  textOn: boolean,
  text: string,
): string {
  const parts: string[] = [];
  if (participants) parts.push(PARTICIPANTS);
  if (textOn && text.trim() !== "") parts.push(text.trim());
  return parts.join(TARGET_SEPARATOR);
}

function loadDraft(currentUserId: string): ActivityDraft | null {
  try {
    const raw = window.localStorage.getItem(draftStorageKey(currentUserId));
    return raw ? (JSON.parse(raw) as ActivityDraft) : null;
  } catch {
    return null;
  }
}

function saveDraft(currentUserId: string, draft: ActivityDraft): void {
  try {
    window.localStorage.setItem(
      draftStorageKey(currentUserId),
      JSON.stringify(draft),
    );
  } catch {
    // プライベートブラウジング等で使えない場合、下書き保存はあきらめる(補助機能のため)。
  }
}

function clearDraft(currentUserId: string): void {
  try {
    window.localStorage.removeItem(draftStorageKey(currentUserId));
  } catch {
    // 上記と同様
  }
}

/**
 * 作成・編集共通のフォーム。activity_id・announce_message_id は入力項目に含めない
 * (前者はアプリ採番、後者はフェーズ6のDiscord連携でのみ設定される)。
 */
export function ActivityForm({
  mode,
  activity,
  currentUserId,
  activeUsers,
  onDone,
}: ActivityFormProps) {
  const { t } = useI18n();
  const createActivity = useCreateActivity();
  const updateActivity = useUpdateActivity();
  const createTask = useCreateTask();
  const createBudgetItem = useCreateBudgetItem();
  const navigate = useNavigate();
  // 新規のときだけ、保存前に足したタスク・買い物・予算を下書きとして持つ(保存と同時に作る)
  const [staged, setStaged] = useState<Staged>(() =>
    mode === "create" ? loadStaged(currentUserId) : loadStaged(""),
  );
  function updateStaged(next: Staged) {
    setStaged(next);
    saveStaged(currentUserId, next);
  }

  const initialSplit = activity
    ? splitJstIso(activity.starts_at)
    : { date: "", time: "" };
  const [draft] = useState<ActivityDraft | null>(() =>
    mode === "create" ? loadDraft(currentUserId) : null,
  );

  const [title, setTitle] = useState(activity?.title ?? draft?.title ?? "");
  const [date, setDate] = useState(draft?.date ?? initialSplit.date);
  const [time, setTime] = useState(
    draft?.time ||
      initialSplit.time ||
      (mode === "create" ? DEFAULT_START_TIME : ""),
  );
  const [durationMin, setDurationMin] = useState(
    activity?.duration_min ?? draft?.durationMin ?? DEFAULT_DURATION_MIN,
  );
  const [location, setLocation] = useState(
    activity?.location ??
      (draft?.location || (mode === "create" ? DEFAULT_LOCATION : "")),
  );
  const [ownerId, setOwnerId] = useState(
    activity?.owner_id ?? draft?.ownerId ?? currentUserId,
  );
  const [description, setDescription] = useState(
    activity?.description ?? draft?.description ?? "",
  );
  const initialTarget = parseTarget(activity?.target ?? draft?.target ?? "");
  const [participants, setParticipants] = useState(initialTarget.participants);
  const [targetTextOn, setTargetTextOn] = useState(initialTarget.text !== "");
  const [targetText, setTargetText] = useState(initialTarget.text);
  const target = composeTarget(participants, targetTextOn, targetText);
  // 自由記述の「タスク」欄は画面から外した。既存の文章は消さずにそのまま保存し直す。
  const tasks = activity?.tasks ?? draft?.tasks ?? "";
  const [note, setNote] = useState(activity?.note ?? draft?.note ?? "");

  useEffect(() => {
    if (mode !== "create") return;
    saveDraft(currentUserId, {
      title,
      date,
      time,
      durationMin,
      location,
      ownerId,
      description,
      target,
      tasks,
      note,
    });
  }, [
    mode,
    currentUserId,
    title,
    date,
    time,
    durationMin,
    location,
    ownerId,
    description,
    target,
    tasks,
    note,
  ]);

  const shoppingTotal = staged.shopping.reduce(
    (sum, x) => sum + x.unitPrice * x.quantity,
    0,
  );
  const budgetTotal =
    shoppingTotal + staged.budget.reduce((sum, x) => sum + x.amount, 0);

  // 長さは30分刻みから選ぶ。既存の活動が刻み外の長さでも、その値を選択肢に残す。
  const durationOptions = Array.from(
    new Set([...DURATION_STEPS, durationMin]),
  ).sort((a, b) => a - b);
  function formatDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return t("activities.durationMinutes", { count: rest });
    return rest === 0
      ? t("activities.durationHours", { count: hours })
      : t("activities.durationHoursMinutes", { hours, minutes: rest });
  }

  const pending = createActivity.isPending || updateActivity.isPending;
  const error = mode === "create" ? createActivity.error : updateActivity.error;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const startsAt = combineDateAndTimeToJstIso(date, time);
    const payload = {
      starts_at: startsAt,
      duration_min: durationMin,
      location,
      title,
      description,
      target,
      owner_id: ownerId,
      tasks,
      note,
    };

    if (mode === "create") {
      createActivity.mutate(payload, {
        onSuccess: async (created) => {
          // 保存前に足していたタスク・買い物・予算を、この活動日に紐づけて作る。1件の失敗で残りを止めない。
          await Promise.allSettled([
            ...staged.tasks.map((task) =>
              createTask.mutateAsync({
                title: task.title,
                description: "",
                due_at: task.dueDate
                  ? combineDateAndTimeToJstIso(task.dueDate, task.time)
                  : task.offsetDays === null
                    ? null
                    : combineDateAndTimeToJstIso(
                        shiftDate(date, task.offsetDays),
                        task.time,
                      ),
                visibility: "member",
                related_activity_id: created.activity_id,
                reminder_offsets: "",
                assignees: task.assigneeId
                  ? [{ member_id: task.assigneeId, label: null }]
                  : [],
              }),
            ),
            ...staged.shopping.map((item) =>
              createBudgetItem.mutateAsync({
                activity_id: created.activity_id,
                label: item.label,
                unit_price_jpy: item.unitPrice,
                quantity: item.quantity,
                assignee_id: item.assigneeId,
                purchased: item.purchased,
              }),
            ),
            ...staged.budget.map((line) =>
              createBudgetItem.mutateAsync({
                activity_id: created.activity_id,
                label: line.label,
                amount_jpy: line.amount,
              }),
            ),
          ]);
          clearStaged(currentUserId);
          clearDraft(currentUserId);
          onDone();
        },
      });
    } else if (activity) {
      updateActivity.mutate(
        { activityId: activity.activity_id, payload },
        { onSuccess: onDone },
      );
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <input
        className={formStyles.title}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={t("activities.formTitlePlaceholder")}
        aria-label={t("activities.formTitle")}
        required
        minLength={1}
      />
      <textarea
        className={styles.description}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={t("activities.formDescription")}
        aria-label={t("activities.formDescription")}
      />
      <div className={formStyles.rows}>
        <FormRow icon={<CalendarGridIcon />} label={t("activities.formDate")}>
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </FormRow>
        <FormRow icon={<ClockIcon />} label={t("activities.formStartTime")}>
          <input
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            required
          />
        </FormRow>
        <FormRow icon={<ClockIcon />} label={t("activities.formDuration")}>
          <select
            value={durationMin}
            onChange={(event) => setDurationMin(Number(event.target.value))}
          >
            {durationOptions.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatDuration(minutes)}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow icon={<PinIcon />} label={t("activities.formLocation")}>
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder={t("common.none")}
          />
        </FormRow>
        <FormRow icon={<PersonIcon />} label={t("activities.formOwner")}>
          <select
            value={ownerId}
            onChange={(event) => setOwnerId(event.target.value)}
          >
            {activeUsers.map((activeUser) => (
              <option
                key={activeUser.discord_user_id}
                value={activeUser.discord_user_id}
              >
                {activeUser.name}
              </option>
            ))}
          </select>
        </FormRow>
      </div>

      <h2 className={styles.targetHeading}>{t("activities.formTarget")}</h2>
      <div className={styles.checks}>
        <label
          className={`${styles.check} ${participants ? styles.checkOn : ""}`}
        >
          <input
            type="checkbox"
            checked={participants}
            onChange={(event) => setParticipants(event.target.checked)}
          />
          <span className={styles.checkMark} aria-hidden="true">
            {participants ? "✓" : ""}
          </span>
          {t("activities.targetParticipants")}
        </label>
        <label
          className={`${styles.check} ${targetTextOn ? styles.checkOn : ""}`}
        >
          <input
            type="checkbox"
            checked={targetTextOn}
            onChange={(event) => setTargetTextOn(event.target.checked)}
          />
          <span className={styles.checkMark} aria-hidden="true">
            {targetTextOn ? "✓" : ""}
          </span>
          {t("activities.targetText")}
        </label>
      </div>
      {targetTextOn && (
        <input
          className={styles.targetInput}
          value={targetText}
          onChange={(event) => setTargetText(event.target.value)}
          aria-label={t("activities.targetText")}
        />
      )}

      {mode === "create" && (
        <div className={styles.sections}>
          <section className={detail.section}>
            <h2 className={`${detail.band} ${detail.bandOrange}`}>
              <TasksIcon className={detail.bandIcon} />
              {t("activities.relatedTasksTitle")}
            </h2>
            {staged.tasks.map((task) => (
              <div key={task.id} className={detail.row}>
                <span className={detail.circle} aria-hidden="true" />
                <div className={detail.rowMain}>
                  <span className={detail.rowTitle}>{task.title}</span>
                </div>
                <button
                  type="button"
                  className={detail.removeButton}
                  aria-label={t("assignments.removeButton")}
                  onClick={() =>
                    updateStaged({
                      ...staged,
                      tasks: staged.tasks.filter((x) => x.id !== task.id),
                    })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className={detail.addRow}
              onClick={() => navigate(`/activities/${NEW_ACTIVITY}/tasks/add`)}
            >
              ＋ {t("activities.addRelatedTask")}
            </button>
          </section>

          <section className={detail.section}>
            <h2 className={`${detail.band} ${detail.bandBlue}`}>
              <ItemsIcon className={detail.bandIcon} />
              {t("shopping.title")}
              {staged.shopping.length > 0 && (
                <span className={detail.bandSum}>
                  ¥{shoppingTotal.toLocaleString("ja-JP")}
                </span>
              )}
            </h2>
            {staged.shopping.map((item) => (
              <div key={item.id} className={detail.row}>
                <div className={detail.rowMain}>
                  <span className={detail.rowTitle}>{item.label}</span>
                  <span className={detail.rowSub}>
                    {t("shopping.quantityLine", { count: item.quantity })} ・ @¥
                    {item.unitPrice.toLocaleString("ja-JP")}
                  </span>
                </div>
                <span className={detail.amount}>
                  ¥{(item.unitPrice * item.quantity).toLocaleString("ja-JP")}
                </span>
                <button
                  type="button"
                  className={detail.removeButton}
                  aria-label={t("assignments.removeButton")}
                  onClick={() =>
                    updateStaged({
                      ...staged,
                      shopping: staged.shopping.filter((x) => x.id !== item.id),
                    })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className={detail.addRow}
              onClick={() =>
                navigate(`/activities/${NEW_ACTIVITY}/shopping/add`)
              }
            >
              ＋ {t("shopping.addButton")}
            </button>
          </section>

          <section className={detail.section}>
            <div className={detail.budgetHeader}>
              <span className={detail.fieldLabel}>
                {t("budgetItems.title")}
              </span>
              <span className={detail.budgetTotal}>
                {t("budgetItems.totalLabel")} ¥
                {budgetTotal.toLocaleString("ja-JP")}
              </span>
            </div>
            {staged.shopping.length > 0 && (
              <div className={detail.row}>
                <div className={detail.rowMain}>
                  <span className={detail.rowTitle}>{t("shopping.title")}</span>
                </div>
                <span className={detail.amount}>
                  ¥{shoppingTotal.toLocaleString("ja-JP")}
                </span>
              </div>
            )}
            {staged.budget.map((line) => (
              <div key={line.id} className={detail.row}>
                <div className={detail.rowMain}>
                  <span className={detail.rowTitle}>{line.label}</span>
                </div>
                <span className={detail.amount}>
                  ¥{line.amount.toLocaleString("ja-JP")}
                </span>
                <button
                  type="button"
                  className={detail.removeButton}
                  aria-label={t("assignments.removeButton")}
                  onClick={() =>
                    updateStaged({
                      ...staged,
                      budget: staged.budget.filter((x) => x.id !== line.id),
                    })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              type="button"
              className={detail.addRow}
              onClick={() => navigate(`/activities/${NEW_ACTIVITY}/budget/add`)}
            >
              ＋ {t("budgetItems.addTitle")}
            </button>
          </section>
        </div>
      )}

      <textarea
        className={styles.description}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={t("activities.formNote")}
        aria-label={t("activities.formNote")}
      />

      <Button
        type="submit"
        variant="cta"
        className={formStyles.save}
        disabled={pending}
      >
        {t("activities.saveButton")}
      </Button>
      {error && (
        <p role="alert" className={styles.error}>
          {t(`errors.${error.code}`)}
        </p>
      )}
    </form>
  );
}
