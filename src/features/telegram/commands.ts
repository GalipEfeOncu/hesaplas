import { formatCurrency } from "../household/calculations";
import commands from "./commands.json";
import { bulletList, debtSection, escapeHtml, formatDate, shoppingSection, title, weekSection } from "./format";
import type { HouseholdState } from "./household-state";

/** The command's name, or null for other messages and for commands meant for another bot. */
export function parseCommand(text: unknown, botUsername: string | undefined) {
  const match = typeof text === "string" && /^\/([a-z]+)(?:@(\w+))?(?:\s|$)/i.exec(text);
  if (!match || (match[2] && match[2].toLowerCase() !== botUsername?.toLowerCase())) return null;
  const name = match[1].toLowerCase();
  return commands.some(({ command }) => command === name) ? name : null;
}

export const helpMessage = () => [
  title("Hesaplaş komutları"),
  commands.map(({ command, description }) => "/" + command + ": " + escapeHtml(description)).join("\n"),
  "Komutlar yalnızca bilgi gösterir, kayıt eklemez. Yeni kayıtlar bu gruba kendiliğinden yazılır. Her sabah 09.00’da varsa hatırlatmalar, pazar günü haftalık özet gelir.",
].join("\n\n");

export function commandMessage(command: string, state: HouseholdState) {
  switch (command) {
    case "borc":
      return debtSection(state);
    case "liste":
      return shoppingSection(state.shopping);
    case "temizlik":
      return title("Temizlik sırası") + "\n" + (state.cleaning.length
        ? bulletList(state.cleaning.map(({ area, name, date }) => area + ": " + name + ", "
          + (date === state.today ? "bugün" : formatDate(date) + (date < state.today ? " (gecikti)" : ""))), { maxLength: 3000 })
        : "Etkin bir temizlik sırası yok.");
    case "giderler":
      return title("Tekrarlayan giderler") + "\n" + (state.recurring.length
        ? bulletList(state.recurring.map(({ description, amount, day, waiting }) => description + ": " + formatCurrency(amount)
          + ", her ayın " + day + ". günü" + (waiting ? " (onay bekliyor)" : "")), { maxLength: 3000 })
        : "Etkin bir tekrarlayan gider yok.");
    case "ozet":
      return [title("Özet"), debtSection(state), weekSection(state), shoppingSection(state.shopping)].join("\n\n");
    default:
      return helpMessage();
  }
}
