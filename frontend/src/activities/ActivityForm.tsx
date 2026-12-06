import { useEffect, useState, type FormEvent } from "react";
import { useCreateActivity, useCreateTask, useTaskPresets, useUpdateActivity } from "../api/hooks";
import type { Activity } from "../api/types";
import { Button } from "../components/Button";
import { useI18n } from "../i18n/useI18n";
import type { User } from "../api/types";
import { combineDateAndTimeToJstIso, shiftDate, splitJstIso } from "./dateTime";
import { FormRow } from "../components/FormRow";
import formStyles from "../components/FormFields.module.css";
import { CalendarGridIcon, ClockIcon, PersonIcon, PinIcon } from "../components/icons";
import styles from "./ActivityForm.module.css";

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
  return `tc-manager:activity-draft:${currentUserId}`;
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
    window.localStorage.setItem(draftStorageKey(currentUserId), JSON.stringify(draft));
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
  const taskPresets = (useTaskPresets().data?.data ?? []).filter((preset) => preset.is_active);
  // 「定番のタスクを入れる」。新規作成のときだけ、既定でオン。
  const [includePresets, setIncludePresets] = useState(true);

  const initialSplit = activity ? splitJstIso(activity.starts_at) : { date: "", time: "" };
  const [draft] = useState<ActivityDraft | null>(() =>
    mode === "create" ? loadDraft(currentUserId) : null,
  );

  const [title, setTitle] = useState(activity?.title ?? draft?.title ?? "");
  const [date, setDate] = useState(draft?.date ?? initialSplit.date);
  const [time, setTime] = useState(draft?.time ?? initialSplit.time);
  const [durationMin, setDurationMin] = useState(activity?.duration_min ?? draft?.durationMin ?? 60);
  const [location, setLocation] = useState(activity?.location ?? draft?.location ?? "");
  const [ownerId, setOwnerId] = useState(activity?.owner_id ?? draft?.ownerId ?? currentUserId);
  const [description, setDescription] = useState(activity?.description ?? draft?.description ?? "");
  const [target, setTarget] = useState(activity?.target ?? draft?.target ?? "");
  const [tasks, setTasks] = useState(activity?.tasks ?? draft?.tasks ?? "");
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
  }, [mode, currentUserId, title, date, time, durationMin, location, ownerId, description, target, tasks, note]);

  // 長さは30分刻みから選ぶ。既存の活動が刻み外の長さでも、その値を選択肢に残す。
  const durationOptions = Array.from(new Set([...DURATION_STEPS, durationMin])).sort((a, b) => a - b);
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
          if (includePresets) {
            // 定番のタスクを、この活動日に紐づけてまとめて作る。1件の失敗で残りを止めない。
            await Promise.allSettled(
              taskPresets.map((preset) =>
                createTask.mutateAsync({
                  title: preset.title,
                  description: "",
                  due_at:
                    preset.due_offset_days === null
                      ? null
                      : combineDateAndTimeToJstIso(shiftDate(date, preset.due_offset_days), preset.due_time || "12:00"),
                  visibility: "member",
                  related_activity_id: created.activity_id,
                  reminder_offsets: "",
                  assignees: preset.assignee_id ? [{ member_id: preset.assignee_id, label: null }] : [],
                }),
              ),
            );
          }
          clearDraft(currentUserId);
          onDone();
        },
      });
    } else if (activity) {
      updateActivity.mutate({ activityId: activity.activity_id, payload }, { onSuccess: onDone });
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
      <div className={formStyles.rows}>
        <FormRow icon={<CalendarGridIcon />} label={t("activities.formDate")}>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </FormRow>
        <FormRow icon={<ClockIcon />} label={t("activities.formStartTime")}>
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} required />
        </FormRow>
        <FormRow icon={<ClockIcon />} label={t("activities.formDuration")}>
          <select value={durationMin} onChange={(event) => setDurationMin(Number(event.target.value))}>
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
          <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
            {activeUsers.map((activeUser) => (
              <option key={activeUser.discord_user_id} value={activeUser.discord_user_id}>
                {activeUser.name}
              </option>
            ))}
          </select>
        </FormRow>
        {mode === "create" && taskPresets.length > 0 && (
          <label className={formStyles.switchRow}>
            <span>{t("taskPresets.includeSwitch")}</span>
            <input type="checkbox" checked={includePresets} onChange={(event) => setIncludePresets(event.target.checked)} />
          </label>
        )}
        <details className={formStyles.fold}>
          <summary className={formStyles.foldSummary}>{t("activities.detailsToggle")}</summary>
          <div className={formStyles.foldBody}>
            <label>
              {t("activities.formDescription")}
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} />
            </label>
            <label>
              {t("activities.formTarget")}
              <textarea value={target} onChange={(event) => setTarget(event.target.value)} />
            </label>
            <label>
              {t("activities.formTasks")}
              <textarea value={tasks} onChange={(event) => setTasks(event.target.value)} />
            </label>
            <label>
              {t("activities.formNote")}
              <textarea value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
          </div>
        </details>
      </div>

      <Button type="submit" variant="cta" className={formStyles.save} disabled={pending}>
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
