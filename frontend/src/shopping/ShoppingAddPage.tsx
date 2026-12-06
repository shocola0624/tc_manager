import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useCreateBudgetItem, useSaveShoppingPreset, useShoppingPresets } from "../api/hooks";
import { NEW_ACTIVITY, loadStaged, newStagedId, saveStaged } from "../activities/stagedDraft";
import { useAuth } from "../auth/AuthProvider";
import { canManageActivities } from "../activities/permissions";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { QuantityStepper } from "../components/QuantityStepper";
import { useI18n } from "../i18n/useI18n";
import styles from "./ShoppingAddPage.module.css";

interface CustomEntry {
  label: string;
  unitPrice: number;
  quantity: number;
  saveAsPreset: boolean;
}

const EMPTY_CUSTOM: CustomEntry = { label: "", unitPrice: 0, quantity: 1, saveAsPreset: false };

/**
 * 買い物の追加ページ。定番は個数だけ選んで追加し、定番にない物はその場で記入する。
 * 予算と買い物は1つの記録(budget_items)なので、ここで入れれば予算の合計にも入る。
 */
export function ShoppingAddPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activityId } = useParams<{ activityId: string }>();
  const presetsQuery = useShoppingPresets();
  const createBudgetItem = useCreateBudgetItem();
  const savePreset = useSaveShoppingPreset();

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [custom, setCustom] = useState<CustomEntry | null>(null);
  const [error, setError] = useState(false);
  // すでに買った物を記録するとき(予算には入り、買い物リストでは「買った」になる)
  const [alreadyBought, setAlreadyBought] = useState(false);

  const presets = useMemo(
    () => (presetsQuery.data?.data ?? []).filter((p) => p.is_active),
    [presetsQuery.data],
  );

  if (!activityId || !user) return null;
  if (presetsQuery.isPending) return <p>{t("common.loading")}</p>;

  const isNew = activityId === NEW_ACTIVITY;
  const canSavePreset = canManageActivities(user) && !isNew;
  const backTo = isNew ? "/activities/new" : `/activities/${activityId}`;
  const customValid = custom !== null && custom.label.trim() !== "";
  const total =
    presets.reduce((sum, p) => sum + (counts[p.preset_id] ?? 0) * p.unit_price_jpy, 0) +
    (customValid ? custom.unitPrice * custom.quantity : 0);
  const hasAny = presets.some((p) => (counts[p.preset_id] ?? 0) > 0) || customValid;

  function setCount(presetId: string, value: number) {
    setCounts((prev) => ({ ...prev, [presetId]: Math.max(0, value) }));
  }

  async function handleSubmit() {
    setError(false);
    if (isNew) {
      // 活動日の保存前: 下書きに足しておき、保存と同時に作る
      const staged = loadStaged(user!.discord_user_id);
      const add = (label: string, unitPrice: number, quantity: number) =>
        staged.shopping.push({
          id: newStagedId(),
          label,
          unitPrice,
          quantity,
          purchased: alreadyBought,
          assigneeId: user!.discord_user_id,
        });
      for (const p of presets) {
        const quantity = counts[p.preset_id] ?? 0;
        if (quantity > 0) add(p.label, p.unit_price_jpy, quantity);
      }
      if (custom && customValid) add(custom.label.trim(), custom.unitPrice, custom.quantity);
      saveStaged(user!.discord_user_id, staged);
      navigate(backTo, { replace: true });
      return;
    }
    try {
      for (const p of presets) {
        const quantity = counts[p.preset_id] ?? 0;
        if (quantity > 0) {
          await createBudgetItem.mutateAsync({
            activity_id: activityId!,
            label: p.label,
            unit_price_jpy: p.unit_price_jpy,
            quantity,
            assignee_id: user!.discord_user_id,
            purchased: alreadyBought,
          });
        }
      }
      if (custom && customValid) {
        await createBudgetItem.mutateAsync({
          activity_id: activityId!,
          label: custom.label.trim(),
          unit_price_jpy: custom.unitPrice,
          quantity: custom.quantity,
          assignee_id: user!.discord_user_id,
          purchased: alreadyBought,
        });
        if (custom.saveAsPreset && canSavePreset) {
          await savePreset.mutateAsync({
            payload: { label: custom.label.trim(), unit_price_jpy: custom.unitPrice, default_quantity: custom.quantity },
          });
        }
      }
      navigate(backTo, { replace: true });
    } catch {
      setError(true);
    }
  }

  return (
    <>
      <DetailHeader label={t("nav.activities")} fallbackTo={backTo} />
      <main>
        <PageHeader title={t("shopping.addTitle")} />
        <ul className={styles.list}>
          {presets.map((p) => {
            const value = counts[p.preset_id] ?? 0;
            return (
              <li key={p.preset_id} className={styles.row}>
                <div className={styles.main}>
                  <span className={styles.name}>{p.label}</span>
                  <span className={styles.price}>@¥{p.unit_price_jpy.toLocaleString("ja-JP")}</span>
                </div>
                <div className={styles.stepper}>
                  <button
                    type="button"
                    className={styles.stepButton}
                    disabled={value <= 0}
                    onClick={() => setCount(p.preset_id, value - 1)}
                    aria-label="−"
                  >
                    −
                  </button>
                  <span className={styles.value}>{value}</span>
                  <button
                    type="button"
                    className={styles.stepButton}
                    onClick={() => setCount(p.preset_id, value === 0 ? p.default_quantity : value + 1)}
                    aria-label="＋"
                  >
                    ＋
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {custom === null ? (
          <button type="button" className={styles.customButton} onClick={() => setCustom({ ...EMPTY_CUSTOM })}>
            {t("shopping.customButton")}
          </button>
        ) : (
          <section className={styles.customForm}>
            <h2 className={styles.customTitle}>{t("shopping.customButton")}</h2>
            <label>
              {t("shopping.labelField")}
              <input value={custom.label} onChange={(e) => setCustom({ ...custom, label: e.target.value })} />
            </label>
            <label>
              {t("shopping.priceField")}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={custom.unitPrice === 0 ? "" : custom.unitPrice}
                onChange={(e) => setCustom({ ...custom, unitPrice: Math.max(0, Number(e.target.value) || 0) })}
              />
            </label>
            <div>
              <span className={styles.fieldLabel}>{t("shopping.quantityField")}</span>
              <QuantityStepper
                value={custom.quantity}
                onChange={(quantity) => setCustom({ ...custom, quantity })}
                ariaLabel={t("shopping.quantityField")}
              />
            </div>
            {canSavePreset && (
              <label className={styles.switchRow}>
                <span>{t("shopping.saveAsPreset")}</span>
                <input
                  type="checkbox"
                  checked={custom.saveAsPreset}
                  onChange={(e) => setCustom({ ...custom, saveAsPreset: e.target.checked })}
                />
              </label>
            )}
            <Button variant="secondary" onClick={() => setCustom(null)}>
              {t("shopping.customBack")}
            </Button>
          </section>
        )}

        <label className={styles.switchRow}>
          <span>{t("shopping.alreadyBought")}</span>
          <input type="checkbox" checked={alreadyBought} onChange={(e) => setAlreadyBought(e.target.checked)} />
        </label>

        <div className={styles.footer}>
          {error && <p role="alert">{t("shopping.error")}</p>}
          <Button
            variant="cta"
            className={styles.submit}
            disabled={!hasAny || createBudgetItem.isPending}
            onClick={() => void handleSubmit()}
          >
            {t("shopping.submit", { amount: total.toLocaleString("ja-JP") })}
          </Button>
        </div>
      </main>
    </>
  );
}
