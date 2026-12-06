import { Link } from "react-router-dom";
import type { Task } from "../api/types";
import { TasksIcon } from "../components/icons";
import { useI18n } from "../i18n/useI18n";
import { isTaskOverdue } from "../tasks/overdue";
import styles from "./MyTasks.module.css";

const MAX_HOME_TASKS = 3;

/** 自分が担当の未完了タスク。期限が近い順に最大3件、残りは「他N件」。丸は飾り(完了操作はタスク画面)。 */
export function MyTasks({ tasks }: { tasks: Task[] }) {
  const { t, formatDateTime } = useI18n();
  const now = new Date();
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>
        <TasksIcon className={styles.headingIcon} />
        {t("home.myTasksLabel")}
      </h2>
      {tasks.length === 0 ? (
        <p className={styles.empty}>{t("home.noTasks")}</p>
      ) : (
        <ul className={styles.list}>
          {tasks.slice(0, MAX_HOME_TASKS).map((task) => {
            const overdue = isTaskOverdue(task, now);
            return (
              <li key={task.task_id}>
                <Link to="/tasks" className={styles.row}>
                  <span className={styles.circle} aria-hidden="true" />
                  <span className={styles.title}>{task.title}</span>
                  <span className={`${styles.due} ${overdue ? styles.dueOverdue : ""}`}>
                    {overdue ? `${t("home.taskOverdue")} ` : ""}
                    {formatDateTime(task.due_at, { month: "numeric", day: "numeric" })}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {tasks.length > MAX_HOME_TASKS && (
        <Link to="/tasks" className={styles.more}>
          {t("home.tasksMore", { count: tasks.length - MAX_HOME_TASKS })}
        </Link>
      )}
    </section>
  );
}
