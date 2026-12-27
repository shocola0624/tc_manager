import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { authApi } from "../api/endpoints";
import type { CurrentUser, UpdateProfileRequest } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import styles from "./ProfileEditPage.module.css";

/** 自分の名前・ふりがな・学年を直す画面。保存するとプロフィールへ戻る。 */
export function ProfileEditPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState(user?.name ?? "");
  const [nameKana, setNameKana] = useState(user?.name_kana ?? "");
  const [grade, setGrade] = useState(user?.grade ?? "");

  const updateProfile = useMutation<CurrentUser, ApiError, UpdateProfileRequest>({
    mutationFn: (payload) => authApi.updateProfile(payload),
    onSuccess: (updated) => {
      // 戻った画面に、直す前の名前が一瞬出ないよう、保存後の値をそのまま使う
      queryClient.setQueryData(["me"], updated);
      navigate("/profile", { replace: true });
    },
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    updateProfile.mutate({ name, name_kana: nameKana, grade });
  }

  return (
    <>
      <DetailHeader label={t("profile.title")} fallbackTo="/profile" />
      <main>
        <PageHeader title={t("profile.editTitle")} />
        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.fieldStack}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("profile.nameLabel")}</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={1}
                maxLength={100}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("profile.kanaLabel")}</span>
              <input value={nameKana} onChange={(event) => setNameKana(event.target.value)} maxLength={100} />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("profile.gradeLabel")}</span>
              <input
                value={grade}
                onChange={(event) => setGrade(event.target.value)}
                placeholder={t("profile.gradePlaceholder")}
                maxLength={20}
              />
            </label>
          </div>

          <div className={styles.saveRow}>
            {updateProfile.isError && (
              <span className={styles.errorText} role="alert">
                {t(`errors.${updateProfile.error.code}`)}
              </span>
            )}
            <Button type="submit" variant="primary" disabled={updateProfile.isPending}>
              {updateProfile.isPending ? t("profile.saving") : t("profile.saveButton")}
            </Button>
          </div>
        </form>
      </main>
    </>
  );
}
