import { useMemo } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useDeleteTask, useTasks } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { TaskForm } from "./TaskForm";

/** タスクの追加・編集の専用ページ。`?activity=<id>` で関連する活動日をあらかじめ選ぶ。 */
export function TaskFormPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { taskId } = useParams<{ taskId: string }>();
  const [params] = useSearchParams();
  const tasksQuery = useTasks();
  const deleteTask = useDeleteTask();
  const { activeUsers, isPending: usersPending } = useUserDirectory();

  const task = useMemo(
    () => (tasksQuery.data?.data ?? []).find((x) => x.task_id === taskId),
    [tasksQuery.data, taskId],
  );

  if (tasksQuery.isPending || usersPending || !user) return <p>{t("common.loading")}</p>;

  const isEdit = Boolean(taskId);
  if (isEdit && !task) return <p>{t("common.notFound")}</p>;

  const activityId = params.get("activity") ?? undefined;
  const backTo = activityId ? `/activities/${activityId}` : "/tasks";
  const done = () => navigate(backTo, { replace: true });

  return (
    <>
      <DetailHeader label={t(activityId ? "nav.activities" : "nav.tasks")} fallbackTo={backTo} />
      <main>
        <PageHeader title={t(isEdit ? "tasks.modalEditTitle" : "tasks.modalAddTitle")} />
        {isEdit && task ? (
          <TaskForm
            mode="edit"
            task={task}
            currentUser={user}
            activeUsers={activeUsers}
            onDone={done}
            onRequestDelete={() => {
              if (window.confirm(t("tasks.deleteConfirm"))) {
                deleteTask.mutate(task.task_id, { onSuccess: done });
              }
            }}
          />
        ) : (
          <TaskForm
            mode="create"
            currentUser={user}
            activeUsers={activeUsers}
            initialRelatedActivityId={activityId}
            onDone={done}
          />
        )}
      </main>
    </>
  );
}
