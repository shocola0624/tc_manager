/**
 * 新規の活動日を保存する前に、その場で足したタスク・買い物・予算を覚えておく置き場所。
 * 活動日はまだ存在しないため、保存と同時にまとめて作る(フォームの下書きと同じくブラウザ側に持つ)。
 * 追加ページは、URLの活動ID が NEW_ACTIVITY のときここに書き込む。
 */
export const NEW_ACTIVITY = "new";

export function activityDraftKey(userId: string): string {
  return `tc-manager:activity-draft:${userId}`;
}

function stagedKey(userId: string): string {
  return `tc-manager:activity-staged:${userId}`;
}

export interface StagedTask {
  id: string;
  title: string;
  /** 活動日からの日数(-1=前日)。null かつ dueDate なしなら期限なし。 */
  offsetDays: number | null;
  /** 日付を直接決めたとき(YYYY-MM-DD)。offsetDays より優先。 */
  dueDate: string | null;
  time: string;
  assigneeId: string;
}

export interface StagedShopping {
  id: string;
  label: string;
  unitPrice: number;
  quantity: number;
  purchased: boolean;
  assigneeId: string;
}

export interface StagedBudget {
  id: string;
  label: string;
  amount: number;
}

export interface Staged {
  tasks: StagedTask[];
  shopping: StagedShopping[];
  budget: StagedBudget[];
}

export const EMPTY_STAGED: Staged = { tasks: [], shopping: [], budget: [] };

export function loadStaged(userId: string): Staged {
  try {
    const raw = window.localStorage.getItem(stagedKey(userId));
    return raw ? { ...EMPTY_STAGED, ...(JSON.parse(raw) as Partial<Staged>) } : EMPTY_STAGED;
  } catch {
    return EMPTY_STAGED;
  }
}

export function saveStaged(userId: string, staged: Staged): void {
  try {
    window.localStorage.setItem(stagedKey(userId), JSON.stringify(staged));
  } catch {
    // 保存できない環境では、下書きをあきらめる(補助機能)
  }
}

export function clearStaged(userId: string): void {
  try {
    window.localStorage.removeItem(stagedKey(userId));
  } catch {
    // 同上
  }
}

let counter = 0;
export function newStagedId(): string {
  counter += 1;
  return `${Date.now()}-${counter}`;
}

/** フォームの下書きから、日付とタイトルだけを読む(追加ページが期限の計算に使う)。 */
export function loadDraftBasics(userId: string): { date: string; title: string } {
  try {
    const raw = window.localStorage.getItem(activityDraftKey(userId));
    const draft = raw ? (JSON.parse(raw) as { date?: string; title?: string }) : {};
    return { date: draft.date ?? "", title: draft.title ?? "" };
  } catch {
    return { date: "", title: "" };
  }
}
