import { useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useCreateItemsBulk, useItems } from "../api/hooks";
import { CIRCLE_OWNER_ID } from "../api/types";
import type { Category, ItemBulkEntry, Storage } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { DetailHeader } from "../components/DetailHeader";
import { QuantityStepper } from "../components/QuantityStepper";
import { useI18n } from "../i18n/useI18n";
import { CategoryBadge } from "./CategoryBadge";
import {
  CATEGORIES,
  categoryColorVar,
  groupItems,
  groupKey,
  groupsByCategory,
  normalizeText,
} from "./grouping";
import styles from "./ItemAddPage.module.css";
import { canSetOwnerCircle } from "./permissions";

const STORAGES: Storage[] = ["clubroom", "owner", "other"];

interface Selection {
  quantity: number;
  storage: Storage;
}

interface NewEntry extends ItemBulkEntry {
  localId: number;
}

/**
 * 持ち物の追加画面。登録済みの品目(所有者を区別しないカタログ)から複数選択し、
 * なければその場で記入して追加する。カタログは items のブラウザキャッシュから導出する
 * ため、専用のシートやエンドポイントは持たない(CLAUDE.md §1・§3)。
 * 同じ所有者・同じ品目・同じ保管場所の既存行があれば、サーバー側で個数が加算される。
 */
export function ItemAddPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const itemsQuery = useItems();
  const createBulk = useCreateItemsBulk();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<Category | "all">("all");
  const [selected, setSelected] = useState<Map<string, Selection>>(new Map());
  const [newEntries, setNewEntries] = useState<NewEntry[]>([]);
  const [draft, setDraft] = useState<ItemBulkEntry | null>(null);
  // 選び終わったあと、サークル/自分のどちらの持ち物かを聞く段階(権限があるときだけ)
  const [askingOwner, setAskingOwner] = useState(false);
  const [nextLocalId, setNextLocalId] = useState(1);

  const canChooseCircle = user ? canSetOwnerCircle(user) : false;
  const defaultStorage: Storage = "owner";

  const activeItems = useMemo(
    () => (itemsQuery.data?.data ?? []).filter((item) => item.is_active),
    [itemsQuery.data],
  );
  const groups = useMemo(() => groupItems(activeItems), [activeItems]);


  const visibleGroups = useMemo(() => {
    const query = normalizeText(search);
    return groups.filter((g) => {
      if (categoryFilter !== "all" && g.category !== categoryFilter)
        return false;
      if (query && !normalizeText(`${g.name} ${g.maker}`).includes(query))
        return false;
      return true;
    });
  }, [groups, search, categoryFilter]);
  const sections = useMemo(
    () => groupsByCategory(visibleGroups),
    [visibleGroups],
  );

  const trimmedSearch = search.trim();
  const canOfferNew =
    trimmedSearch !== "" && visibleGroups.length === 0 && draft === null;

  if (itemsQuery.isPending || !user) {
    return <p>{t("common.loading")}</p>;
  }

  function toggleGroup(key: string) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, { quantity: 1, storage: defaultStorage });
      return next;
    });
  }

  function updateSelection(key: string, patch: Partial<Selection>) {
    setSelected((prev) => {
      const current = prev.get(key);
      if (!current) return prev;
      return new Map(prev).set(key, { ...current, ...patch });
    });
  }

  function openNewDraft() {
    setDraft({
      name: trimmedSearch,
      maker: "",
      category: categoryFilter === "all" ? "dripper" : categoryFilter,
      storage: defaultStorage,
      note: "",
      quantity: 1,
    });
  }

  function commitDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setNewEntries((prev) => [
      ...prev,
      { ...draft, name: draft.name.trim(), localId: nextLocalId },
    ]);
    setNextLocalId((n) => n + 1);
    setDraft(null);
    setSearch("");
  }

  const totalCount = selected.size + newEntries.length;

  function handleSubmit(asCircle: boolean) {
    const fromCatalog: ItemBulkEntry[] = [];
    for (const [key, selection] of selected) {
      const group = groups.find((g) => g.key === key);
      if (!group) continue;
      fromCatalog.push({
        name: group.name,
        maker: group.maker,
        category: group.category,
        storage: selection.storage,
        note: "",
        quantity: selection.quantity,
      });
    }
    const fromNew: ItemBulkEntry[] = newEntries.map((entry) => ({
      name: entry.name,
      maker: entry.maker,
      category: entry.category,
      storage: entry.storage,
      note: entry.note,
      quantity: entry.quantity,
    }));
    createBulk.mutate(
      {
        items: [...fromCatalog, ...fromNew],
        owner_id: asCircle ? CIRCLE_OWNER_ID : undefined,
      },
      { onSuccess: () => navigate("/items") },
    );
  }

  if (askingOwner) {
    return (
      <>
        <main>
          <button
            type="button"
            className={styles.ownerBack}
            onClick={() => setAskingOwner(false)}
          >
            ‹ {t("items.backToPick")}
          </button>
          <h1 className={styles.ownerTitle}>{t("items.ownerPageTitle")}</h1>
          <div className={styles.ownerChoices}>
            <button
              type="button"
              disabled={createBulk.isPending}
              onClick={() => handleSubmit(false)}
            >
              {t("items.ownerMine")}
            </button>
            <button
              type="button"
              disabled={createBulk.isPending}
              onClick={() => handleSubmit(true)}
            >
              {t("items.ownerCircleChoice")}
            </button>
          </div>
          {createBulk.error && (
            <p role="alert" className={styles.error}>
              {t(`errors.${createBulk.error.code}`)}
            </p>
          )}
        </main>
      </>
    );
  }

  return (
    <>
      <DetailHeader label={t("items.addPageTitle")} fallbackTo="/items" />
      <main>
        <div className={styles.stack}>
          <input
            className={styles.search}
            type="search"
            placeholder={t("items.catalogSearchPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <div
            className={styles.chips}
            role="group"
            aria-label={t("items.filterCategory")}
          >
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

          {newEntries.length > 0 && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>
                {t("items.pendingNewTitle")}
              </h2>
              <ul className={styles.entryList}>
                {newEntries.map((entry) => (
                  <li key={entry.localId} className={styles.entryRow}>
                    <div className={styles.entryMain}>
                      <span className={styles.entryName}>
                        {entry.name}
                        {entry.maker && <>（{entry.maker}）</>}
                      </span>
                      <span className={styles.entryMeta}>
                        <CategoryBadge category={entry.category} />{" "}
                        {t(`storage.${entry.storage}`)} ·{" "}
                        {t("items.quantityCount", { count: entry.quantity })}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={styles.removeLink}
                      onClick={() =>
                        setNewEntries((prev) =>
                          prev.filter((e) => e.localId !== entry.localId),
                        )
                      }
                    >
                      {t("items.removeEntry")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {sections.length === 0 && draft === null && !canOfferNew && (
            <p className={styles.empty}>{t("items.catalogEmpty")}</p>
          )}

          {sections.map(({ category, groups: categoryGroups }) => (
            <section
              key={category}
              className={styles.section}
              style={
                { "--cat-color": categoryColorVar(category) } as CSSProperties
              }
            >
              <h2 className={styles.sectionTitle}>
                <CategoryBadge category={category} />
              </h2>
              <ul className={styles.entryList}>
                {categoryGroups.map((group) => {
                  const selection = selected.get(group.key);
                  return (
                    <li
                      key={group.key}
                      className={`${styles.entryRow} ${selection ? styles.entrySelected : ""}`}
                    >
                      <label className={styles.entryMain}>
                        <span className={styles.entryTop}>
                          <input
                            type="checkbox"
                            checked={selection !== undefined}
                            onChange={() => toggleGroup(group.key)}
                          />
                          <span className={styles.entryName}>
                            {group.name}
                            {group.maker && <>（{group.maker}）</>}
                          </span>
                          <span className={styles.totalBadge}>
                            {t("items.totalCount", { count: group.total })}
                          </span>
                        </span>
                      </label>
                      {selection && (
                        <div className={styles.selectionControls}>
                          <div className={styles.qtyRow}>
                            <QuantityStepper
                              value={selection.quantity}
                              onChange={(quantity) =>
                                updateSelection(group.key, { quantity })
                              }
                              ariaLabel={t("items.formQuantity")}
                            />
                            <button
                              type="button"
                              className={`${styles.storagePill} ${selection.storage === "clubroom" ? styles.storagePillOn : ""}`}
                              aria-pressed={selection.storage === "clubroom"}
                              onClick={() =>
                                updateSelection(group.key, {
                                  storage:
                                    selection.storage === "clubroom"
                                      ? "owner"
                                      : "clubroom",
                                })
                              }
                            >
                              {selection.storage === "clubroom"
                                ? t("items.storageChipClubroom")
                                : t("items.storageHome")}
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {canOfferNew && (
            <Button variant="secondary" onClick={openNewDraft}>
              {t("items.newItemOption", { name: trimmedSearch })}
            </Button>
          )}
          {draft === null && !canOfferNew && (
            <Button variant="secondary" onClick={openNewDraft}>
              {t("items.newItemButton")}
            </Button>
          )}

          {draft && (
            <form className={styles.draftForm} onSubmit={commitDraft}>
              <h2 className={styles.sectionTitle}>
                {t("items.newItemFormTitle")}
              </h2>
              <label>
                {t("items.formName")}
                <input
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                  required
                />
              </label>
              <label>
                {t("items.formMaker")}
                <input
                  value={draft.maker}
                  onChange={(event) =>
                    setDraft({ ...draft, maker: event.target.value })
                  }
                />
              </label>
              <label>
                {t("items.formCategory")}
                <select
                  value={draft.category}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      category: event.target.value as Category,
                    })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t(`categories.${c}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("items.formStorage")}
                <select
                  value={draft.storage}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      storage: event.target.value as Storage,
                    })
                  }
                >
                  {STORAGES.map((s) => (
                    <option key={s} value={s}>
                      {t(`storage.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
              <div className={styles.qtyRow}>
                <QuantityStepper
                  value={draft.quantity}
                  onChange={(quantity) => setDraft({ ...draft, quantity })}
                  ariaLabel={t("items.formQuantity")}
                />
              </div>
              <label>
                {t("items.formNote")}
                <input
                  value={draft.note}
                  onChange={(event) =>
                    setDraft({ ...draft, note: event.target.value })
                  }
                />
              </label>
              {draft.storage === "other" && (
                <p className={styles.mergeHint}>
                  {t("items.storageOtherHint")}
                </p>
              )}
              {draft.name.trim() !== "" &&
                groups.some(
                  (g) =>
                    g.key === groupKey(draft.name, draft.maker, draft.category),
                ) && (
                  <p className={styles.mergeHint}>
                    {t("items.draftExistsHint")}
                  </p>
                )}
              <div className={styles.draftFooter}>
                <Button variant="secondary" onClick={() => setDraft(null)}>
                  {t("items.cancelButton")}
                </Button>
                <Button type="submit" variant="primary">
                  {t("items.stackButton")}
                </Button>
              </div>
            </form>
          )}
        </div>

        <div className={styles.footerBar}>
          {createBulk.error && (
            <p role="alert" className={styles.error}>
              {t(`errors.${createBulk.error.code}`)}
            </p>
          )}
          <Button
            variant="cta"
            disabled={totalCount === 0 || createBulk.isPending}
            onClick={() =>
              canChooseCircle ? setAskingOwner(true) : handleSubmit(false)
            }
          >
            {t("items.submitCount", { count: totalCount })}
          </Button>
        </div>
      </main>
    </>
  );
}
