import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCreateBudgetItem } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { NEW_ACTIVITY, loadStaged, newStagedId, saveStaged } from "./stagedDraft";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import styles from "../shopping/ShoppingAddPage.module.css";

/** 買い物以外の予算(会場費など)を、名前と金額だけで足すページ。 */
export function BudgetLineAddPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activityId } = useParams<{ activityId: string }>();
  const createBudgetItem = useCreateBudgetItem();
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState(0);
  const [error, setError] = useState(false);

  if (!activityId) return null;
  const isNew = activityId === NEW_ACTIVITY;
  const backTo = isNew ? "/activities/new" : `/activities/${activityId}`;

  function handleSubmit() {
    setError(false);
    if (isNew && user) {
      const staged = loadStaged(user.discord_user_id);
      staged.budget.push({ id: newStagedId(), label: label.trim(), amount });
      saveStaged(user.discord_user_id, staged);
      navigate(backTo, { replace: true });
      return;
    }
    createBudgetItem.mutate(
      { activity_id: activityId!, label: label.trim(), amount_jpy: amount },
      { onSuccess: () => navigate(backTo, { replace: true }), onError: () => setError(true) },
    );
  }

  return (
    <>
      <DetailHeader label={t("nav.activities")} fallbackTo={backTo} />
      <main>
        <PageHeader title={t("budgetItems.addTitle")} />
        <section className={styles.customForm}>
          <label>
            {t("budgetItems.nameField")}
            <input value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label>
            {t("budgetItems.amountField")}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={amount === 0 ? "" : amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
        </section>
        <div className={styles.footer}>
          {error && <p role="alert">{t("shopping.error")}</p>}
          <Button
            variant="cta"
            className={styles.submit}
            disabled={label.trim() === "" || amount <= 0 || createBudgetItem.isPending}
            onClick={handleSubmit}
          >
            {t("budgetItems.addButton")}
          </Button>
        </div>
      </main>
    </>
  );
}
