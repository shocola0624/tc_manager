import { describe, expect, it } from "vitest";
import { legendRoles, splitByAssignee } from "./taskListModel";

describe("splitByAssignee", () => {
  it("puts tasks assigned to me in mine, keeping the order", () => {
    const tasks = [
      { id: 1, assignees: [{ member_id: "u2", label: null }] },
      { id: 2, assignees: [{ member_id: "u2", label: null }, { member_id: "u1", label: null }] },
      { id: 3, assignees: [{ member_id: null, label: "会計" }] },
      { id: 4, assignees: [] },
      { id: 5, assignees: [{ member_id: "u1", label: null }] },
    ];
    const { mine, others } = splitByAssignee(tasks, "u1");
    expect(mine.map((task) => task.id)).toEqual([2, 5]);
    expect(others.map((task) => task.id)).toEqual([1, 3, 4]);
  });
});

describe("legendRoles", () => {
  it("lists only the ranges the user can see", () => {
    expect(legendRoles("member")).toEqual([]);
    expect(legendRoles("officer")).toEqual(["officer"]);
    expect(legendRoles("admin")).toEqual(["officer", "admin"]);
  });
});
