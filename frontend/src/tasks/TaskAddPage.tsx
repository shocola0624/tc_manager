import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useActivities, useCreateTask, useSaveTaskPreset, useTaskPresets } from "../api/hooks";
import { combineDateAndTimeToJstIso, shiftDate, splitJstIso } from "../activities/dateTime";
import { canManageActivities } from "../activities/permissions";
import { NEW_ACTIVITY, loadDraftBasics, loadStaged, newStagedId, saveStaged } from "../activities/stagedDraft";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import { offsetLabelKey } from "../shopping/offsets";
import styles from "../shopping/ShoppingAddPage.module.css";
import { useUserDirectory } from "../users/useUserDirectory";

interface CustomEntry {
  title: string;
  withDeadline: boolean;
  date: string;
  time: string;
  assigneeId: string;
  saveAsPreset: boolean;
}

/**
 * 活動日にタスクを足すページ。定番を選んでまとめて追加し、定番にないものはその場で記入する。
 * 期限は活動日からの日数で決まる(定番)か、自分で日付を選ぶ(記入)。
 */
export function TaskAddPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activityId } = useParams<{ activityId: string }>();
  const activitiesQuery = useActivities();
  const presetsQuery = useTaskPresets();
  const createTask = useCreateTask();
  const savePreset = useSaveTaskPreset();
  const { nameById, activeUsers } = useUserDirectory();

  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [custom, setCustom] = useState<CustomEntry | null>(null);
  const [error, setError] = useState(false);

  const presets = useMemo(
    () => (presetsQuery.data?.data ?? []).filter((p) => p.is_active),
    [presetsQuery.data],
  );
  const isNew = activityId === NEW_ACTIVITY;
  const found = (activitiesQuery.data?.data ?? []).find((a) => a.activity_id === activityId);

  if (!activityId || !user) return null;
  if (presetsQuery.isPending || activitiesQuery.isPending) return <p>{t("common.loading")}</p>;
  // 新規の活動日は、保存前なのでフォームの下書きから日付とタイトルを借りる
  const basics = isNew ? loadDraftBasics(user.discord_user_id) : null;
  const activity = isNew ? { title: basics?.title || t("activities.modalAddTitle"), starts_at: "" } : found;
  if (!activity) return null;

  const activityDate = isNew ? (basics?.date ?? "") : splitJstIso(found!.starts_at).date;
  const backTo = isNew ? "/activities/new" : `/activities/${activityId}`;
  const customValid = custom !== null && custom.title.trim() !== "";
  const count = picked.size + (customValid ? 1 : 0);
  const canSavePreset = canManageActivities(user) && !isNew;

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openCustom() {
    setCustom({ title: "", withDeadline: false, date: activityDate, time: "12:00", assigneeId: "", saveAsPreset: false });
  }

  async function handleSubmit() {
    setError(false);
    if (isNew) {
      const staged = loadStaged(user!.discord_user_id);
      for (const p of presets) {
        if (!picked.has(p.preset_id)) continue;
        staged.tasks.push({
          id: newStagedId(),
          title: p.title,
          offsetDays: p.due_offset_days,
          dueDate: null,
          time: p.due_time || "12:00",
          assigneeId: p.assignee_id,
        });
      }
      if (custom && customValid) {
        staged.tasks.push({
          id: newStagedId(),
          title: custom.title.trim(),
          offsetDays: null,
          dueDate: custom.withDeadline ? custom.date : null,
          time: custom.time || "12:00",
          assigneeId: custom.assigneeId,
        });
      }
      saveStaged(user!.discord_user_id, staged);
      navigate(backTo, { replace: true });
      return;
    }
    const base = { description: "", visibility: "member" as const, related_activity_id: activityId!, reminder_offsets: "" };
    try {
      for (const p of presets) {
        if (!picked.has(p.preset_id)) continue;
        await createTask.mutateAsync({
          ...base,
          title: p.title,
          due_at:
            p.due_offset_days === null
              ? null
              : combineDateAndTimeToJstIso(shiftDate(activityDate, p.due_offset_days), p.due_time || "12:00"),
          assignees: p.assignee_id ? [{ member_id: p.assignee_id, label: null }] : [],
        });
      }
      if (custom && customValid) {
        await createTask.mutateAsync({
          ...base,
          title: custom.title.trim(),
          due_at: custom.withDeadline ? combineDateAndTimeToJstIso(custom.date, custom.time || "12:00") : null,
          assignees: custom.assigneeId ? [{ member_id: custom.assigneeId, label: null }] : [],
        });
        if (custom.saveAsPreset && canSavePreset) {
          const days = custom.withDeadline
            ? Math.round(
                (new Date(`${custom.date}T00:00:00`).getTime() - new Date(`${activityDate}T00:00:00`).getTime()) / 86_400_000,
              )
            : null;
          await savePreset.mutateAsync({
            payload: {
              title: custom.title.trim(),
              due_offset_days: days,
              due_time: custom.withDeadline ? custom.time : "",
              assignee_id: custom.assigneeId,
            },
          });
        }
      }
      navigate(backTo, { replace: true });
    } catch {
      setError(true);
    }
  }

  return (
    <>
      <DetailHeader label={activity.title} fallbackTo={backTo} />
      <main>
        <PageHeader title={t("taskAdd.title")} />
        <ul className={styles.list}>
          {presets.map((p) => {
            const on = picked.has(p.preset_id);
            const due =
              p.due_offset_days === null
                ? t("taskPresets.offsetNone")
                : `${t(offsetLabelKey(p.due_offset_days), { count: Math.abs(p.due_offset_days) })} ${p.due_time || "12:00"}`;
            const who = p.assignee_id ? (nameById.get(p.assignee_id) ?? "") : "";
            return (
              <li key={p.preset_id}>
                <button
                  type="button"
                  className={`${styles.row} ${styles.pickRow}`}
                  aria-pressed={on}
                  onClick={() => toggle(p.preset_id)}
                >
                  <span className={`${styles.pickMark} ${on ? styles.pickMarkOn : ""}`} aria-hidden="true">
                    {on ? "✓" : ""}
                  </span>
                  <span className={styles.main}>
                    <span className={styles.name}>{p.title}</span>
                    <span className={styles.price}>{who ? `${due} ・ ${who}` : due}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {custom === null ? (
          <button type="button" className={styles.customButton} onClick={openCustom}>
            {t("taskAdd.customButton")}
          </button>
        ) : (
          <section className={styles.customForm}>
            <h2 className={styles.customTitle}>{t("taskAdd.customButton")}</h2>
            <label>
              {t("taskPresets.titleField")}
              <input value={custom.title} onChange={(e) => setCustom({ ...custom, title: e.target.value })} />
            </label>
            <label className={styles.switchRow}>
              <span>{t("taskAdd.withDeadline")}</span>
              <input
                type="checkbox"
                checked={custom.withDeadline}
                onChange={(e) => setCustom({ ...custom, withDeadline: e.target.checked })}
              />
            </label>
            {custom.withDeadline && (
              <>
                <label>
                  {t("taskPresets.dueField")}
                  <input type="date" value={custom.date} onChange={(e) => setCustom({ ...custom, date: e.target.value })} />
                </label>
                <label>
                  {t("taskPresets.timeField")}
                  <input type="time" value={custom.time} onChange={(e) => setCustom({ ...custom, time: e.target.value })} />
                </label>
              </>
            )}
            <label>
              {t("taskPresets.assigneeField")}
              <select value={custom.assigneeId} onChange={(e) => setCustom({ ...custom, assigneeId: e.target.value })}>
                <option value="">{t("taskAdd.noAssignee")}</option>
                {activeUsers.map((u) => (
                  <option key={u.discord_user_id} value={u.discord_user_id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            {canSavePreset && (
              <label className={styles.switchRow}>
                <span>{t("shopping.saveAsPreset")}</span>
                <input
                  type="checkbox"
                  checked={custom.saveAsPreset}
                  onChange={(e) => setCustom({ ...custom, saveAsPreset: e.target.checked })}
                />
              </label>
            )}
            <Button variant="secondary" onClick={() => setCustom(null)}>
              {t("shopping.customBack")}
            </Button>
          </section>
        )}

        <div className={styles.footer}>
          {error && <p role="alert">{t("taskAdd.error")}</p>}
          <Button variant="cta" className={styles.submit} disabled={count === 0 || createTask.isPending} onClick={() => void handleSubmit()}>
            {t("taskAdd.submit", { count })}
          </Button>
        </div>
      </main>
    </>
  );
}
