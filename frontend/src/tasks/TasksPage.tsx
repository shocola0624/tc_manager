import { useMemo, useState } from "react";
import { useDeleteTask, useTasks, useUpdateTask } from "../api/hooks";
import type { Task, TaskStatus } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { InvalidRowsWarning } from "../components/InvalidRowsWarning";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { isTaskOverdue } from "./overdue";
import { TaskForm } from "./TaskForm";
import styles from "./TasksPage.module.css";

type Tab = "open" | "done";

const STATUS_OPTIONS: TaskStatus[] = ["todo", "doing", "done"];

type ModalState = { mode: "create" } | { mode: "edit"; task: Task } | null;

/** タスク一覧。visibility に応じて見える範囲はサーバー側で既に絞られているため
 * (GET /api/tasks)、ここに表示されているタスクは全員が編集・ステータス変更できる。 */
export function TasksPage() {
  const { t, formatDateTime } = useI18n();
  const { user } = useAuth();
  const tasksQuery = useTasks();
  const { nameById, activeUsers, isPending: usersPending } = useUserDirectory();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();

  const [tab, setTab] = useState<Tab>("open");
  const [modal, setModal] = useState<ModalState>(null);

  const activeTasks = useMemo(
    () => (tasksQuery.data?.data ?? []).filter((task) => task.is_active),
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

  function closeModal() {
    setModal(null);
  }

  function handleDeleteFromModal(task: Task) {
    if (window.confirm(t("tasks.deleteConfirm"))) {
      deleteTask.mutate(task.task_id, { onSuccess: closeModal });
    }
  }

  return (
    <>
      <main>
        <PageHeader
          title={t("nav.tasks")}
          action={
            <Button variant="cta" onClick={() => setModal({ mode: "create" })}>
              {t("tasks.addButton")}
            </Button>
          }
        />
        {tasksQuery.data && <InvalidRowsWarning invalidRows={tasksQuery.data.invalid_rows} />}

        <Segmented
          ariaLabel={t("nav.tasks")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "open", label: t("tasks.tabOpen") },
            { value: "done", label: t("tasks.tabDone") },
          ]}
        />

        {visibleTasks.length === 0 ? (
          <p className={styles.empty}>{t("tasks.emptyList")}</p>
        ) : (
          <ul className={styles.list}>
            {visibleTasks.map((task) => {
              const assigneeNames = task.assignees.map((assignee) =>
                assignee.member_id ? (nameById.get(assignee.member_id) ?? assignee.member_id) : assignee.label,
              );
              const overdue = isTaskOverdue(task);
              return (
                <li key={task.task_id} className={styles.row}>
                  <span
                    className={`${styles.circle} ${overdue ? styles.circleOverdue : styles[`circle_${task.status}`]}`}
                    aria-hidden="true"
                  />
                  <div className={styles.main}>
                    <div className={styles.titleRow}>
                      <span className={styles.title}>{task.title}</span>
                      <button type="button" className={styles.editButton} onClick={() => setModal({ mode: "edit", task })}>
                        {t("tasks.editButton")}
                      </button>
                    </div>
                    <div className={`${styles.meta} ${overdue ? styles.metaOverdue : ""}`}>
                      {overdue ? `${t("home.taskOverdue")} ` : ""}
                      {formatDateTime(task.due_at, { month: "numeric", day: "numeric", weekday: "short" })}{" "}
                      {formatDateTime(task.due_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                      {" ・ "}
                      {assigneeNames.length > 0 ? assigneeNames.join("、") : t("tasks.assigneesEmpty")}
                      {task.visibility !== "member" ? ` ・ ${t(`roles.${task.visibility}`)}` : ""}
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
            })}
          </ul>
        )}
      </main>

      {modal && (
        <Modal
          title={modal.mode === "create" ? t("tasks.modalAddTitle") : t("tasks.modalEditTitle")}
          onClose={closeModal}
        >
          {modal.mode === "create" ? (
            <TaskForm mode="create" currentUser={user} activeUsers={activeUsers} onDone={closeModal} />
          ) : (
            <TaskForm
              mode="edit"
              task={modal.task}
              currentUser={user}
              activeUsers={activeUsers}
              onDone={closeModal}
              onRequestDelete={() => handleDeleteFromModal(modal.task)}
            />
          )}
        </Modal>
      )}
    </>
  );
}
