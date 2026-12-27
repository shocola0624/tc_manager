import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
  useActivities,
  useAddAssignment,
  useAnnounceActivity,
  useAttendance,
  useBudgetItems,
  useTasks,
  useConfirmActivity,
  useUpdateBudgetItem,
  useUpdateTask,
  useCurrentAssignments,
  useDeleteActivity,
  useDeleteBudgetItem,
  useItems,
  useRemoveAssignment,
  useSetAttendance,
} from "../api/hooks";
import type { AssignmentSlot, AttendanceStatus, Category, Item } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { CategoryIcon, categoryColor } from "../components/CategoryIcon";
import { ItemsIcon, PlusIcon, TasksIcon } from "../components/icons";
import { DetailHeader } from "../components/DetailHeader";
import { isTaskOverdue } from "../tasks/overdue";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import styles from "./ActivityDetailPage.module.css";
import { computeEndTimeIso } from "./dateTime";
import { canManageActivities } from "./permissions";

/** 活動詳細画面。「準備が整っているかどうか」が主役(screen-reference.dc.html 画面2)。 */
export function ActivityDetailPage() {
  const { activityId } = useParams<{ activityId: string }>();
  const navigate = useNavigate();
  const { t, formatDateTime } = useI18n();
  const { user } = useAuth();

  const activitiesQuery = useActivities();
  const attendanceQuery = useAttendance();
  const assignmentsQuery = useCurrentAssignments();
  const itemsQuery = useItems();
  const budgetItemsQuery = useBudgetItems();
  const tasksQuery = useTasks();
  const { nameById, activeUsers, isPending: usersPending } = useUserDirectory();

  const setAttendance = useSetAttendance();
  const addAssignment = useAddAssignment();
  const removeAssignment = useRemoveAssignment();
  const announceActivity = useAnnounceActivity();
  const confirmActivity = useConfirmActivity();
  const deleteActivity = useDeleteActivity();
  const updateBudgetItem = useUpdateBudgetItem();
  const updateTask = useUpdateTask();
  const deleteBudgetItem = useDeleteBudgetItem();

  const [isChangingAnswer, setIsChangingAnswer] = useState(false);

  const activity = useMemo(
    () => (activitiesQuery.data?.data ?? []).find((a) => a.activity_id === activityId),
    [activitiesQuery.data, activityId],
  );

  const itemsById = useMemo(() => {
    const map = new Map<string, Item>();
    for (const item of itemsQuery.data?.data ?? []) {
      map.set(item.item_id, item);
    }
    return map;
  }, [itemsQuery.data]);

  const attendanceRows = useMemo(
    () => (attendanceQuery.data?.data ?? []).filter((row) => row.activity_id === activityId),
    [attendanceQuery.data, activityId],
  );

  const currentSlots = useMemo(
    () => (assignmentsQuery.data ?? []).filter((slot) => slot.activity_id === activityId),
    [assignmentsQuery.data, activityId],
  );

  const budgetItemsForActivity = useMemo(
    () =>
      (budgetItemsQuery.data?.data ?? []).filter(
        (item) => item.activity_id === activityId && item.is_active,
      ),
    [budgetItemsQuery.data, activityId],
  );
  const budgetTotal = budgetItemsForActivity.reduce((sum, item) => sum + item.amount_jpy, 0);
  const shoppingItems = budgetItemsForActivity.filter((item) => item.unit_price_jpy !== null);
  const otherBudgetItems = budgetItemsForActivity.filter((item) => item.unit_price_jpy === null);
  const shoppingTotal = shoppingItems.reduce((sum, item) => sum + item.amount_jpy, 0);

  const isPending =
    activitiesQuery.isPending ||
    attendanceQuery.isPending ||
    assignmentsQuery.isPending ||
    itemsQuery.isPending ||
    budgetItemsQuery.isPending ||
    usersPending ||
    !user;

  if (isPending) {
    return <p>{t("common.loading")}</p>;
  }

  if (!activity) {
    return <Navigate to="/activities" replace />;
  }

  const attendingCount = attendanceRows.filter((r) => r.status === "attending").length;
  const absentCount = attendanceRows.filter((r) => r.status === "absent").length;
  const undecidedCount = Math.max(0, activeUsers.length - attendingCount - absentCount);

  const myAttendance = attendanceRows.find((row) => row.discord_user_id === user.discord_user_id);
  const myStatus = myAttendance?.status ?? "undecided";
  const showRsvpButtons = isChangingAnswer || myStatus === "undecided";

  const unassignedSlots = currentSlots.filter((slot) => needsAssigneeWarning(slot, itemsById));
  const assignedSlots = currentSlots.filter((slot) => !needsAssigneeWarning(slot, itemsById));

  // カテゴリー別の追加済み器具数(ItemSelectionPage と同じ集計)。アドホック入力(custom_name のみ)
  // はカテゴリを持たないため集計から除く。
  const addedCountsByCategory = new Map<string, number>();
  for (const slot of currentSlots) {
    if (!slot.item_id) continue;
    const item = itemsById.get(slot.item_id);
    if (!item) continue;
    addedCountsByCategory.set(item.category, (addedCountsByCategory.get(item.category) ?? 0) + 1);
  }

  const attendeeNames = attendanceRows
    .filter((row) => row.status === "attending")
    .map((row) => nameById.get(row.discord_user_id) ?? row.discord_user_id);
  const absentNames = attendanceRows
    .filter((row) => row.status === "absent")
    .map((row) => nameById.get(row.discord_user_id) ?? row.discord_user_id);
  const respondedIds = new Set(attendanceRows.map((row) => row.discord_user_id));
  const undecidedNames = activeUsers
    .filter((activeUser) => !respondedIds.has(activeUser.discord_user_id))
    .map((activeUser) => activeUser.name);

  const canManage = canManageActivities(user);

  function handleSetAttendance(status: AttendanceStatus) {
    if (!activity) return;
    setAttendance.mutate(
      { activityId: activity.activity_id, status },
      { onSuccess: () => setIsChangingAnswer(false) },
    );
  }

  function handleClaim(slot: AssignmentSlot) {
    if (!activity || !user) return;
    addAssignment.mutate({
      activity_id: activity.activity_id,
      item_id: slot.item_id ?? undefined,
      custom_name: slot.item_id ? undefined : (slot.custom_name ?? undefined),
      assignee_id: user.discord_user_id,
      quantity: slot.quantity,
    });
  }

  function handleRemove(slot: AssignmentSlot) {
    if (!activity) return;
    removeAssignment.mutate({
      activity_id: activity.activity_id,
      item_id: slot.item_id ?? undefined,
      custom_name: slot.item_id ? undefined : (slot.custom_name ?? undefined),
    });
  }

  const relatedTasks = (tasksQuery.data?.data ?? [])
    .filter((task) => task.is_active && task.related_activity_id === activity.activity_id)
    // 期限のあるタスクを期限順に、期限なしのタスク(鍵を借りる等)をその後ろに並べる
    .sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999"));
  const now = new Date();

  return (
    <>
      <DetailHeader label={t("nav.activities")} fallbackTo="/activities" />
      <main>
        <div className={styles.stack}>
          <div className={styles.headerBlock}>
            <h1 className={styles.title}>{activity.title}</h1>
            <div className={styles.sub}>
              {formatDateTime(activity.starts_at, { month: "numeric", day: "numeric", weekday: "short" })}{" "}
              {formatDateTime(activity.starts_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
              {"–"}
              {formatDateTime(computeEndTimeIso(activity.starts_at, activity.duration_min), {
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
              })}
              {activity.location ? ` ・ ${activity.location}` : ""}
            </div>
          </div>

          {activity.description && <p className={styles.description}>{activity.description}</p>}

          <Link to={`/activities/${activity.activity_id}/check`} className={styles.checkEntry}>
            {t("attendanceCheck.button")}
          </Link>

          <details className={styles.tallyDetails}>
            <summary className={styles.tallySummary}>
              <span className={styles.tallyItem}>
                <b className={styles.tallyYes}>{attendingCount}</b>
                {t("activities.tallyAttending")}
              </span>
              <span className={styles.tallyItem}>
                <b>{absentCount}</b>
                {t("activities.tallyAbsent")}
              </span>
              <span className={styles.tallyItem}>
                <b className={styles.tallyTodo}>{undecidedCount}</b>
                {t("activities.tallyUndecided")}
              </span>
            </summary>
            <div className={styles.attendeeBreakdown}>
              <div>
                <span className={styles.fieldLabel}>{t("activities.tallyAttending")}</span>
                <p className={styles.fieldValue}>{attendeeNames.join("、") || "—"}</p>
              </div>
              <div>
                <span className={styles.fieldLabel}>{t("activities.tallyAbsent")}</span>
                <p className={styles.fieldValue}>{absentNames.join("、") || "—"}</p>
              </div>
              <div>
                <span className={styles.fieldLabel}>{t("activities.tallyUndecided")}</span>
                <p className={styles.fieldValue}>{undecidedNames.join("、") || "—"}</p>
              </div>
            </div>
          </details>

          <div className={styles.meRow}>
            <span>{t("activities.yourAttendance")}</span>
            {showRsvpButtons ? (
              <div className={styles.answerButtons}>
                <Button variant="primary" disabled={setAttendance.isPending} onClick={() => handleSetAttendance("attending")}>
                  {t("home.answerAttend")}
                </Button>
                <Button variant="secondary" disabled={setAttendance.isPending} onClick={() => handleSetAttendance("absent")}>
                  {t("home.answerAbsent")}
                </Button>
              </div>
            ) : (
              <button type="button" className={styles.answered} onClick={() => setIsChangingAnswer(true)} aria-label={t("home.changeAnswer")}>
                <span className={myStatus === "attending" ? styles.answeredYes : styles.answeredNo}>
                  {myStatus === "attending" ? t("home.answerAttend") : t("home.answerAbsent")}
                </span>
                <span className={styles.change}>{t("home.changeAnswer")}</span>
              </button>
            )}
          </div>

          <section className={styles.section}>
            <h2 className={`${styles.band} ${styles.bandBlue} ${styles.bandWithAction}`}>
              <ItemsIcon className={styles.bandIcon} />
              {t("assignments.readinessTitle")}
              <span className={styles.bandRight}>
                {unassignedSlots.length > 0 && (
                  <span className={styles.bandBadgeInline}>{t("assignments.unassignedCount", { count: unassignedSlots.length })}</span>
                )}
                <button
                  type="button"
                  className={styles.bandPlus}
                  aria-label={t("assignments.addItemButton")}
                  onClick={() => navigate(`/activities/${activity.activity_id}/select-item`)}
                >
                  <PlusIcon className={styles.bandPlusIcon} />
                </button>
              </span>
            </h2>

            {addedCountsByCategory.size > 0 && (
              <div className={styles.categoryCounts}>
                {[...addedCountsByCategory.entries()].map(([cat, count]) => (
                  <span key={cat} className={styles.categoryCountBadge} style={{ color: categoryColor(cat as Category) }}>
                    {t(`categories.${cat}`)} {count}
                  </span>
                ))}
              </div>
            )}

            {assignedSlots.map((slot) => {
              const item = slot.item_id ? itemsById.get(slot.item_id) : undefined;
              const name = item ? item.name : (slot.custom_name ?? "");
              const who =
                slot.assignee_id !== null
                  ? (nameById.get(slot.assignee_id) ?? slot.assignee_id)
                  : t("assignments.clubroomNote");
              return (
                <div key={slot.item_id ?? `custom:${slot.custom_name ?? ""}`} className={styles.row}>
                  <CategoryIcon category={item?.category ?? "other"} />
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>
                      {name}
                      {slot.quantity > 1 && <> {t("items.quantityMultiplier", { count: slot.quantity })}</>}
                    </span>
                    {item?.maker && <span className={styles.rowSub}>{item.maker}</span>}
                  </div>
                  <span className={styles.who}>{who}</span>
                  {(canManage || slot.assignee_id === user.discord_user_id) && (
                    <button
                      type="button"
                      className={styles.removeButton}
                      aria-label={t("assignments.removeButton")}
                      disabled={removeAssignment.isPending}
                      onClick={() => {
                        if (window.confirm(t("assignments.removeConfirm", { name }))) handleRemove(slot);
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}

            {unassignedSlots.map((slot) => {
              const item = slot.item_id ? itemsById.get(slot.item_id) : undefined;
              const name = item ? item.name : (slot.custom_name ?? "");
              return (
                <div key={slot.item_id ?? `custom:${slot.custom_name ?? ""}`} className={styles.row}>
                  <CategoryIcon category={item?.category ?? "other"} />
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>
                      {name}
                      {slot.quantity > 1 && <> {t("items.quantityMultiplier", { count: slot.quantity })}</>}
                    </span>
                    {item?.maker && <span className={styles.rowSub}>{item.maker}</span>}
                  </div>
                  <Button variant="primary" disabled={addAssignment.isPending} onClick={() => handleClaim(slot)}>
                    {t("assignments.claimButton")}
                  </Button>
                </div>
              );
            })}

          </section>

          <section className={styles.section}>
            <h2 className={`${styles.band} ${styles.bandBlue}`}>
              <ItemsIcon className={styles.bandIcon} />
              {t("shopping.title")}
              {shoppingItems.length > 0 && (
                <span className={styles.bandSum}>¥{shoppingTotal.toLocaleString("ja-JP")}</span>
              )}
            </h2>
            {shoppingItems.map((budgetItem) => (
              <div key={budgetItem.budget_item_id} className={styles.row}>
                <button
                  type="button"
                  className={styles.shopCheck}
                  aria-label={t("shopping.title")}
                  aria-pressed={budgetItem.purchased}
                  disabled={updateBudgetItem.isPending}
                  onClick={() =>
                    updateBudgetItem.mutate({
                      budgetItemId: budgetItem.budget_item_id,
                      payload: { purchased: !budgetItem.purchased },
                    })
                  }
                />
                <div className={styles.rowMain}>
                  <span className={`${styles.rowTitle} ${budgetItem.purchased ? styles.rowDone : ""}`}>{budgetItem.label}</span>
                  <span className={styles.rowSub}>
                    {t("shopping.quantityLine", { count: budgetItem.quantity })}
                    {budgetItem.unit_price_jpy !== null && <> ・ @¥{budgetItem.unit_price_jpy.toLocaleString("ja-JP")}</>}
                    {budgetItem.assignee_id && <> ・ {nameById.get(budgetItem.assignee_id) ?? budgetItem.assignee_id}</>}
                  </span>
                </div>
                <span className={styles.amount}>¥{budgetItem.amount_jpy.toLocaleString("ja-JP")}</span>
                {canManage && (
                  <button
                    type="button"
                    className={styles.removeButton}
                    aria-label={t("assignments.removeButton")}
                    disabled={deleteBudgetItem.isPending}
                    onClick={() => deleteBudgetItem.mutate(budgetItem.budget_item_id)}
                  >
                    {t("shopping.removeButton")}
                  </button>
                )}
              </div>
            ))}
            {canManage && (
              <button
                type="button"
                className={styles.addRow}
                onClick={() => navigate(`/activities/${activity.activity_id}/shopping/add`)}
              >
                ＋ {t("shopping.addButton")}
              </button>
            )}
          </section>

          <section className={styles.section}>
            <h2 className={`${styles.band} ${styles.bandOrange}`}>
              <TasksIcon className={styles.bandIcon} />
              {t("activities.relatedTasksTitle")}
            </h2>
            {relatedTasks.map((task) =>
              task.due_at === null ? (
                <div key={task.task_id} className={styles.row}>
                  <button
                    type="button"
                    className={styles.shopCheck}
                    aria-label={task.title}
                    aria-pressed={task.status === "done"}
                    disabled={updateTask.isPending}
                    onClick={() =>
                      updateTask.mutate({
                        taskId: task.task_id,
                        payload: { status: task.status === "done" ? "todo" : "done" },
                      })
                    }
                  />
                  <div className={styles.rowMain}>
                    <span className={`${styles.rowTitle} ${task.status === "done" ? styles.rowDone : ""}`}>{task.title}</span>
                  </div>
                  {task.assignees[0]?.member_id && (
                    <span className={styles.rowSub}>
                      {task.assignees[0].member_id === user.discord_user_id
                        ? t("activities.assigneeMe")
                        : (nameById.get(task.assignees[0].member_id) ?? "")}
                    </span>
                  )}
                </div>
              ) : (
                <Link key={task.task_id} to="/tasks" className={styles.row}>
                  <span
                    className={`${styles.circle} ${task.status === "done" ? styles.circleDone : ""}`}
                    aria-hidden="true"
                  />
                  <div className={styles.rowMain}>
                    <span className={`${styles.rowTitle} ${task.status === "done" ? styles.rowDone : ""}`}>{task.title}</span>
                    <span className={`${styles.rowSub} ${isTaskOverdue(task, now) ? styles.rowSubWarn : ""}`}>
                      {isTaskOverdue(task, now) ? `${t("home.taskOverdue")} ` : ""}
                      {formatDateTime(task.due_at, { month: "numeric", day: "numeric", weekday: "short" })}{" "}
                      {formatDateTime(task.due_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                    </span>
                  </div>
                </Link>
              ),
            )}
            <button type="button" className={styles.addRow} onClick={() => navigate(`/activities/${activity.activity_id}/tasks/add`)}>
              ＋ {t("activities.addRelatedTask")}
            </button>
          </section>

          <details className={styles.fold}>
            <summary className={styles.foldSummary}>{t("activities.detailsToggle")}</summary>
            <div className={styles.fieldList}>
              <div className={styles.budgetHeader}>
                <span className={styles.fieldLabel}>{t("budgetItems.title")}</span>
                <span className={styles.budgetTotal}>
                  {t("budgetItems.totalLabel")} ¥{budgetTotal.toLocaleString("ja-JP")}
                </span>
              </div>
              {shoppingItems.length > 0 && (
                <div className={styles.row}>
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>{t("shopping.title")}</span>
                  </div>
                  <span className={styles.amount}>¥{shoppingTotal.toLocaleString("ja-JP")}</span>
                </div>
              )}
              {otherBudgetItems.map((b) => (
                <div key={b.budget_item_id} className={styles.row}>
                  <div className={styles.rowMain}>
                    <span className={styles.rowTitle}>{b.label}</span>
                  </div>
                  <span className={styles.amount}>¥{b.amount_jpy.toLocaleString("ja-JP")}</span>
                </div>
              ))}
              {canManage && (
                <button
                  type="button"
                  className={styles.addRow}
                  onClick={() => navigate(`/activities/${activity.activity_id}/budget/add`)}
                >
                  ＋ {t("budgetItems.addTitle")}
                </button>
              )}
              {activity.target && (
                <div>
                  <span className={styles.fieldLabel}>{t("activities.detailTargetLabel")}</span>
                  <p className={styles.fieldValue}>{activity.target}</p>
                </div>
              )}
              <div>
                <span className={styles.fieldLabel}>{t("activities.ownerLabel")}</span>
                <p className={styles.fieldValue}>{nameById.get(activity.owner_id) ?? activity.owner_id}</p>
              </div>
              {activity.tasks && (
                <div>
                  <span className={styles.fieldLabel}>{t("activities.detailTasksLabel")}</span>
                  <p className={styles.fieldValue}>{activity.tasks}</p>
                </div>
              )}
              {activity.note && (
                <div>
                  <span className={styles.fieldLabel}>{t("activities.detailNoteLabel")}</span>
                  <p className={styles.fieldValue}>{activity.note}</p>
                </div>
              )}
            </div>
          </details>

          {canManage && (
            <details className={styles.fold}>
              <summary className={styles.foldSummary}>{t("activities.manageSectionLabel")}</summary>
              <div className={styles.manageSection}>
                <Button variant="secondary" onClick={() => navigate("/presets")}>
                  {t("shopping.presetsLink")}
                </Button>
                <Button variant="secondary" onClick={() => navigate(`/activities/${activity.activity_id}/edit`)}>
                  {t("activities.editButton")}
                </Button>
                <Button
                  variant="secondary"
                  disabled={announceActivity.isPending}
                  onClick={() => announceActivity.mutate(activity.activity_id)}
                >
                  {activity.announce_message_id ? t("activities.reannounceButton") : t("activities.announceButton")}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (window.confirm(t("activities.deleteConfirm"))) {
                      deleteActivity.mutate(activity.activity_id, {
                        onSuccess: () => navigate("/activities", { replace: true }),
                      });
                    }
                  }}
                >
                  {t("activities.deleteButton")}
                </Button>
              </div>
            </details>
          )}

          {canManage && (
            <Button
              variant="primary"
              disabled={confirmActivity.isPending}
              onClick={() => {
                if (window.confirm(t("activities.confirmActivityConfirm"))) {
                  confirmActivity.mutate(activity.activity_id);
                }
              }}
            >
              {t("activities.confirmButton")}
            </Button>
          )}
        </div>
      </main>
    </>
  );
}

/** storage=clubroom は元々担当不要。それ以外で assignee_id が空なのは「担当未定」の警告対象
 * (アドホック入力は未割り当てを許容するため起こりうる。CLAUDE.md §5)。 */
function needsAssigneeWarning(slot: AssignmentSlot, itemsById: Map<string, Item>): boolean {
  if (slot.assignee_id !== null) return false;
  const item = slot.item_id ? itemsById.get(slot.item_id) : undefined;
  return item === undefined || item.storage !== "clubroom";
}
