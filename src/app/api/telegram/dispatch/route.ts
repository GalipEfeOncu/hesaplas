import { secretMatches, telegram, telegramDb, TelegramError } from "@/features/telegram/server";
import { isSilent, notificationMessage, openButton, retryDelay } from "@/features/telegram/delivery";
import { digestMessage } from "@/features/telegram/format";
import type { HouseholdState } from "@/features/telegram/household-state";

export const maxDuration = 60;

/** Null when there is nothing to send. */
async function digestText(db: ReturnType<typeof telegramDb>, household: string, { day, weekly }: { day: string; weekly: boolean }) {
  // The seven days before this morning, so every day lands in exactly one weekly message.
  const weekEnd = new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
  const { data } = await db.rpc("telegram_household_state", { p_household_id: household, p_week_end: weekEnd }).throwOnError();
  const state = data as HouseholdState;
  // A morning message that could not be sent that day is out of date.
  return state.today === day ? digestMessage(state, weekly) : null;
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_DISPATCH_SECRET;
  if (!secret || !secretMatches(request.headers.get("authorization"), "Bearer " + secret)) return new Response(null, { status: 403 });
  const db = telegramDb();
  const deadline = Date.now() + 40_000;
  let sent = 0;
  try {
    await db.from("telegram_groups").delete().eq("active", false).lt("expires_at", new Date().toISOString()).throwOnError();
    for (let count = 0; count < 12 && Date.now() < deadline; count++) {
      const { data: job } = await db.rpc("claim_telegram_message").maybeSingle<{
        details: unknown;
        job_id: number; lease_id: string; attempt: number; group_id: string; chat_id: string; household_id: string; kind: string;
      }>().throwOnError();
      if (!job) break;
      try {
        const text = job.kind === "daily_digest"
          ? await digestText(db, job.household_id, job.details as { day: string; weekly: boolean })
          : notificationMessage(job.kind, job.details);
        if (text) {
          await telegram("sendMessage", { chat_id: job.chat_id, text, parse_mode: "HTML", link_preview_options: { is_disabled: true },
            disable_notification: isSilent(job.kind), reply_markup: openButton(job.kind, job.household_id, process.env.TELEGRAM_APP_URL) });
          sent++;
        }
      } catch (error) {
        const api = error instanceof TelegramError ? error : null;
        if (api?.migrateTo) {
          await db.from("telegram_groups").update({ chat_id: String(api.migrateTo) })
            .eq("id", job.group_id).eq("chat_id", job.chat_id).throwOnError();
        }
        const permanent = !api?.migrateTo && (api?.status === 403 || api?.status === 400);
        const delay = retryDelay(job.attempt, api?.migrateTo ? undefined : api?.status, api?.retryAfter);
        await db.from("telegram_outbox").update({ failed: permanent || job.attempt >= 12,
          lease: null, available_at: new Date(Date.now() + delay * 1000).toISOString() })
          .eq("id", job.job_id).eq("lease", job.lease_id).throwOnError();
        if (api?.status === 429) break;
        continue;
      }
      await db.from("telegram_outbox").delete().eq("id", job.job_id).eq("lease", job.lease_id).throwOnError();
    }
    return Response.json({ sent });
  } catch {
    return Response.json({ error: "dispatch_failed" }, { status: 503 });
  }
}
