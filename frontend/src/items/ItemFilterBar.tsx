import { useEffect, useState, type CSSProperties } from "react";
import type { Storage } from "../api/types";
import { useI18n } from "../i18n/useI18n";
import { NO_FILTERS, type ItemFilters } from "./filtering";
import { CATEGORIES, categoryColorVar } from "./grouping";
import styles from "./ItemFilterBar.module.css";

const STORAGES: Storage[] = ["clubroom", "owner", "other"];

interface Option<T extends string> {
  value: T;
  label: string;
  color?: string;
}

function OptionGroup<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={title}>
      <h2 className={styles.groupTitle}>{title}</h2>
      <div className={styles.options}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`${styles.option} ${option.value === value ? styles.optionOn : ""}`}
            style={option.color ? ({ "--cat-color": option.color } as CSSProperties) : undefined}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.color && <span className={styles.dot} aria-hidden="true" />}
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface ItemFilterBarProps {
  filters: ItemFilters;
  onChange: (filters: ItemFilters) => void;
  ownerOptions: { value: string; label: string }[];
  /** 条件を当てたときに表示される件数 */
  countFor: (filters: ItemFilters) => number;
}

/**
 * 「絞り込み」ボタンと、選んでいる条件。条件はパネル(狭い画面は下から出るシート、
 * 広い画面はボタンの下)で選び、「◯件を表示」で反映する。パネルの外を押すか Escape で、
 * 反映せずに閉じる。
 */
export function ItemFilterBar({ filters, onChange, ownerOptions, countFor }: ItemFilterBarProps) {
  const { t } = useI18n();
  // null はパネルが閉じている状態。開いている間は、反映前の条件を持つ
  const [draft, setDraft] = useState<ItemFilters | null>(null);
  const open = draft !== null;

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDraft(null);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  const applied: { key: keyof ItemFilters; label: string }[] = [];
  if (filters.category !== "all") {
    applied.push({ key: "category", label: t(`categories.${filters.category}`) });
  }
  if (filters.storage !== "all") {
    applied.push({ key: "storage", label: t(`storage.${filters.storage}`) });
  }
  if (filters.owner !== "all") {
    const owner = ownerOptions.find((o) => o.value === filters.owner);
    applied.push({ key: "owner", label: owner?.label ?? filters.owner });
  }

  const all = { value: "all" as const, label: t("items.filterAll") };

  return (
    <div className={styles.bar}>
      <div className={styles.anchor}>
        <button
          type="button"
          className={styles.trigger}
          aria-expanded={open}
          onClick={() => setDraft(open ? null : filters)}
        >
          <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          {t("items.filterButton")}
          {applied.length > 0 && <span className={styles.count}>{applied.length}</span>}
        </button>

        {draft && (
          <>
            <div className={styles.backdrop} onClick={() => setDraft(null)} />
            <div className={styles.panel} role="dialog" aria-label={t("items.filterButton")}>
              <OptionGroup
                title={t("items.filterCategory")}
                value={draft.category}
                onChange={(category) => setDraft({ ...draft, category })}
                options={[
                  all,
                  ...CATEGORIES.map((c) => ({
                    value: c,
                    label: t(`categories.${c}`),
                    color: categoryColorVar(c),
                  })),
                ]}
              />
              <OptionGroup
                title={t("items.filterStorage")}
                value={draft.storage}
                onChange={(storage) => setDraft({ ...draft, storage })}
                options={[all, ...STORAGES.map((s) => ({ value: s, label: t(`storage.${s}`) }))]}
              />
              <OptionGroup
                title={t("items.filterOwner")}
                value={draft.owner}
                onChange={(owner) => setDraft({ ...draft, owner })}
                options={[all, ...ownerOptions]}
              />
              <div className={styles.footer}>
                <button type="button" className={styles.clear} onClick={() => setDraft(NO_FILTERS)}>
                  {t("items.filterClear")}
                </button>
                <button
                  type="button"
                  className={styles.apply}
                  onClick={() => {
                    onChange(draft);
                    setDraft(null);
                  }}
                >
                  {t("items.filterApply", { count: countFor(draft) })}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {applied.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          className={styles.tag}
          aria-label={t("items.filterRemove", { name: label })}
          onClick={() => onChange({ ...filters, [key]: "all" })}
        >
          {label} <span aria-hidden="true">×</span>
        </button>
      ))}
    </div>
  );
}
