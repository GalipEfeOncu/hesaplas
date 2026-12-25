import { pushMessage, type PushKind } from "@/features/push/message";
import { configurePush, sendPush, type PushDevice } from "@/features/push/server";
import { retryDelay } from "@/features/telegram/delivery";
import { secretMatches } from "@/features/telegram/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

type Job = PushDevice & {
  job_id: number; lease_id: string; attempt: number; subscription_id: string;
  kind: PushKind; household_id: string; household_name: string; actor_name: string | null;
};
type Database = NonNullable<ReturnType<typeof createAdminClient>>;

export async function POST(request: Request) {
  const secret = process.env.PUSH_DISPATCH_SECRET;
  if (!secret || !secretMatches(request.headers.get("authorization"), "Bearer " + secret)) return new Response(null, { status: 403 });
  const deadline = Date.now() + 40_000;
  let sent = 0;
  try {
    const db = createAdminClient();
    // Without settings the messages stay in the queue instead of using up attempts.
    if (!db || !configurePush()) return Response.json({ error: "not_configured" }, { status: 503 });
    while (Date.now() < deadline) {
      const { data: jobs } = await db.rpc("claim_push_messages").throwOnError();
      if (!jobs?.length) break;
      const results = await Promise.all((jobs as Job[]).map((job) => deliver(db, job)));
      sent += results.filter(Boolean).length;
    }
    return Response.json({ sent });
  } catch {
    return Response.json({ error: "dispatch_failed" }, { status: 503 });
  }
}

async function deliver(db: Database, job: Job) {
  const result = await sendPush(job, pushMessage(job));
  if (result.outcome === "device_gone") {
    // Takes its other queued messages along.
    await db.from("push_subscriptions").delete().eq("id", job.subscription_id).eq("endpoint", job.endpoint).throwOnError();
  } else if (result.outcome === "retry") {
    const seconds = retryDelay(job.attempt, result.status === 401 ? 403 : result.status, result.retryAfter);
    await db.from("push_outbox").update({ lease: null, available_at: new Date(Date.now() + seconds * 1000).toISOString() })
      .eq("id", job.job_id).eq("lease", job.lease_id).throwOnError();
  } else {
    await db.from("push_outbox").delete().eq("id", job.job_id).eq("lease", job.lease_id).throwOnError();
  }
  return result.outcome === "sent";
}
