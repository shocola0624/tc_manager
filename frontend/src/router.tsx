import { Navigate, Route, Routes } from "react-router-dom";
import { ActivitiesPage } from "./activities/ActivitiesPage";
import { AttendanceCheckPage } from "./activities/AttendanceCheckPage";
import { LeftMembersPage, MembersPage } from "./members/MembersPage";
import { MemberProfilePage } from "./members/MemberProfilePage";
import { ActivityDetailPage } from "./activities/ActivityDetailPage";
import { ItemSelectionPage } from "./activities/ItemSelectionPage";
import { useAuth } from "./auth/AuthProvider";
import { CalendarPage } from "./calendar/CalendarPage";
import { AppLayout } from "./components/AppLayout";
import { useI18n } from "./i18n/useI18n";
import { ActivityFormPage } from "./activities/ActivityFormPage";
import { TaskFormPage } from "./tasks/TaskFormPage";
import { TaskAddPage } from "./tasks/TaskAddPage";
import { BudgetLineAddPage } from "./activities/BudgetLineAddPage";
import { ShoppingAddPage } from "./shopping/ShoppingAddPage";
import { ShoppingPresetFormPage } from "./shopping/ShoppingPresetFormPage";
import { TaskPresetFormPage } from "./shopping/TaskPresetFormPage";
import { ShoppingPresetsPage } from "./shopping/ShoppingPresetsPage";
import { ItemEditPage } from "./items/ItemEditPage";
import { ItemAddPage } from "./items/ItemAddPage";
import { ItemsPage } from "./items/ItemsPage";
import { ErrorPage } from "./pages/ErrorPage";
import { HomePage } from "./pages/HomePage";
import { InactivePage } from "./pages/InactivePage";
import { LoginPage } from "./pages/LoginPage";
import { ProfileEditPage } from "./pages/ProfileEditPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RegisterPage } from "./pages/RegisterPage";
import { TasksPage } from "./tasks/TasksPage";

/**
 * 認証状態に応じたルーティング。状態は AuthProvider が GET /auth/me の結果
 * (または ApiError.code)から正規化したものを使う。
 */
export function AppRouter() {
  const { status, errorCode, errorDetail } = useAuth();
  const { t } = useI18n();

  if (status === "loading") {
    return <p>{t("common.loading")}</p>;
  }

  if (status === "error") {
    return <ErrorPage code={errorCode} detail={errorDetail} />;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={status === "authenticated" ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/register"
        element={
          status === "pending" ? (
            <RegisterPage />
          ) : status === "authenticated" ? (
            <Navigate to="/" replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/inactive"
        element={status === "inactive" ? <InactivePage /> : <Navigate to="/login" replace />}
      />
      <Route
        path="/*"
        element={
          status === "authenticated" ? (
            <AppLayout />
          ) : status === "pending" ? (
            <Navigate to="/register" replace />
          ) : status === "inactive" ? (
            <Navigate to="/inactive" replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      >
        <Route index element={<HomePage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="profile/edit" element={<ProfileEditPage />} />
        <Route path="members" element={<MembersPage />} />
        <Route path="members/left" element={<LeftMembersPage />} />
        <Route path="members/:userId" element={<MemberProfilePage />} />
        <Route path="items" element={<ItemsPage />} />
        <Route path="items/add" element={<ItemAddPage />} />
        <Route path="items/:itemId/edit" element={<ItemEditPage />} />
        <Route path="activities" element={<ActivitiesPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="tasks/new" element={<TaskFormPage />} />
        <Route path="tasks/:taskId/edit" element={<TaskFormPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="activities/:activityId/tasks/add" element={<TaskAddPage />} />
        <Route path="activities/:activityId/budget/add" element={<BudgetLineAddPage />} />
        <Route path="activities/:activityId/shopping/add" element={<ShoppingAddPage />} />
        <Route path="presets" element={<ShoppingPresetsPage />} />
        <Route path="presets/tasks/new" element={<TaskPresetFormPage />} />
        <Route path="presets/tasks/:presetId/edit" element={<TaskPresetFormPage />} />
        <Route path="presets/new" element={<ShoppingPresetFormPage />} />
        <Route path="presets/:presetId/edit" element={<ShoppingPresetFormPage />} />
        <Route path="activities/new" element={<ActivityFormPage />} />
        <Route path="activities/:activityId/edit" element={<ActivityFormPage />} />
        <Route path="activities/:activityId" element={<ActivityDetailPage />} />
        <Route path="activities/:activityId/check" element={<AttendanceCheckPage />} />
        <Route path="activities/:activityId/select-item" element={<ItemSelectionPage />} />
      </Route>
    </Routes>
  );
}
