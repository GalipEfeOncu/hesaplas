import { expect, test } from "vitest";
import { pushMessage, type PushKind } from "./message";

const job = { household_id: "ev 1", household_name: "Moda evi", actor_name: "Ada" };

test.each<[PushKind, string]>([
  ["expense_added", "/dashboard"], ["period_closed", "/settle"], ["payment_pending", "/dashboard"], ["payment_received", "/dashboard"],
  ["payment_confirmed", "/dashboard"], ["recurring_due", "/dashboard"], ["cleaning_turn", "/cleaning"], ["payment_reminder", "/settle"],
])("%s opens %s of its household", (kind, page) => {
  const message = pushMessage({ ...job, kind });
  expect(message.url).toBe(`${page}?household=ev%201`);
  expect(message.title).toBe("Moda evi");
  expect(message.body).not.toMatch(/\d|₺|undefined|null/);
});

test("the reminder does not name who sent it", () => {
  expect(pushMessage({ ...job, kind: "payment_reminder" }).body).not.toContain("Ada");
});

test("a former housemate without a name still makes a sentence", () => {
  expect(pushMessage({ ...job, actor_name: null, kind: "period_closed" }).body).toBe("Ev arkadaşın dönemi kapattı.");
});
