import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { householdErrorMessage } from "@/features/household/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return problem("İstek doğrulanamadı.", 403);
  const admin = createAdminClient();
  if (!admin) return problem("Hesap silme şu anda kullanılamıyor. Daha sonra tekrar dene.", 503);
  try {
    // The account to delete comes only from the verified session, never from the request.
    const { data: { user }, error: sessionError } = await (await createClient()).auth.getUser();
    if (isAuthRetryableFetchError(sessionError)) throw sessionError;
    if (!user) return problem("Oturumun sona ermiş. Yeniden giriş yapmalısın.", 401);

    const { error: prepareError } = await admin.rpc("prepare_account_deletion", { p_user_id: user.id });
    if (prepareError) {
      if (/Leave all households|Owner must transfer/.test(prepareError.message)) return problem(householdErrorMessage(prepareError, ""), 409);
      // A guest account cannot change the former memberships that the preparation has to anonymize.
      if (prepareError.message.includes("Google account is required")) {
        return problem("Eski ev üyeliğin yüzünden misafir hesabın silinemiyor. Önce Google hesabını bağla, sonra tekrar dene.", 409);
      }
      return problem("Hesabın silinemedi. Biraz sonra tekrar dene.", 503);
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      return problem("Hesabını silme işlemi yarıda kaldı ve giriş hesabın hâlâ açık. Silmeyi tamamlamak için tekrar dene.", 502);
    }
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return problem("Hesap hizmetine ulaşılamadı. Biraz sonra tekrar dene.", 503);
  }
}

function problem(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
