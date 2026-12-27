import { useMemo, type ReactNode } from "react";
import { useAttendance, useItems } from "../api/hooks";
import type { User } from "../api/types";
import { CategoryIcon, categoryColor } from "../components/CategoryIcon";
import { useI18n } from "../i18n/useI18n";
import { itemsByCategory } from "../items/grouping";
import styles from "./ProfileView.module.css";

interface ProfileViewProps {
  profile: Pick<User, "discord_user_id" | "name" | "name_kana" | "grade" | "role">;
  /** 名前の右に置く操作 */
  titleAction?: ReactNode;
  /** 名前のすぐ下に置く行(在籍状態など) */
  status?: ReactNode;
  /** 「持ち物」の見出しの右に置く操作 */
  itemsAction?: ReactNode;
}

/** プロフィールの中身。自分と他の人で同じ形にし、できる操作だけを呼び出し側が渡す。 */
export function ProfileView({ profile, titleAction, status, itemsAction }: ProfileViewProps) {
  const { t } = useI18n();
  const attendanceQuery = useAttendance();
  const itemsQuery = useItems();
  const userId = profile.discord_user_id;

  const attended = useMemo(
    () =>
      (attendanceQuery.data?.data ?? []).filter((r) => r.discord_user_id === userId && r.status === "attending").length,
    [attendanceQuery.data, userId],
  );
  const items = useMemo(
    () => (itemsQuery.data?.data ?? []).filter((i) => i.owner_id === userId && i.is_active),
    [itemsQuery.data, userId],
  );
  const total = items.reduce((sum, item) => sum + item.quantity, 0);

  if (attendanceQuery.isPending || itemsQuery.isPending) return <p>{t("common.loading")}</p>;

  return (
    <main className={styles.col}>
      <div className={styles.top}>
        <div>
          <h1 className={styles.name}>{profile.name}</h1>
          {profile.name_kana && <div className={styles.kana}>{profile.name_kana}</div>}
        </div>
        {titleAction}
      </div>

      {status}

      <dl className={styles.facts}>
        <div>
          <dt>{t("members.grade")}</dt>
          <dd>{profile.grade || "—"}</dd>
        </div>
        <div>
          <dt>{t("members.role")}</dt>
          <dd>{t(`roles.${profile.role}`)}</dd>
        </div>
        <div>
          <dt>{t("members.attended")}</dt>
          <dd>{t("members.attendedCount", { count: attended })}</dd>
        </div>
      </dl>

      <section>
        <div className={styles.itemsHeader}>
          <h2 className={styles.itemsTitle}>{t("nav.items")}</h2>
          <span className={styles.itemsTotal}>{t("items.totalCount", { count: total })}</span>
          {itemsAction}
        </div>
        {items.length === 0 ? (
          <p className={styles.empty}>{t("common.none")}</p>
        ) : (
          <ul className={styles.categories}>
            {itemsByCategory(items).map(({ category, items: rows }) => (
              <li key={category} className={styles.category}>
                <CategoryIcon category={category} />
                <div className={styles.categoryBody}>
                  <div className={styles.categoryName} style={{ color: categoryColor(category) }}>
                    {t(`categories.${category}`)}
                  </div>
                  <ul className={styles.items}>
                    {rows.map((item) => (
                      <li key={item.item_id} className={styles.item}>
                        <span className={styles.itemName}>
                          {item.name}
                          {item.maker && <>（{item.maker}）</>}
                        </span>
                        {item.storage === "clubroom" && (
                          <span className={styles.storageChip}>{t("items.storageChipClubroom")}</span>
                        )}
                        <span className={styles.quantity}>{t("items.quantityMultiplier", { count: item.quantity })}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
