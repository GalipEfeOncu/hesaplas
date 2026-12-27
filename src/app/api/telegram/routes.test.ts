import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));
vi.mock("@/features/telegram/commands", () => import("../../../features/telegram/commands"));
vi.mock("@/features/telegram/delivery", () => import("../../../features/telegram/delivery"));
vi.mock("@/features/telegram/format", () => import("../../../features/telegram/format"));
vi.mock("@/features/telegram/server", () => import("../../../features/telegram/server"));

const state = {
  today: "2027-01-03", balances: [], pending: [], shopping: ["Süt"], cleaning: [], recurring: [],
  week: { expense_total: 0, expense_count: 0, cleaning_count: 0 },
};
let group: { household_id: string } | null;
let jobs: object[];
const rpc = vi.fn();
const deleted = vi.fn();
const fetchMock = vi.fn();

/** Every filter returns the same query, which resolves to the given row. */
function query(data: unknown, onDelete = false) {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "lt", "gt", "is", "maybeSingle", "update"]) chain[name] = () => chain;
  chain.throwOnError = async () => { if (onDelete) deleted(); return { data }; };
  return chain;
}

vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "hook");
vi.stubEnv("TELEGRAM_DISPATCH_SECRET", "dispatch");
vi.stubEnv("TELEGRAM_BOT_USERNAME", "HesaplasBot");
vi.stubEnv("TELEGRAM_BOT_TOKEN", "1:token");
vi.stubEnv("TELEGRAM_APP_URL", "https://example.com");
vi.stubGlobal("fetch", fetchMock);
const webhook = (await import("./webhook/route")).POST;
const dispatch = (await import("./dispatch/route")).POST;

const sent = () => fetchMock.mock.calls.map(([url, init]) => ({ method: String(url).split("/").pop(), ...JSON.parse(init.body) }));
const say = (text: string, secret = "hook") => webhook(new Request("https://example.com", {
  method: "POST", headers: { "x-telegram-bot-api-secret-token": secret },
  body: JSON.stringify({ message: { message_id: 7, text, chat: { id: -100, type: "group" } } }),
}));
const run = () => dispatch(new Request("https://example.com", { method: "POST", headers: { authorization: "Bearer dispatch" } }));
const digest = (day: string, weekly: boolean) => ({ job_id: 1, lease_id: "l", attempt: 1, group_id: "g", chat_id: "-100", household_id: "home", kind: "daily_digest", details: { day, weekly } });

beforeEach(() => {
  vi.clearAllMocks();
  group = { household_id: "home" };
  jobs = [];
  fetchMock.mockImplementation(async () => Response.json({ ok: true, result: {} }));
  rpc.mockImplementation((name: string) => query(name === "telegram_household_state" ? state : jobs.shift() ?? null));
  createAdminClient.mockReturnValue({
    rpc, from: (table: string) => ({ ...query(group), delete: () => query(null, table === "telegram_outbox") }),
  });
});

describe("Telegram webhook commands", () => {
  it("answers with the household of the group, as a reply", async () => {
    expect((await say("/liste@HesaplasBot")).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("telegram_household_state", { p_household_id: "home" });
    expect(sent()).toMatchObject([{ method: "sendMessage", chat_id: "-100", parse_mode: "HTML", text: "<b>Alınacaklar</b>\n• Süt", reply_parameters: { message_id: 7 } }]);
  });
  it("reveals nothing in a group without a household and ignores other messages", async () => {
    group = null;
    await say("/borc");
    expect(rpc).not.toHaveBeenCalled();
    expect(sent()[0].text).toContain("bir eve bağlı değil");
    fetchMock.mockClear();
    await say("merhaba");
    await say("/borc@OtherBot");
    expect((await say("/borc", "wrong")).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not make Telegram repeat a command whose answer failed", async () => {
    fetchMock.mockImplementation(async () => Response.json({ ok: false, error_code: 429 }));
    expect((await say("/help")).status).toBe(200);
  });
});

describe("Telegram morning message", () => {
  it("reads the household when it sends, with the week that ended yesterday", async () => {
    jobs = [digest("2027-01-03", true)];
    expect(await (await run()).json()).toEqual({ sent: 1 });
    expect(rpc).toHaveBeenCalledWith("telegram_household_state", { p_household_id: "home", p_week_end: "2027-01-02" });
    expect(sent()[0].text).toContain("<b>Haftalık özet</b>");
    expect(deleted).toHaveBeenCalledOnce();
  });
  it("drops an outdated message and one without news", async () => {
    jobs = [digest("2027-01-02", false)];
    expect(await (await run()).json()).toEqual({ sent: 0 });
    state.shopping = [];
    jobs = [digest("2027-01-03", false)];
    expect(await (await run()).json()).toEqual({ sent: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(deleted).toHaveBeenCalledTimes(2);
  });
});
