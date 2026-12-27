import { useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useCreateItemsBulk, useItems } from "../api/hooks";
import { CIRCLE_OWNER_ID } from "../api/types";
import type { Category, ItemBulkEntry, Storage } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Button } from "../components/Button";
import { CategoryIcon } from "../components/CategoryIcon";
import { DetailHeader } from "../components/DetailHeader";
import { QuantityStepper } from "../components/QuantityStepper";
import { useI18n } from "../i18n/useI18n";
import { CategoryBadge } from "./CategoryBadge";
import {
  CATEGORIES,
  addSections,
  categoryColorVar,
  groupItems,
  groupKey,
  normalizeText,
} from "./grouping";
import styles from "./ItemAddPage.module.css";

const STORAGES: Storage[] = ["clubroom", "owner", "other"];
const PLACES: Storage[] = ["owner", "clubroom"];

interface Selection {
  quantity: number;
  storage: Storage;
}

interface NewEntry extends ItemBulkEntry {
  localId: number;
  /** 記入欄で「その他」を選んだ品目。置き場所の選択肢に「その他」も並べる */
  choseOther: boolean;
}

/** 置き場所を、選択肢を並べて選ぶ。 */
function PlaceToggle({
  value,
  options,
  onChange,
}: {
  value: Storage;
  options: Storage[];
  onChange: (storage: Storage) => void;
}) {
  const { t } = useI18n();
  const labels: Record<Storage, string> = {
    owner: t("items.storageHome"),
    clubroom: t("items.storageChipClubroom"),
    other: t("storage.other"),
  };
  return (
    <div className={styles.place} role="group" aria-label={t("items.formStorage")}>
      {options.map((storage) => (
        <button
          key={storage}
          type="button"
          className={`${styles.placeOption} ${storage === value ? styles.placeOptionOn : ""}`}
          aria-pressed={storage === value}
          onClick={() => onChange(storage)}
        >
          {labels[storage]}
        </button>
      ))}
    </div>
  );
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
  const [params] = useSearchParams();
  // プロフィールから来たときは自分の持ち物と決まっているので、所有者を聞かず、終わったらプロフィールへ戻る
  const fromProfile = params.get("from") === "profile";
  const itemsQuery = useItems();
  const createBulk = useCreateItemsBulk();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<Category | "all">("all");
  const [selected, setSelected] = useState<Map<string, Selection>>(new Map());
  const [newEntries, setNewEntries] = useState<NewEntry[]>([]);
  const [draft, setDraft] = useState<ItemBulkEntry | null>(null);
  // 最初に、サークル/自分のどちらの持ち物かを聞く
  const [ownerChoice, setOwnerChoice] = useState<"mine" | "circle" | null>(fromProfile ? "mine" : null);
  const [nextLocalId, setNextLocalId] = useState(1);

  // サークルの持ち物は部室にあるので、保管場所の既定は「部室」にする(「持ち主」のままだと、活動の器具選択で隠れる)
  const defaultStorage: Storage = ownerChoice === "circle" ? "clubroom" : "owner";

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
  // 記入した品目は、検索やカテゴリーの絞り込みにかかわらず表示する(追加の対象から見失わないため)
  const sections = useMemo(
    () => addSections(visibleGroups, newEntries),
    [visibleGroups, newEntries],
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
      {
        ...draft,
        name: draft.name.trim(),
        localId: nextLocalId,
        choseOther: draft.storage === "other",
      },
    ]);
    setNextLocalId((n) => n + 1);
    setDraft(null);
    setSearch("");
  }

  function updateEntry(localId: number, patch: Partial<Selection>) {
    setNewEntries((prev) =>
      prev.map((e) => (e.localId === localId ? { ...e, ...patch } : e)),
    );
  }

  const totalCount = selected.size + newEntries.length;

  function handleSubmit() {
    const asCircle = ownerChoice === "circle";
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
      { onSuccess: () => (fromProfile ? navigate("/profile", { replace: true }) : navigate("/items")) },
    );
  }

  if (ownerChoice === null) {
    return (
      <>
        <main>
          <DetailHeader label={t("nav.items")} fallbackTo="/items" />
          <h1 className={styles.ownerTitle}>{t("items.ownerPageTitle")}</h1>
          <div className={styles.ownerChoices}>
            <button type="button" onClick={() => setOwnerChoice("mine")}>
              {t("items.ownerMine")}
            </button>
            <button type="button" onClick={() => setOwnerChoice("circle")}>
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
      <DetailHeader label={t("items.addPageTitle")} fallbackTo={fromProfile ? "/profile" : "/items"} />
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
                onClick={() => setCategoryFilter(c)}
              >
                <CategoryIcon category={c} size="small" />
                {t(`categories.${c}`)}
              </button>
            ))}
          </div>

          {sections.length === 0 && draft === null && !canOfferNew && (
            <p className={styles.empty}>{t("items.catalogEmpty")}</p>
          )}

          {sections.map(({ category, entries, groups: categoryGroups }) => (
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
                {entries.map((entry) => (
                  <li
                    key={`new-${entry.localId}`}
                    className={`${styles.entryRow} ${styles.entrySelected}`}
                  >
                    <label className={styles.entryMain}>
                      <span className={styles.entryTop}>
                        <input
                          type="checkbox"
                          checked
                          onChange={() =>
                            setNewEntries((prev) =>
                              prev.filter((e) => e.localId !== entry.localId),
                            )
                          }
                        />
                        <span className={styles.entryName}>
                          {entry.name}
                          {entry.maker && <>（{entry.maker}）</>}
                        </span>
                        <span className={styles.totalBadge}>
                          {t("items.newBadge")}
                        </span>
                      </span>
                    </label>
                    <div className={styles.selectionControls}>
                      <div className={styles.qtyRow}>
                        <QuantityStepper
                          value={entry.quantity}
                          onChange={(quantity) =>
                            updateEntry(entry.localId, { quantity })
                          }
                          ariaLabel={t("items.formQuantity")}
                        />
                        <PlaceToggle
                          value={entry.storage}
                          options={entry.choseOther ? [...PLACES, "other"] : PLACES}
                          onChange={(storage) =>
                            updateEntry(entry.localId, { storage })
                          }
                        />
                      </div>
                    </div>
                  </li>
                ))}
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
                            <PlaceToggle
                              value={selection.storage}
                              options={PLACES}
                              onChange={(storage) =>
                                updateSelection(group.key, { storage })
                              }
                            />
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
            onClick={handleSubmit}
          >
            {t("items.submitCount", { count: totalCount })}
          </Button>
        </div>
      </main>
    </>
  );
}
