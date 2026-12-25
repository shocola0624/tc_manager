import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useShoppingPresets, useTaskPresets } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { canManageActivities } from "../activities/permissions";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { offsetLabelKey } from "./offsets";
import styles from "./ShoppingAddPage.module.css";

type Tab = "shopping" | "task";

/** 定番の一覧(買い物・タスク)。運営チーム・幹部だけが編集できる。管理 → 定番から開く。 */
export function ShoppingPresetsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "task" ? "task" : "shopping";
  const shopping = useShoppingPresets();
  const tasks = useTaskPresets();
  const { nameById } = useUserDirectory();

  if (shopping.isPending || tasks.isPending || !user) return <p>{t("common.loading")}</p>;
  if (!canManageActivities(user)) return <p>{t("common.notFound")}</p>;

  const shoppingPresets = (shopping.data?.data ?? []).filter((p) => p.is_active);
  const taskPresets = (tasks.data?.data ?? []).filter((p) => p.is_active);
  return (
    <>
      <DetailHeader label={t("shopping.presetsBack")} fallbackTo="/activities" />
      <main>
        <PageHeader
          title={t("shopping.presetsTitle")}
          action={
            <Button variant="cta" onClick={() => navigate(tab === "task" ? "/presets/tasks/new" : "/presets/new")}>
              {t("shopping.presetAdd")}
            </Button>
          }
        />
        <Segmented
          ariaLabel={t("shopping.presetsTitle")}
          value={tab}
          onChange={(value: Tab) => setParams(value === "task" ? { tab: "task" } : {}, { replace: true })}
          options={[
            { value: "shopping", label: t("taskPresets.tabShopping") },
            { value: "task", label: t("taskPresets.tabTask") },
          ]}
        />
        {tab === "shopping" ? (
          <ul className={styles.list}>
            {shoppingPresets.map((p) => (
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
        ) : (
          <ul className={styles.list}>
            {taskPresets.map((p) => (
              <li key={p.preset_id}>
                <Link to={`/presets/tasks/${p.preset_id}/edit`} className={`${styles.row} ${styles.rowLink}`}>
                  <div className={styles.main}>
                    <span className={styles.name}>{p.title}</span>
                    <span className={styles.price}>
                      {t(offsetLabelKey(p.due_offset_days), { count: Math.abs(p.due_offset_days ?? 0) })}
                      {p.due_offset_days !== null && ` ${p.due_time || "12:00"}`}
                    </span>
                  </div>
                  {p.assignee_id && <span className={styles.name}>{nameById.get(p.assignee_id) ?? ""}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
