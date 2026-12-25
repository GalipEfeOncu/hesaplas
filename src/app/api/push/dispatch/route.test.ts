import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { claim, change, createAdminClient, configurePush, sendPush } = vi.hoisted(() => ({
  claim: vi.fn(), change: vi.fn(), createAdminClient: vi.fn(), configurePush: vi.fn(), sendPush: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/features/push/server", () => ({ configurePush, sendPush }));
vi.mock("@/features/push/message", () => import("../../../../features/push/message"));
vi.mock("@/features/telegram/delivery", () => import("../../../../features/telegram/delivery"));
vi.mock("@/features/telegram/server", () => import("../../../../features/telegram/server"));

/** Records each write as "action table filters". */
function table(name: string) {
  const write = (action: string) => (values?: { available_at: string }) => {
    const filters: string[] = [];
    const query = {
      eq(column: string, value: unknown) { filters.push(`${column}=${value}`); return query; },
      async throwOnError() {
        const wait = values ? ` +${Math.round((Date.parse(values.available_at) - Date.now()) / 1000)}s` : "";
        change(`${action} ${name} ${filters.join(" ")}${wait}`);
      },
    };
    return query;
  };
  return { delete: write("delete"), update: write("update") };
}

const job = (id: number) => ({
  job_id: id, lease_id: `lease${id}`, attempt: 1, subscription_id: `device${id}`, endpoint: `https://fcm.googleapis.com/${id}`,
  p256dh: "", auth: "", kind: "cleaning_turn", household_id: "ev", household_name: "Moda evi", actor_name: null,
});
const dispatch = (authorization = "Bearer dogru") => POST(new Request("https://hesaplas.test/api/push/dispatch", { method: "POST", headers: { authorization } }));

describe("push dispatch", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("PUSH_DISPATCH_SECRET", "dogru");
    configurePush.mockReturnValue(true);
    createAdminClient.mockReturnValue({ rpc: () => ({ throwOnError: claim }), from: table });
    claim.mockResolvedValue({ data: [] });
  });

  it("needs its own secret", async () => {
    expect((await dispatch("Bearer yanlis")).status).toBe(403);
    vi.stubEnv("PUSH_DISPATCH_SECRET", "");
    vi.stubEnv("TELEGRAM_DISPATCH_SECRET", "dogru");
    expect((await dispatch()).status).toBe(403);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("claims nothing until the settings are complete", async () => {
    configurePush.mockReturnValue(false);
    expect((await dispatch()).status).toBe(503);
    expect(claim).not.toHaveBeenCalled();
  });

  it("finishes sent and rejected messages, removes lost devices and delays the rest", async () => {
    claim.mockResolvedValueOnce({ data: [1, 2, 3, 4, 5].map(job) });
    sendPush.mockImplementation(async ({ job_id }) => [
      { outcome: "sent" }, { outcome: "rejected" }, { outcome: "device_gone" }, { outcome: "retry" }, { outcome: "retry", status: 429, retryAfter: 90 },
    ][job_id - 1]);

    const response = await dispatch();
    expect(await response.json()).toEqual({ sent: 1 });
    expect(change.mock.calls.flat()).toEqual([
      "delete push_outbox id=1 lease=lease1",
      "delete push_outbox id=2 lease=lease2",
      "delete push_subscriptions id=device3 endpoint=https://fcm.googleapis.com/3",
      "update push_outbox id=4 lease=lease4 +5s",
      "update push_outbox id=5 lease=lease5 +90s",
    ]);
  });

  it("reports a database failure without details", async () => {
    claim.mockRejectedValue(new Error("secret detail"));
    const response = await dispatch();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "dispatch_failed" });
  });
});
