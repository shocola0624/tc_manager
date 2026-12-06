import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useDeleteTaskPreset, useSaveTaskPreset, useTaskPresets } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { canManageActivities } from "../activities/permissions";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { OFFSET_CHOICES, offsetLabelKey } from "./offsets";
import styles from "./ShoppingAddPage.module.css";

/** タスクの定番の追加・編集ページ(名前・期限(活動日からの相対)・時刻・担当者)。 */
export function TaskPresetFormPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { presetId } = useParams<{ presetId: string }>();
  const query = useTaskPresets();
  const save = useSaveTaskPreset();
  const remove = useDeleteTaskPreset();
  const { activeUsers, isPending: usersPending } = useUserDirectory();
  const preset = (query.data?.data ?? []).find((p) => p.preset_id === presetId);

  const [title, setTitle] = useState<string | null>(null);
  const [offset, setOffset] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<string | null>(null);

  if (query.isPending || usersPending || !user) return <p>{t("common.loading")}</p>;
  if (!canManageActivities(user) || (presetId && !preset)) return <p>{t("common.notFound")}</p>;

  const titleValue = title ?? preset?.title ?? "";
  const offsetValue = offset ?? (preset ? (preset.due_offset_days === null ? "none" : String(preset.due_offset_days)) : "-1");
  const timeValue = time ?? (preset?.due_time || "12:00");
  const assigneeValue = assignee ?? preset?.assignee_id ?? "";
  const done = () => navigate("/presets?tab=task", { replace: true });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const days = offsetValue === "none" ? null : Number(offsetValue);
    save.mutate(
      {
        presetId,
        payload: {
          title: titleValue.trim(),
          due_offset_days: days,
          due_time: days === null ? "" : timeValue,
          assignee_id: assigneeValue,
        },
      },
      { onSuccess: done },
    );
  }

  return (
    <>
      <DetailHeader label={t("shopping.presetsTitle")} fallbackTo="/presets?tab=task" />
      <main>
        <PageHeader title={t(presetId ? "shopping.presetEdit" : "shopping.presetAdd")} />
        <form onSubmit={handleSubmit} className={styles.customForm}>
          <label>
            {t("taskPresets.titleField")}
            <input value={titleValue} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label>
            {t("taskPresets.dueField")}
            <select value={offsetValue} onChange={(e) => setOffset(e.target.value)}>
              {OFFSET_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {t(offsetLabelKey(c.days), { count: c.days === null ? 0 : Math.abs(c.days) })}
                </option>
              ))}
            </select>
          </label>
          {offsetValue !== "none" && (
            <label>
              {t("taskPresets.timeField")}
              <input type="time" value={timeValue} onChange={(e) => setTime(e.target.value)} required />
            </label>
          )}
          <label>
            {t("taskPresets.assigneeField")}
            <select value={assigneeValue} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">{t("common.none")}</option>
              {activeUsers.map((u) => (
                <option key={u.discord_user_id} value={u.discord_user_id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="cta" disabled={save.isPending || titleValue.trim() === ""}>
            {t("tasks.saveButton")}
          </Button>
          {presetId && (
            <Button
              variant="warn"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(t("shopping.presetDeleteConfirm"))) remove.mutate(presetId, { onSuccess: done });
              }}
            >
              {t("tasks.deleteButton")}
            </Button>
          )}
        </form>
      </main>
    </>
  );
}
