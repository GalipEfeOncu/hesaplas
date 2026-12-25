import { afterEach, describe, expect, it } from "vitest";
import { clearShoppingExpense, describeItems, pendingShoppingExpense, startShoppingExpense } from "./shopping-expense";

describe("describeItems", () => {
  it("lists every name that fits", () => {
    expect(describeItems(["Süt"])).toBe("Süt");
    expect(describeItems(["Süt", "Ekmek"])).toBe("Süt, Ekmek");
    expect(describeItems(["a".repeat(80), "b".repeat(78)])).toHaveLength(160);
  });

  it("cuts at a whole item and counts the rest", () => {
    const names = Array.from({ length: 40 }, (_, index) => `Ürün ${index + 1}`);
    const text = describeItems(names);
    const [listed, rest] = text.split(" ve ");
    const count = listed.split(", ").length;
    expect(text.length).toBeLessThanOrEqual(160);
    expect(listed).toBe(names.slice(0, count).join(", "));
    expect(rest).toBe(`${40 - count} ürün daha`);
    expect(`${names.slice(0, count + 1).join(", ")} ve ${39 - count} ürün daha`.length).toBeGreaterThan(160);
  });

  it("keeps the first of several long names", () => {
    expect(describeItems(["a".repeat(80), "b".repeat(80), "c".repeat(80)])).toBe(`${"a".repeat(80)} ve 2 ürün daha`);
  });
});

describe("pending shopping expense", () => {
  afterEach(clearShoppingExpense);

  it("is offered only to its own household until it is cleared", () => {
    startShoppingExpense("home", [{ id: "i1", name: "Süt", addedBy: "m1", checked: true, checkedBy: "m1" }]);
    expect(pendingShoppingExpense("other")).toBeNull();
    expect(pendingShoppingExpense("home")).toMatchObject({ itemIds: ["i1"], description: "Süt" });
    clearShoppingExpense();
    expect(pendingShoppingExpense("home")).toBeNull();
  });
});
