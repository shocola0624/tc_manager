import { useMemo } from "react";
import { useActivities, useCurrentWindowAttendance, useTasks } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { computeNavBadges, type NavBadges } from "../home/homeModel";

const EMPTY: NavBadges = { unanswered: 0, openTasks: 0, hasOverdueTask: false };

/** ナビのバッジ用の件数。画面側と同じクエリ(キャッシュ共有)を使うので、追加の通信は増えない。 */
export function useNavBadges(): NavBadges {
  const { user } = useAuth();
  const activities = useActivities().data?.data;
  const attendance = useCurrentWindowAttendance().data?.data;
  const tasks = useTasks().data?.data;
  return useMemo(
    () =>
      user && activities && attendance
        ? computeNavBadges(activities, attendance, tasks ?? [], user.discord_user_id, new Date())
        : EMPTY,
    [user, activities, attendance, tasks],
  );
}
