import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useDeleteShoppingPreset, useSaveShoppingPreset, useShoppingPresets } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { canManageActivities } from "../activities/permissions";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { QuantityStepper } from "../components/QuantityStepper";
import { useI18n } from "../i18n/useI18n";
import styles from "./ShoppingAddPage.module.css";

/** 買い物の定番の追加・編集ページ(名前・1つあたりの値段・標準の個数)。 */
export function ShoppingPresetFormPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { presetId } = useParams<{ presetId: string }>();
  const query = useShoppingPresets();
  const save = useSaveShoppingPreset();
  const remove = useDeleteShoppingPreset();
  const preset = (query.data?.data ?? []).find((p) => p.preset_id === presetId);

  const [label, setLabel] = useState<string | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [quantity, setQuantity] = useState<number | null>(null);

  if (query.isPending || !user) return <p>{t("common.loading")}</p>;
  if (!canManageActivities(user) || (presetId && !preset)) return <p>{t("common.notFound")}</p>;

  const labelValue = label ?? preset?.label ?? "";
  const priceValue = price ?? preset?.unit_price_jpy ?? 0;
  const quantityValue = quantity ?? preset?.default_quantity ?? 1;
  const done = () => navigate("/presets", { replace: true });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      { presetId, payload: { label: labelValue.trim(), unit_price_jpy: priceValue, default_quantity: quantityValue } },
      { onSuccess: done },
    );
  }

  return (
    <>
      <DetailHeader label={t("shopping.presetsTitle")} fallbackTo="/presets" />
      <main>
        <PageHeader title={t(presetId ? "shopping.presetEdit" : "shopping.presetAdd")} />
        <form onSubmit={handleSubmit} className={styles.customForm}>
          <label>
            {t("shopping.labelField")}
            <input value={labelValue} onChange={(e) => setLabel(e.target.value)} required />
          </label>
          <label>
            {t("shopping.priceField")}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={priceValue === 0 ? "" : priceValue}
              onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <div>
            <span className={styles.fieldLabel}>{t("shopping.defaultQuantityField")}</span>
            <QuantityStepper value={quantityValue} onChange={setQuantity} ariaLabel={t("shopping.defaultQuantityField")} />
          </div>
          <Button type="submit" variant="cta" disabled={save.isPending || labelValue.trim() === ""}>
            {t("tasks.saveButton")}
          </Button>
          {presetId && (
            <Button
              variant="warn"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(t("shopping.presetDeleteConfirm"))) remove.mutate(presetId, { onSuccess: done });
              }}
            >
              {t("tasks.deleteButton")}
            </Button>
          )}
        </form>
      </main>
    </>
  );
}
