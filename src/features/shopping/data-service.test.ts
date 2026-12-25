import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import { linkShoppingItems, loadShoppingItems, setShoppingItemChecked } from "./data-service";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

function mockSupabase(respond: (url: URL, init?: RequestInit) => Response) {
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => respond(new URL(String(input)), init));
  vi.mocked(createClient).mockReturnValueOnce(createSupabaseClient("https://test.supabase.co", "test", { global: { fetch } }));
  return fetch;
}

it("reads only the household's items that have no expense", async () => {
  mockSupabase((url) => {
    expect(url.pathname).toBe("/rest/v1/shopping_items");
    expect(url.searchParams.get("household_id")).toBe("eq.home");
    expect(url.searchParams.get("expense_id")).toBe("is.null");
    return Response.json([
      { id: "i1", name: "Süt", added_by_member_id: "m1", checked_at: null, checked_by_member_id: null },
      { id: "i2", name: "Ekmek", added_by_member_id: "m1", checked_at: "2026-12-26T10:00:00Z", checked_by_member_id: "m2" },
    ]);
  });
  await expect(loadShoppingItems("home", new AbortController().signal)).resolves.toEqual([
    { id: "i1", name: "Süt", addedBy: "m1", checked: false, checkedBy: null },
    { id: "i2", name: "Ekmek", addedBy: "m1", checked: true, checkedBy: "m2" },
  ]);
});

it("sends the wanted state instead of a toggle", async () => {
  const fetch = mockSupabase(() => new Response(null, { status: 204 }));
  await setShoppingItemChecked("home", "i1", true);
  const [url, init] = fetch.mock.calls[0];
  expect(String(url)).toContain("/rpc/set_shopping_item_checked");
  expect(JSON.parse(String(init?.body))).toEqual({ p_household_id: "home", p_item_id: "i1", p_checked: true });
});

it("passes database errors on", async () => {
  mockSupabase(() => Response.json({ message: "Expense not found", code: "P0001" }, { status: 400 }));
  await expect(linkShoppingItems("home", "e1", ["i1"])).rejects.toMatchObject({ message: "Expense not found" });
});
