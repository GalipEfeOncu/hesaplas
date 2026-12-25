const PUSH_HOST = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;

/** Mirrors is_push_endpoint in the database. A browser supplies the address and the server posts to it. */
export function isPushEndpoint(value: string) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.port && !url.username && !url.password && PUSH_HOST.test(url.hostname);
}
