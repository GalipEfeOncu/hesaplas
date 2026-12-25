export type PushKind = "expense_added" | "period_closed" | "payment_pending" | "payment_received" | "payment_confirmed"
  | "recurring_due" | "cleaning_turn" | "payment_reminder";

export type PushMessage = { title: string; body: string; url: string; tag: string };

type PushJob = { kind: PushKind; household_id: string; household_name: string; actor_name: string | null };

/** Others can read a lock screen, so no text mentions an amount, a description or a note. */
export function pushMessage({ kind, household_id, household_name, actor_name }: PushJob): PushMessage {
  const actor = actor_name ?? "Ev arkadaşın";
  const [page, body] = ({
    expense_added: ["/dashboard", `${actor} seni ilgilendiren bir harcama ekledi.`],
    period_closed: ["/settle", `${actor} dönemi kapattı.`],
    payment_pending: ["/dashboard", `${actor} sana yapılan bir ödemeyi kaydetti. Parayı aldıysan onaylayabilirsin.`],
    payment_received: ["/dashboard", `${actor} sana yapılan bir ödemeyi kaydetti.`],
    payment_confirmed: ["/dashboard", `${actor} gönderdiğin ödemeyi onayladı.`],
    recurring_due: ["/dashboard", "Günü gelen bir tekrarlayan gider onay bekliyor."],
    cleaning_turn: ["/cleaning", "Temizlik sırası sende."],
    payment_reminder: ["/settle", "Küçük bir hatırlatma: ev hesabında açık bir ödemen var. Uygun olduğunda bakabilirsin."],
  } satisfies Record<PushKind, [string, string]>)[kind];
  return { title: household_name, body, url: `${page}?household=${encodeURIComponent(household_id)}`, tag: `${kind}:${household_id}` };
}
