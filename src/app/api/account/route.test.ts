import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { DELETE } from "./route";

const { getUser, rpc, deleteUser, createAdminClient } = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/features/household/errors", () => import("../../../features/household/errors"));

function deletion(origin: string | null = "https://hesaplas.test") {
  return new Request("https://hesaplas.test/api/account?user_id=victim", {
    method: "DELETE",
    headers: origin ? { origin } : {},
    body: JSON.stringify({ p_user_id: "victim", userId: "victim" }),
  });
}

describe("account deletion", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    createAdminClient.mockReturnValue({ rpc, auth: { admin: { deleteUser } } });
    getUser.mockResolvedValue({ data: { user: { id: "signed-in" } }, error: null });
    rpc.mockResolvedValue({ data: null, error: null });
    deleteUser.mockResolvedValue({ data: {}, error: null });
  });

  it.each(["https://other.test", null])("rejects a request from origin %s before reading the session", async (origin) => {
    const response = await DELETE(deletion(origin));
    expect(response.status).toBe(403);
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("requires a verified session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("Auth session missing!") });
    expect((await DELETE(deletion())).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("does not report a signed-out session when the auth service is unreachable", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("fetch failed", 0) });
    expect((await DELETE(deletion())).status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("explains that an active member must leave first", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Leave all households before deleting the account" } });
    const response = await DELETE(deletion());
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Hesabını silmeden önce bütün evlerden ayrılmalısın." });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("asks a guest with a former membership to link Google first", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "A Google account is required to change household data" } });
    const response = await DELETE(deletion());
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("Google hesabını bağla");
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("prepares and then deletes only the signed-in account", async () => {
    const response = await DELETE(deletion());
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("prepare_account_deletion", { p_user_id: "signed-in" });
    expect(deleteUser).toHaveBeenCalledExactlyOnceWith("signed-in");
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0]);
  });

  it("stops when the preparation fails, without exposing the database error", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal detail" } });
    const response = await DELETE(deletion());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("internal detail");
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("reports an unfinished deletion that can be repeated", async () => {
    deleteUser.mockResolvedValueOnce({ data: null, error: new Error("Database error deleting user") });
    const failed = await DELETE(deletion());
    expect(failed.status).toBe(502);
    expect((await failed.json()).error).toContain("tekrar dene");
    expect((await DELETE(deletion())).status).toBe(200);
  });

  it("is unavailable without the service key", async () => {
    createAdminClient.mockReturnValue(null);
    expect((await DELETE(deletion())).status).toBe(503);
  });
});
