import { useMemo, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useDeleteItem, useItems } from "../api/hooks";
import { CIRCLE_OWNER_ID } from "../api/types";
import type { Category, Item, Storage } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { InvalidRowsWarning } from "../components/InvalidRowsWarning";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n/useI18n";
import { useUserDirectory } from "../users/useUserDirectory";
import { CategoryBadge } from "./CategoryBadge";
import { CATEGORIES, categoryColorVar, groupByOwner, groupItems } from "./grouping";
import { ItemForm } from "./ItemForm";
import styles from "./ItemsPage.module.css";
import { canEditItem } from "./permissions";

const STORAGES: Storage[] = ["clubroom", "owner", "other"];

type ModalState = { mode: "edit"; item: Item } | null;
type ViewMode = "byOwner" | "byItem";

/** 持ち物一覧。「誰が何を持っているか」(人別)と「この品目を誰が何個持っているか」(品目別)を
 * 切り替えて見られる。カテゴリーは色で見分けられ、同一品は個数にまとめて表示する。
 * 追加は専用画面(/items/add)、編集はモーダルで行う。 */
export function ItemsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const itemsQuery = useItems();
  const { nameById, isPending: usersPending } = useUserDirectory();
  const deleteItem = useDeleteItem();
  const navigate = useNavigate();

  const [view, setView] = useState<ViewMode>("byOwner");
  const [categoryFilter, setCategoryFilter] = useState<Category | "all">("all");
  const [storageFilter, setStorageFilter] = useState<Storage | "all">("all");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [modal, setModal] = useState<ModalState>(null);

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

  const visibleItems = useMemo(
    () =>
      activeItems.filter((item) => {
        if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
        if (storageFilter !== "all" && item.storage !== storageFilter) return false;
        if (ownerFilter !== "all" && item.owner_id !== ownerFilter) return false;
        return true;
      }),
    [activeItems, categoryFilter, storageFilter, ownerFilter],
  );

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

  function ownerSwatchColor(ownerId: string): string {
    const kind = ownerKind(ownerId);
    return kind === "clubroom" ? "var(--positive)" : kind === "mine" ? "var(--accent)" : "var(--muted)";
  }

  function closeModal() {
    setModal(null);
  }

  function handleDeleteFromModal(item: Item) {
    if (window.confirm(t("items.deleteConfirm"))) {
      deleteItem.mutate(item.item_id, { onSuccess: closeModal });
    }
  }

  function renderEditLink(item: Item) {
    return canEditItem(item, user!) ? (
      <button type="button" className={styles.editLink} onClick={() => setModal({ mode: "edit", item })}>
        {t("items.editButton")}
      </button>
    ) : (
      <span />
    );
  }

  return (
    <>
      <DetailHeader label={t("items.title")} fallbackTo="/" />
      <main>
        {itemsQuery.data && <InvalidRowsWarning invalidRows={itemsQuery.data.invalid_rows} />}

        <div className={styles.toolbar}>
          <div className={styles.viewToggle} role="group" aria-label={t("items.viewLabel")}>
            {(["byOwner", "byItem"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={view === mode}
                className={`${styles.viewButton} ${view === mode ? styles.viewButtonActive : ""}`}
                onClick={() => setView(mode)}
              >
                {t(`items.view.${mode}`)}
              </button>
            ))}
          </div>
          <Button variant="cta" className={styles.addDesktop} onClick={() => navigate("/items/add")}>
            {t("items.addButton")}
          </Button>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.chips} role="group" aria-label={t("items.filterCategory")}>
            <button
              type="button"
              className={`${styles.chip} ${categoryFilter === "all" ? styles.chipActive : ""}`}
              onClick={() => setCategoryFilter("all")}
            >
              {t("items.filterAll")}
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className={`${styles.chip} ${categoryFilter === c ? styles.chipActive : ""}`}
                style={{ "--cat-color": categoryColorVar(c) } as CSSProperties}
                onClick={() => setCategoryFilter(c)}
              >
                <span className={styles.chipDot} aria-hidden="true" />
                {t(`categories.${c}`)}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.legendRow}>
          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={`${styles.swatch} ${styles.swatchMine}`} />
              {t("items.legendMine")}
            </span>
            <span className={styles.legendItem}>
              <span className={`${styles.swatch} ${styles.swatchOther}`} />
              {t("items.legendOthers")}
            </span>
            <span className={styles.legendItem}>
              <span className={`${styles.swatch} ${styles.swatchClubroom}`} />
              {t("items.legendClubroom")}
            </span>
          </div>
          <div className={styles.secondaryFilters}>
            <label>
              <span className={styles.srOnly}>{t("items.filterStorage")}</span>
              <select
                value={storageFilter}
                onChange={(event) => setStorageFilter(event.target.value as Storage | "all")}
              >
                <option value="all">{t("items.filterStorage")}</option>
                {STORAGES.map((s) => (
                  <option key={s} value={s}>
                    {t(`storage.${s}`)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={styles.srOnly}>{t("items.filterOwner")}</span>
              <select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)}>
                <option value="all">{t("items.filterOwner")}</option>
                {ownerOptions.map((ownerId) => (
                  <option key={ownerId} value={ownerId}>
                    {ownerDisplayName(ownerId)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <p className={styles.empty}>{t("items.emptyList")}</p>
        ) : view === "byOwner" ? (
          <div className={styles.groups}>
            {ownerSections.map((section) => (
              <section key={section.ownerId}>
                <div className={styles.groupHeader}>
                  <h2 className={styles.groupTitle}>
                    <span className={styles.ownerTag}>
                      <span
                        className={styles.ownerSwatch}
                        style={{ background: ownerSwatchColor(section.ownerId) }}
                      />
                      {ownerLabel(section.ownerId)}
                    </span>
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
                      <div className={styles.bar} />
                      <div className={styles.main}>
                        <div className={styles.name}>
                          {item.name}
                          {item.maker && <>（{item.maker}）</>}
                        </div>
                        <div className={styles.meta}>
                          <CategoryBadge category={item.category} />
                          <span>{t(`storage.${item.storage}`)}</span>
                          {item.note && <span>{item.note}</span>}
                        </div>
                      </div>
                      <span className={styles.quantity}>{t("items.quantityMultiplier", { count: item.quantity })}</span>
                      {renderEditLink(item)}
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
                    <CategoryBadge category={group.category} />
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
                      <div className={styles.bar} />
                      <div className={styles.main}>
                        <div className={styles.name}>
                          <span className={styles.ownerTag}>
                            <span
                              className={styles.ownerSwatch}
                              style={{ background: ownerSwatchColor(item.owner_id) }}
                            />
                            {ownerLabel(item.owner_id)}
                          </span>
                        </div>
                        <div className={styles.meta}>
                          <span>{t(`storage.${item.storage}`)}</span>
                          {item.note && <span>{item.note}</span>}
                        </div>
                      </div>
                      <span className={styles.quantity}>{t("items.quantityMultiplier", { count: item.quantity })}</span>
                      {renderEditLink(item)}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <Button variant="cta" className={styles.addMobile} onClick={() => navigate("/items/add")}>
          {t("items.addButton")}
        </Button>
      </main>

      {modal && (
        <Modal title={t("items.modalEditTitle")} onClose={closeModal}>
          <ItemForm
            mode="edit"
            item={modal.item}
            currentUser={user}
            onDone={closeModal}
            onRequestDelete={() => handleDeleteFromModal(modal.item)}
          />
        </Modal>
      )}
    </>
  );
}
