import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/client";
import { countCleanings, deleteCleaningLog, loadCleaningAreas, loadCleaningHistory, loadCleaningRotas, recordCleaning, saveCleaningRota, skipCleaningTurn, type CleaningLog } from "./data-service";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/pagination", () => import("../../lib/supabase/pagination"));

function mockSupabase(respond: (url: URL, init?: RequestInit) => Response) {
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => respond(new URL(String(input)), init));
  vi.mocked(createClient).mockReturnValueOnce(createSupabaseClient("https://test.supabase.co", "test", { global: { fetch } }));
  return fetch;
}

function log(index: number): CleaningLog {
  return { id: `log-${index}`, area_name: "Ocak", cleaner_name: "Ece", cleaned_on: "2026-12-05", recorded_by_name: index % 2 ? "Mert" : null };
}

function serveLogs(total: number) {
  return mockSupabase((url) => {
    expect(url.pathname).toBe("/rest/v1/cleaning_logs");
    expect(url.searchParams.get("household_id")).toBe("eq.household");
    expect(url.searchParams.get("select")).toBe("id,area_name,cleaner_name,cleaned_on,recorded_by_name");
    expect(url.searchParams.get("order")).toBe("cleaned_on.desc,created_at.desc,id.desc");
    const limit = Number(url.searchParams.get("limit"));
    return Response.json(Array.from({ length: total }, (_, index) => log(index)).slice(0, limit));
  });
}

describe("cleaning data service", () => {
  it("loads the preset and household areas in one request", async () => {
    const areas = [{ id: "a", name: "Ocak", preset_group: "Mutfak" }, { id: "b", name: "Kiler", preset_group: null }];
    const fetch = mockSupabase((url) => {
      expect(url.pathname).toBe("/rest/v1/cleaning_areas");
      expect(url.searchParams.get("or")).toBe("(household_id.is.null,household_id.eq.household)");
      return Response.json(areas, { headers: { "content-range": "0-1/2" } });
    });
    await expect(loadCleaningAreas("household", new AbortController().signal)).resolves.toEqual(areas);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stops both reads when they are aborted", async () => {
    const signal = AbortSignal.abort();
    for (const load of [() => loadCleaningAreas("household", signal), () => loadCleaningHistory("household", 15, signal)]) {
      const fetch = mockSupabase((_url, init) => {
        init?.signal?.throwIfAborted();
        return Response.json([]);
      });
      await expect(load()).rejects.toBeDefined();
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it("loads the recorder name, including records saved before it was tracked", async () => {
    serveLogs(2);
    const history = await loadCleaningHistory("household", 15, new AbortController().signal);
    expect(history).toEqual({ logs: [log(0), log(1)], hasMore: false });
  });

  it("reports older records without returning the extra row", async () => {
    const fetch = serveLogs(5);
    const history = await loadCleaningHistory("household", 3, new AbortController().signal);
    expect(history.logs.map(({ id }) => id)).toEqual(["log-0", "log-1", "log-2"]);
    expect(history.hasMore).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not report older records when the history ends at the limit", async () => {
    serveLogs(3);
    const history = await loadCleaningHistory("household", 3, new AbortController().signal);
    expect(history.logs).toHaveLength(3);
    expect(history.hasMore).toBe(false);
  });

  it("passes the household and record to the delete function", async () => {
    const fetch = mockSupabase((url, init) => {
      expect(url.pathname).toBe("/rest/v1/rpc/delete_cleaning_log");
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({ p_household_id: "household", p_log_id: "log-1" });
      return new Response(null, { status: 204 });
    });
    await expect(deleteCleaningLog("household", "log-1")).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects with the database error when a record cannot be deleted", async () => {
    mockSupabase(() => Response.json({ message: "Cleaning record not found", code: "P0002" }, { status: 400 }));
    await expect(deleteCleaningLog("household", "log-1")).rejects.toMatchObject({ message: "Cleaning record not found" });
  });

  it("maps every cleaning field to the record function", async () => {
    mockSupabase((url, init) => {
      expect(url.pathname).toBe("/rest/v1/rpc/record_cleaning");
      expect(JSON.parse(String(init?.body))).toEqual({
        p_id: "log-1", p_household_id: "household", p_cleaner_id: "member", p_cleaned_on: "2026-12-05",
        p_area_id: null, p_area_name: "Kiler", p_save_area: true,
      });
      return new Response(null, { status: 204 });
    });
    await recordCleaning("log-1", {
      householdId: "household", cleanerId: "member", cleanedOn: "2026-12-05", areaId: null, areaName: "Kiler", saveArea: true,
    });
  });

  it("loads rotas with the member on turn first", async () => {
    mockSupabase((url) => {
      expect(url.pathname).toBe("/rest/v1/cleaning_rotas");
      expect(url.searchParams.get("household_id")).toBe("eq.household");
      expect(url.searchParams.get("order")).toBe("active.desc,due_on.asc,id.asc");
      expect(url.searchParams.get("turns.order")).toBe("position.asc");
      return Response.json([{
        id: "rota", area_id: "area", every_days: 7, due_on: "2026-12-28", active: true, area: { name: "Ocak" },
        turns: [{ member: { id: "b", name: "Deniz" } }, { member: { id: "a", name: "Ece" } }],
      }]);
    });
    await expect(loadCleaningRotas("household")).resolves.toEqual([{
      id: "rota", areaId: "area", areaName: "Ocak", everyDays: 7, dueOn: "2026-12-28", active: true,
      members: [{ id: "b", name: "Deniz" }, { id: "a", name: "Ece" }],
    }]);
  });

  it("maps every rota field to the save function", async () => {
    mockSupabase((url, init) => {
      expect(url.pathname).toBe("/rest/v1/rpc/save_cleaning_rota");
      expect(JSON.parse(String(init?.body))).toEqual({
        p_id: "rota", p_household_id: "household", p_area_id: "area", p_every_days: 7, p_due_on: "2026-12-28",
        p_active: true, p_member_ids: ["b", "a"],
      });
      return new Response(null, { status: 204 });
    });
    await saveCleaningRota({
      id: "rota", householdId: "household", areaId: "area", everyDays: 7, dueOn: "2026-12-28", active: true, memberIds: ["b", "a"],
    });
  });

  it("sends the date and order an edited rota was opened with", async () => {
    mockSupabase((url, init) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        p_due_on: "2026-12-28", p_member_ids: ["b", "a"], p_seen_due_on: "2026-12-21", p_seen_member_ids: ["a", "b"],
      });
      return new Response(null, { status: 204 });
    });
    await saveCleaningRota({
      id: "rota", householdId: "household", areaId: "area", everyDays: 7, dueOn: "2026-12-28", active: true, memberIds: ["b", "a"],
      seen: {
        id: "rota", areaId: "area", areaName: "Ocak", everyDays: 7, dueOn: "2026-12-21", active: true,
        members: [{ id: "a", name: "Ece" }, { id: "b", name: "Deniz" }],
      },
    });
  });

  it("names the member whose turn is skipped", async () => {
    mockSupabase((url, init) => {
      expect(url.pathname).toBe("/rest/v1/rpc/skip_cleaning_turn");
      expect(JSON.parse(String(init?.body))).toEqual({ p_household_id: "household", p_rota_id: "rota", p_member_id: "a" });
      return new Response(null, { status: 204 });
    });
    await skipCleaningTurn("household", "rota", "a");
  });
});

describe("countCleanings", () => {
  it("counts the cleanings of one month without reading them", async () => {
    const fetch = mockSupabase((url) => {
      expect(url.pathname).toBe("/rest/v1/cleaning_logs");
      expect(url.searchParams.get("household_id")).toBe("eq.household");
      expect(url.searchParams.getAll("cleaned_on")).toEqual(["gte.2028-02-01", "lte.2028-02-29"]);
      return new Response(null, { headers: { "content-range": "*/7" } });
    });
    await expect(countCleanings("household", "2028-02", new AbortController().signal)).resolves.toBe(7);
    expect(fetch.mock.calls[0][1]?.method).toBe("HEAD");
  });

  it("reports a failed count instead of zero", async () => {
    mockSupabase(() => new Response(null, { status: 403 }));
    await expect(countCleanings("household", "2026-01", new AbortController().signal)).rejects.toBeDefined();
  });
});
