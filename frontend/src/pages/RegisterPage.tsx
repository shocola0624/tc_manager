import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { authApi } from "../api/endpoints";
import type { CurrentUser } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/useI18n";
import styles from "./RegisterPage.module.css";

export function RegisterPage() {
  const { t } = useI18n();
  const { refetch } = useAuth();
  const [name, setName] = useState("");
  const [nameKana, setNameKana] = useState("");

  const mutation = useMutation<CurrentUser, ApiError, { name: string; name_kana: string }>({
    mutationFn: (value) => authApi.register(value),
    onSuccess: () => {
      // /auth/me を再取得して AuthProvider の状態を authenticated に切り替える
      refetch();
    },
  });

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{t("auth.registerTitle")}</h1>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate({ name, name_kana: nameKana });
        }}
      >
        <label className={styles.field}>
          <span className={styles.label}>{t("auth.registerNameLabel")}</span>
          <input
            className={styles.input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={1}
            maxLength={100}
            autoComplete="name"
          />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t("auth.registerKanaLabel")}</span>
          <input
            className={styles.input}
            value={nameKana}
            onChange={(event) => setNameKana(event.target.value)}
            maxLength={100}
          />
        </label>
        {mutation.isError && (
          <p className={styles.error} role="alert">
            {t(`errors.${mutation.error.code}`)}
          </p>
        )}
        <button type="submit" className={styles.submit} disabled={mutation.isPending}>
          {mutation.isPending ? t("auth.registerSubmitting") : t("auth.registerSubmit")}
        </button>
      </form>
    </main>
  );
}
