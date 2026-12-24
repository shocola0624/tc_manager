import type { Role, User } from "../api/types";

const ROLE_ORDER: Record<Role, number> = { admin: 0, officer: 1, member: 2 };

/** 学年("B1" "M2" "D1")を並べる数値に。B(学部) < M(修士) < D(博士)、同じなら数字の小さい順。不明は最後。 */
export function gradeRank(grade: string): number {
  const m = /^([BMD])\s*(\d+)$/i.exec(grade.trim());
  if (!m) return 1000;
  return "BMD".indexOf(m[1].toUpperCase()) * 10 + Number(m[2]);
}

/** 並びは 役職 > 学年 > 名前(ふりがな順。ふりがなが無ければ名前)。 */
export function compareMembers(a: User, b: User): number {
  return (
    ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
    gradeRank(a.grade) - gradeRank(b.grade) ||
    (a.name_kana || a.name).localeCompare(b.name_kana || b.name, "ja")
  );
}

export function splitMembers(users: User[]): { active: User[]; left: User[] } {
  const sorted = [...users].sort(compareMembers);
  return { active: sorted.filter((u) => u.is_active), left: sorted.filter((u) => !u.is_active) };
}
