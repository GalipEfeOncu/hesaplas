import { expect, test } from "vitest";
import { isPushEndpoint } from "./endpoint";

test.each([
  "https://fcm.googleapis.com/fcm/send/a:b_c-d",
  "https://updates.push.services.mozilla.com/wpush/v2/gAAA=",
  "https://web.push.apple.com/QF-a_b",
  "https://wns2-par02p.notify.windows.com/w/?token=BQY%3d%3d",
])("accepts the push service at %s", (endpoint) => {
  expect(isPushEndpoint(endpoint)).toBe(true);
});

test.each([
  "", "fcm.googleapis.com/a", "http://fcm.googleapis.com/a", "https://fcm.googleapis.com:8443/a",
  "https://fcm.googleapis.com@example.com/a", "https://a:b@fcm.googleapis.com/a", "https://fcm.googleapis.com.example.com/a",
  "https://example.com/fcm.googleapis.com", "https://evilnotify.windows.com/a",
  "https://localhost/a", "https://169.254.169.254/a",
])("rejects %s", (endpoint) => {
  expect(isPushEndpoint(endpoint)).toBe(false);
});
