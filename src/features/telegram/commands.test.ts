import { describe, expect, it } from "vitest";
import commands from "./commands.json";
import { commandMessage, helpMessage, parseCommand } from "./commands";
import { digestMessage } from "./format";
import type { HouseholdState } from "./household-state";

const empty: HouseholdState = {
  today: "2027-01-03", balances: [], pending: [], shopping: [], cleaning: [], recurring: [],
  week: { expense_total: 0, expense_count: 0, cleaning_count: 0 },
};
const busy: HouseholdState = {
  ...empty,
  balances: [{ id: "1", name: "Ada", amount: 70000 }, { id: "2", name: "Berk", amount: -50000 }, { id: "3", name: "Can", amount: -20000 }],
  pending: [{ from_id: "2", to_id: "1", from: "Berk", to: "Ada", amount: 10000 }],
  shopping: ["Süt", "Ekmek <tam>"],
  cleaning: [{ area: "Banyo", name: "Can", date: "2027-01-01" }, { area: "Mutfak", name: "Ada", date: "2027-01-03" }, { area: "Salon", name: "Berk", date: "2027-01-09" }],
  recurring: [
    { description: "İnternet", amount: 40000, day: 3, waiting: true, due_today: true },
    { description: "Kira", amount: 900000, day: 15, waiting: false, due_today: false },
  ],
  week: { expense_total: 215000, expense_count: 8, cleaning_count: 4 },
};

describe("Telegram commands", () => {
  it("recognizes its own commands only", () => {
    expect(parseCommand("/borc", "HesaplasBot")).toBe("borc");
    expect(parseCommand("/Liste@hesaplasbot bugün", "HesaplasBot")).toBe("liste");
    for (const text of ["/borc@OtherBot", "/bilinmeyen", "borc", "bak /borc", "/borcum", undefined]) expect(parseCommand(text, "HesaplasBot")).toBeNull();
  });

  it("registers names that Telegram accepts and explains each in the help", () => {
    for (const { command, description } of commands) {
      expect(command).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(helpMessage()).toContain(`/${command}: ${description}`);
      expect(commandMessage(command, empty)).not.toBe("");
    }
  });

  it("lists open payments without what pending ones cover", () => {
    expect(commandMessage("borc", busy)).toBe(
      "<b>Kim kime ödeyecek?</b>\n• Berk → Ada: ₺400,00\n• Can → Ada: ₺200,00\nOnay bekleyen ödemeler:\n• Berk → Ada: ₺100,00");
    expect(commandMessage("borc", empty)).toContain("Kimsenin borcu yok.");
  });

  it("answers from the list, the rotas and the recurring expenses", () => {
    expect(commandMessage("liste", busy)).toBe("<b>Alınacaklar</b>\n• Süt\n• Ekmek &lt;tam&gt;");
    expect(commandMessage("temizlik", busy).split("\n").slice(1)).toEqual(["• Banyo: Can, 1 Oca 2027 (gecikti)", "• Mutfak: Ada, bugün", "• Salon: Berk, 9 Oca 2027"]);
    expect(commandMessage("giderler", busy).split("\n").slice(1)).toEqual(["• İnternet: ₺400,00, her ayın 3. günü (onay bekliyor)", "• Kira: ₺9.000,00, her ayın 15. günü"]);
  });
});

describe("morning message", () => {
  it("reminds only of what matters today and stays away without news", () => {
    expect(digestMessage(empty, false)).toBeNull();
    expect(digestMessage(busy, false)).toBe([
      "<b>Günaydın</b>", "<b>Alınacaklar</b>\n• Süt\n• Ekmek &lt;tam&gt;", "<b>Bugünkü temizlik</b>\n• Mutfak: Ada",
      "<b>Bugün günü gelen giderler</b>\n• İnternet: ₺400,00",
    ].join("\n\n"));
  });
  it("adds debts and the past week on Sunday, also when all is settled", () => {
    expect(digestMessage(empty, true)).toBe("<b>Haftalık özet</b>\n\n<b>Kim kime ödeyecek?</b>\nKimsenin borcu yok.\n\n<b>Son 7 gün</b>\nHarcama: ₺0,00 (0 kayıt)\nTemizlik: 0 kayıt");
    const text = digestMessage(busy, true)!;
    for (const part of ["Berk → Ada: ₺400,00", "Harcama: ₺2.150,00 (8 kayıt)", "Alınacaklar"]) expect(text).toContain(part);
  });
  it("stays within the Telegram limit for a very full household", () => {
    const long = "ü".repeat(80);
    const many = <T,>(row: (index: number) => T) => Array.from({ length: 100 }, (_, index) => row(index));
    const full: HouseholdState = {
      ...busy,
      balances: many((index) => ({ id: String(index), name: long, amount: index % 2 ? 100 : -100 })),
      pending: many((index) => ({ from_id: String(index), to_id: "x", from: long, to: long, amount: 1 })),
      shopping: many(() => long), cleaning: many(() => ({ area: long, name: long, date: empty.today })),
      recurring: many(() => ({ description: long + long, amount: 1, day: 1, waiting: true, due_today: true })),
    };
    expect(digestMessage(full, true)!.length).toBeLessThan(4096);
    for (const { command } of commands) expect(commandMessage(command, full).length).toBeLessThan(4096);
    expect(digestMessage(full, true)).toContain("tane daha");
  });
});
