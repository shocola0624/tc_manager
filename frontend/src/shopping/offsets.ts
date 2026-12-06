/** 期限の選択肢: 活動日の何日前か。"none" は期限なし。 */
export const OFFSET_CHOICES: { value: string; days: number | null }[] = [
  { value: "none", days: null },
  { value: "0", days: 0 },
  { value: "-1", days: -1 },
  { value: "-2", days: -2 },
  { value: "-3", days: -3 },
  { value: "-7", days: -7 },
];

export function offsetLabelKey(days: number | null): string {
  return days === null ? "taskPresets.offsetNone" : days === 0 ? "taskPresets.offsetSameDay" : "taskPresets.offsetBefore";
}
