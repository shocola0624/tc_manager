import { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useActivities } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { ActivityForm } from "./ActivityForm";
import { canManageActivities } from "./permissions";

/** 活動日の追加・編集の専用ページ(スマホのアプリ内ブラウザでシートの上が切れるため、
 * モーダルではなくページにしている)。 */
export function ActivityFormPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activityId } = useParams<{ activityId: string }>();
  const activitiesQuery = useActivities();
  const { activeUsers, isPending: usersPending } = useUserDirectory();

  const activity = useMemo(
    () => (activitiesQuery.data?.data ?? []).find((a) => a.activity_id === activityId),
    [activitiesQuery.data, activityId],
  );

  if (activitiesQuery.isPending || usersPending || !user) return <p>{t("common.loading")}</p>;

  const isEdit = Boolean(activityId);
  if (!canManageActivities(user) || (isEdit && !activity)) {
    return <p>{t("common.notFound")}</p>;
  }

  const backTo = isEdit ? `/activities/${activityId}` : "/activities";
  return (
    <>
      <DetailHeader label={t("nav.activities")} fallbackTo={backTo} />
      <main>
        <PageHeader title={t(isEdit ? "activities.editModalTitle" : "activities.modalAddTitle")} />
        <ActivityForm
          mode={isEdit ? "edit" : "create"}
          activity={activity}
          currentUserId={user.discord_user_id}
          activeUsers={activeUsers}
          onDone={() => navigate(backTo, { replace: true })}
        />
      </main>
    </>
  );
}
