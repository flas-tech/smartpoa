// smartPOA: owner-run account recovery. The platform owner (with MFA) can create a one-time password reset link
// for a member, or remove a lost authenticator so the member sets up a new one at the next sign-in.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = (Deno.env.get("SMARTPOA_ALLOWED_ORIGINS") ?? "https://smartpoa.flitelinetech.com,https://flas-tech.github.io,http://localhost:8080,http://127.0.0.1:8080").split(",");
function cors(origin: string | null) {
  const o = origin && ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Content-Type": "application/json" };
}
const j = (b: unknown, s: number, h: Record<string, string>) => new Response(JSON.stringify(b), { status: s, headers: h });
const APP = Deno.env.get("SMARTPOA_APP_URL") ?? "https://smartpoa.flitelinetech.com/app/";

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return j({ error: "method" }, 405, h);
  const auth = req.headers.get("authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL")!;
  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: isOwner, error: oErr } = await user.rpc("is_platform_owner");
  if (oErr || isOwner !== true) return j({ error: "Platform owner with a verified authenticator session required" }, 403, h);
  let b: any;
  try { b = await req.json(); } catch { return j({ error: "bad request" }, 400, h); }
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return j({ error: "Enter the member's email address." }, 400, h);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: uid } = await admin.rpc("user_id_by_email", { p_email: email });
  if (!uid) return j({ error: "No smartPOA account uses that email." }, 404, h);
  const me = (await user.auth.getUser()).data.user?.id ?? null;
  if (b.action === "reset_link") {
    const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: APP + "?reset=1" } });
    if (error || !data?.properties?.action_link) return j({ error: "Could not create a reset link." }, 500, h);
    await admin.rpc("audit_write_owner", { p_actor: me, p_action: "reset_link", p_entity: "auth.users", p_id: uid, p_detail: {} });
    return j({ link: data.properties.action_link, note: "Single use. Send it to the member directly; it expires in one hour." }, 200, h);
  }
  if (b.action === "reset_mfa") {
    const { data: f, error } = await admin.auth.admin.mfa.listFactors({ userId: uid });
    if (error) return j({ error: "Could not read the member's authenticators." }, 500, h);
    let n = 0;
    for (const x of f?.factors ?? []) { const r = await admin.auth.admin.mfa.deleteFactor({ userId: uid, id: x.id }); if (!r.error) n++; }
    await admin.rpc("audit_write_owner", { p_actor: me, p_action: "reset_mfa", p_entity: "auth.users", p_id: uid, p_detail: { removed: n } });
    return j({ removed: n, note: "The member sets up a new authenticator at the next sign-in." }, 200, h);
  }
  return j({ error: "unknown action" }, 400, h);
});
