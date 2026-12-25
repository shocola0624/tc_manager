import type { Attendance, AttendanceCheck, User } from "../api/types";

export interface CheckRow {
  user: User;
  present: boolean;
}

/**
 * 出欠確認の名簿を作る。すでに保存された確認があればそれを、無ければ出席予定(RSVP)の人を
 * 「来ていない」状態で並べる(チェックは取る人が入れる)。後から足した人(extra)・押して変えた人(overrides)を重ねる。
 */
export function buildCheckRows(
  users: User[],
  rsvps: Attendance[],
  saved: AttendanceCheck[],
  extra: ReadonlySet<string>,
  overrides: ReadonlyMap<string, boolean>,
): CheckRow[] {
  const byId = new Map(users.map((u) => [u.discord_user_id, u]));
  const base = new Map<string, boolean>();
  if (saved.length > 0) {
    for (const s of saved) base.set(s.discord_user_id, s.present);
  } else {
    for (const r of rsvps) if (r.status === "attending") base.set(r.discord_user_id, false);
  }
  for (const id of extra) if (!base.has(id)) base.set(id, true);
  const rows: CheckRow[] = [];
  for (const [id, present] of base) {
    const user = byId.get(id);
    if (user) rows.push({ user, present: overrides.get(id) ?? present });
  }
  return rows.sort((a, b) => (a.user.name_kana || a.user.name).localeCompare(b.user.name_kana || b.user.name, "ja"));
}
