import { useMemo, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useItems } from "../api/hooks";
import { CIRCLE_OWNER_ID } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { PageHeader } from "../components/PageHeader";
import { Segmented } from "../components/Segmented";
import { InvalidRowsWarning } from "../components/InvalidRowsWarning";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { filterItems, NO_FILTERS, type ItemFilters } from "./filtering";
import { categoryColorVar, groupByOwner, groupItems } from "./grouping";
import { ItemFilterBar } from "./ItemFilterBar";
import styles from "./ItemsPage.module.css";
import { canEditItem } from "./permissions";

type ViewMode = "byOwner" | "byItem";

/** 持ち物一覧。「誰が何を持っているか」(人別)と「この品目を誰が何個持っているか」(品目別)を
 * 切り替えて見られる。カテゴリーは色で見分けられ、同一品は個数にまとめて表示する。
 * 追加は専用画面(/items/add)、編集はモーダルで行う。 */
export function ItemsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const itemsQuery = useItems();
  const { nameById, isPending: usersPending } = useUserDirectory();
  const navigate = useNavigate();

  const [view, setView] = useState<ViewMode>("byOwner");
  const [filters, setFilters] = useState<ItemFilters>(NO_FILTERS);

  const ownerDisplayName = (ownerId: string): string =>
    ownerId === CIRCLE_OWNER_ID ? t("items.ownerCircle") : (nameById.get(ownerId) ?? ownerId);

  // 削除(is_active=FALSE)された持ち物は一覧からは常に除く。カテゴリー/所有者/保管場所の
  // 絞り込みはキャッシュ済みデータに対してクライアント側で行う(CLAUDE.md §3)。
  const activeItems = useMemo(
    () => (itemsQuery.data?.data ?? []).filter((item) => item.is_active),
    [itemsQuery.data],
  );

  const ownerOptions = useMemo(
    () => Array.from(new Set(activeItems.map((item) => item.owner_id))),
    [activeItems],
  );

  const visibleItems = useMemo(() => filterItems(activeItems, filters), [activeItems, filters]);

  const ownerSections = useMemo(() => {
    const byOwner = groupByOwner(visibleItems);
    const rank = (ownerId: string): number =>
      ownerId === user?.discord_user_id ? 0 : ownerId === CIRCLE_OWNER_ID ? 1 : 2;
    return [...byOwner.entries()]
      .map(([ownerId, items]) => ({
        ownerId,
        items: [...items].sort((a, b) => a.name.localeCompare(b.name, "ja")),
        total: items.reduce((sum, item) => sum + item.quantity, 0),
      }))
      .sort(
        (a, b) =>
          rank(a.ownerId) - rank(b.ownerId) ||
          ownerDisplayName(a.ownerId).localeCompare(ownerDisplayName(b.ownerId), "ja"),
      );
    // ownerDisplayName は nameById / t に依存する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleItems, user, nameById, t]);

  const itemGroups = useMemo(() => groupItems(visibleItems), [visibleItems]);

  if (itemsQuery.isPending || usersPending || !user) {
    return <p>{t("common.loading")}</p>;
  }

  // 保有者による色分け(自分/他人/部室)。保管場所ではなく「誰の持ち物か」で分ける
  // (screen-reference.dc(1).html t6/t7 の凡例)。
  function ownerKind(ownerId: string): "clubroom" | "mine" | "other" {
    if (ownerId === CIRCLE_OWNER_ID) return "clubroom";
    if (ownerId === user!.discord_user_id) return "mine";
    return "other";
  }

  function ownerLabel(ownerId: string): string {
    const kind = ownerKind(ownerId);
    if (kind === "clubroom") return t("items.legendClubroom");
    if (kind === "mine") return t("items.legendMine");
    return ownerDisplayName(ownerId);
  }

  function ownerTagClass(ownerId: string): string {
    const kind = ownerKind(ownerId);
    const tone = kind === "clubroom" ? styles.toneClubroom : kind === "mine" ? styles.toneMine : styles.toneOther;
    return `${styles.ownerTag} ${tone}`;
  }

  return (
    <>
      <main>
        <PageHeader
          title={t("nav.items")}
          action={
            <Button variant="cta" onClick={() => navigate("/items/add")}>
              {t("items.addButton")}
            </Button>
          }
        />
        {itemsQuery.data && <InvalidRowsWarning invalidRows={itemsQuery.data.invalid_rows} />}

        <Segmented
          ariaLabel={t("items.viewLabel")}
          value={view}
          onChange={setView}
          options={[
            { value: "byOwner", label: t("items.view.byOwner") },
            { value: "byItem", label: t("items.view.byItem") },
          ]}
        />

        <ItemFilterBar
          filters={filters}
          onChange={setFilters}
          ownerOptions={ownerOptions.map((ownerId) => ({
            value: ownerId,
            label: ownerKind(ownerId) === "mine" ? t("items.legendMine") : ownerDisplayName(ownerId),
          }))}
          countFor={(next) => filterItems(activeItems, next).length}
        />

        {visibleItems.length === 0 ? (
          <p className={styles.empty}>{t("items.emptyList")}</p>
        ) : view === "byOwner" ? (
          <div className={styles.groups}>
            {ownerSections.map((section) => (
              <section key={section.ownerId}>
                <div className={styles.groupHeader}>
                  <h2 className={styles.groupTitle}>
                    <span className={ownerTagClass(section.ownerId)}>{ownerLabel(section.ownerId)}</span>
                  </h2>
                  <span className={styles.groupCount}>
                    {t("items.totalCount", { count: section.total })}
                  </span>
                </div>
                <ul className={styles.rows}>
                  {section.items.map((item) => (
                    <li
                      key={item.item_id}
                      className={styles.row}
                      style={{ "--cat-color": categoryColorVar(item.category) } as CSSProperties}
                    >
                      <span className={styles.dot} aria-hidden="true" />
                      <div className={styles.main}>
                        <div className={styles.name}>
                          {item.name}
                          {item.maker && <>（{item.maker}）</>}
                        </div>
                      </div>
                                            {item.storage === "clubroom" && <span className={styles.storageChip}>{t("items.storageChipClubroom")}</span>}
<span className={styles.quantity}>{t("items.quantityMultiplier", { count: item.quantity })}</span>
                      {canEditItem(item, user) && (
                        <button
                          type="button"
                          className={styles.editButton}
                          onClick={() => navigate(`/items/${item.item_id}/edit`)}
                        >
                          {t("items.editButton")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className={styles.groups}>
            {itemGroups.map((group) => (
              <section key={group.key}>
                <div className={styles.groupHeader}>
                  <h2 className={styles.groupTitle}>
                    {group.name}
                    {group.maker && <>（{group.maker}）</>}{" "}
                    <span className={styles.groupDot} style={{ background: categoryColorVar(group.category) }} aria-hidden="true" />
                  </h2>
                  <span className={styles.groupCount}>{t("items.totalCount", { count: group.total })}</span>
                </div>
                <ul className={styles.rows}>
                  {group.rows.map((item) => (
                    <li
                      key={item.item_id}
                      className={styles.row}
                      style={{ "--cat-color": categoryColorVar(item.category) } as CSSProperties}
                    >
                      <span className={styles.dot} aria-hidden="true" />
                      <div className={styles.main}>
                        <div className={styles.name}>
                          <span className={ownerTagClass(item.owner_id)}>{ownerLabel(item.owner_id)}</span>
                        </div>
                      </div>
                                            {item.storage === "clubroom" && <span className={styles.storageChip}>{t("items.storageChipClubroom")}</span>}
<span className={styles.quantity}>{t("items.quantityMultiplier", { count: item.quantity })}</span>
                      {canEditItem(item, user) && (
                        <button
                          type="button"
                          className={styles.editButton}
                          onClick={() => navigate(`/items/${item.item_id}/edit`)}
                        >
                          {t("items.editButton")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

      </main>

    </>
  );
}
