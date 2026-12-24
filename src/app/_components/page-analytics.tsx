"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/** Invite links carry their code after `#`, which must not reach the analytics records. */
function dropFragment(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: event.url.split("#")[0] };
}

export default function PageAnalytics() {
  return <Analytics beforeSend={dropFragment} />;
}
