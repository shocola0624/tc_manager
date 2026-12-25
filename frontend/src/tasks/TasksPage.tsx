import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTasks, useUpdateTask } from "../api/hooks";
import type { TaskStatus } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { InvalidRowsWarning } from "../components/InvalidRowsWarning";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { hasDeadline, isTaskOverdue, type DatedTask } from "./overdue";
import { legendRoles, splitByAssignee } from "./taskListModel";
import styles from "./TasksPage.module.css";

type Tab = "open" | "done";

const STATUS_OPTIONS: TaskStatus[] = ["todo", "doing", "done"];

/** タスク一覧。visibility に応じて見える範囲はサーバー側で既に絞られているため
 * (GET /api/tasks)、ここに表示されているタスクは全員が編集・ステータス変更できる。 */
export function TasksPage() {
  const { t, formatDateTime } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const tasksQuery = useTasks();
  const { nameById, isPending: usersPending } = useUserDirectory();
  const updateTask = useUpdateTask();

  const [tab, setTab] = useState<Tab>("open");

  const activeTasks = useMemo(
    () => (tasksQuery.data?.data ?? []).filter(hasDeadline).filter((task) => task.is_active),
    [tasksQuery.data],
  );

  const visibleTasks = useMemo(
    () =>
      activeTasks
        .filter((task) => (tab === "open" ? task.status !== "done" : task.status === "done"))
        .sort((a, b) => a.due_at.localeCompare(b.due_at)),
    [activeTasks, tab],
  );

  if (tasksQuery.isPending || usersPending || !user) {
    return <p>{t("common.loading")}</p>;
  }

  const { mine, others } = splitByAssignee(visibleTasks, user.discord_user_id);
  const legend = legendRoles(user.role);

  function renderTask(task: DatedTask) {
    const assigneeNames = task.assignees.map((assignee) =>
      assignee.member_id ? (nameById.get(assignee.member_id) ?? assignee.member_id) : assignee.label,
    );
    const overdue = isTaskOverdue(task);
    return (
      <li key={task.task_id} className={`${styles.row} ${styles[`row_${task.visibility}`]}`}>
        <div className={styles.main}>
          <div className={styles.titleRow}>
            <span className={styles.title}>{task.title}</span>
            <Link to={`/tasks/${task.task_id}/edit`} className={styles.editButton}>
              {t("tasks.editButton")}
            </Link>
          </div>
          <div className={styles.meta}>
            <span className={overdue ? styles.dueOverdue : ""}>
              {overdue ? `${t("home.taskOverdue")} ` : ""}
              {formatDateTime(task.due_at, { month: "numeric", day: "numeric", weekday: "short" })}{" "}
              {formatDateTime(task.due_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
            </span>
            {" ・ "}
            {assigneeNames.length > 0 ? assigneeNames.join("、") : t("tasks.assigneesEmpty")}
          </div>
          {task.description && <div className={styles.description}>{task.description}</div>}
          <div className={styles.statusRow}>
            {/* 現在のステータスの位置を固定し、押すたびにボタンの並びが変わらないようにする
                (STATUS_OPTIONS の順序を常に維持し、現在値だけ塗りに変える)。 */}
            {STATUS_OPTIONS.map((status) =>
              status === task.status ? (
                <span key={status} className={`${styles.statusBadge} ${styles[`statusBadge_${status}`]}`}>
                  {t(`tasks.status.${status}`)}
                </span>
              ) : (
                <button
                  key={status}
                  type="button"
                  className={styles.statusButton}
                  disabled={updateTask.isPending}
                  onClick={() => updateTask.mutate({ taskId: task.task_id, payload: { status } })}
                >
                  {t(`tasks.statusAction.${status}`)}
                </button>
              ),
            )}
          </div>
        </div>
      </li>
    );
  }

  return (
    <>
      <main>
        <PageHeader
          title={t("nav.tasks")}
          action={
            <Button variant="cta" onClick={() => navigate("/tasks/new")}>
              {t("tasks.addButton")}
            </Button>
          }
        />
        {tasksQuery.data && <InvalidRowsWarning invalidRows={tasksQuery.data.invalid_rows} />}

        <div className={styles.toolbar}>
          <Segmented
            ariaLabel={t("nav.tasks")}
            value={tab}
            onChange={setTab}
            options={[
              { value: "open", label: t("tasks.tabOpen") },
              { value: "done", label: t("tasks.tabDone") },
            ]}
          />
          {legend.length > 0 && (
            <ul className={styles.legend}>
              {legend.map((role) => (
                <li key={role} className={`${styles.legendItem} ${styles[`legendItem_${role}`]}`}>
                  {t(`roles.${role}`)}
                </li>
              ))}
            </ul>
          )}
        </div>

        {visibleTasks.length === 0 ? (
          <p className={styles.empty}>{t("tasks.emptyList")}</p>
        ) : mine.length === 0 ? (
          <ul className={styles.list}>{others.map(renderTask)}</ul>
        ) : (
          <>
            <h2 className={`${styles.heading} ${styles.headingMine}`}>
              {t("tasks.mineHeading")}
              <span>{mine.length}</span>
            </h2>
            <ul className={styles.groupList}>{mine.map(renderTask)}</ul>
            {others.length > 0 && (
              <>
                <h2 className={styles.heading}>
                  {t("tasks.otherHeading")}
                  <span className={styles.otherCount}>{others.length}</span>
                </h2>
                <ul className={styles.groupList}>{others.map(renderTask)}</ul>
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
