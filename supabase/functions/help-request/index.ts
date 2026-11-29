// smartPOA: public "Request an invitation" and sign-in help form. No sign-in needed. Writes to the owner's
// help inbox only; it never creates accounts or reveals whether an email has an account.
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = (Deno.env.get("SMARTPOA_ALLOWED_ORIGINS") ?? "https://smartpoa.flitelinetech.com,https://flas-tech.github.io,http://localhost:8080,http://127.0.0.1:8080").split(",");
function cors(origin: string | null) {
  const o = origin && ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Content-Type": "application/json" };
}
const j = (b: unknown, s: number, h: Record<string, string>) => new Response(JSON.stringify(b), { status: s, headers: h });
const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const KINDS = ["access", "demo", "password", "two_factor", "other"];
const ROLES: Record<string, string> = { dpe: "Designated pilot examiner", school: "Flight school", department: "Flight department", other: "Other" };

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return j({ error: "method" }, 405, h);
  const origin = req.headers.get("origin");
  if (!origin || !ALLOWED.includes(origin)) return j({ error: "not allowed" }, 403, h);
  let b: any;
  try { b = await req.json(); } catch { return j({ error: "bad request" }, 400, h); }
  if (clip(b.website, 200)) return j({ ok: true }, 200, h); // form trap for automated posts
  const kind = KINDS.includes(b.kind) ? b.kind : "other";
  const email = clip(b.email, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return j({ error: "Enter a valid email address." }, 400, h);
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ipHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("spoa|" + ip)))).map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("help_requests").select("id", { count: "exact", head: true }).or(`ip_hash.eq.${ipHash},email.eq.${email}`).gte("created_at", since);
  if ((count ?? 0) >= 4) return j({ error: "Too many requests. Try again in an hour." }, 429, h);
  const { error } = await admin.from("help_requests").insert({ kind, email, name: clip(b.name, 120) || null, role: ROLES[b.role] ?? null,
    organization: clip(b.organization, 160) || null, message: clip(b.message, 2000) || null, ip_hash: ipHash });
  if (error) return j({ error: "Could not send the request. Try again later." }, 500, h);
  return j({ ok: true }, 200, h);
});
