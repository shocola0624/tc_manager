import { Link, useNavigate } from "react-router-dom";
import { useShoppingPresets } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { canManageActivities } from "../activities/permissions";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import styles from "./ShoppingAddPage.module.css";

/** 買い物の定番の一覧(会計・管理者だけが編集できる)。管理 → 定番から開く。 */
export function ShoppingPresetsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const query = useShoppingPresets();

  if (query.isPending || !user) return <p>{t("common.loading")}</p>;
  if (!canManageActivities(user)) return <p>{t("common.notFound")}</p>;

  const presets = (query.data?.data ?? []).filter((p) => p.is_active);
  return (
    <>
      <DetailHeader label={t("shopping.presetsBack")} fallbackTo="/activities" />
      <main>
        <PageHeader
          title={t("shopping.presetsTitle")}
          action={
            <Button variant="cta" onClick={() => navigate("/presets/new")}>
              {t("shopping.presetAdd")}
            </Button>
          }
        />
        <ul className={styles.list}>
          {presets.map((p) => (
            <li key={p.preset_id}>
              <Link to={`/presets/${p.preset_id}/edit`} className={`${styles.row} ${styles.rowLink}`}>
                <div className={styles.main}>
                  <span className={styles.name}>{p.label}</span>
                  <span className={styles.price}>{t("shopping.defaultQuantity", { count: p.default_quantity })}</span>
                </div>
                <span className={styles.name}>¥{p.unit_price_jpy.toLocaleString("ja-JP")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
