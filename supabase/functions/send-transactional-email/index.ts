import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function plainTextToHtml(value: string): string {
  return value.split(/\r?\n\r?\n/)
    .map((paragraph) => `<p style="margin:0 0 16px">${escapeHtml(paragraph).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const allowedOrigins = new Set([
    "https://autamedica.com",
    "https://www.autamedica.com",
    "https://doctor.autamedica.com",
  ]);
  if (origin && !allowedOrigins.has(origin)) return json(403, { error: "Origin not allowed" });

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        ...corsHeaders,
        "Access-Control-Allow-Origin": origin ?? "https://www.autamedica.com",
      },
    });
  }
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return json(401, { error: "Missing bearer token" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const brevoKey = Deno.env.get("BREVO_API_KEY");
  if (!supabaseUrl || !serviceRoleKey || !brevoKey) {
    console.error("[send-transactional-email] Required server credential missing");
    return json(503, { error: "Email service is not configured" });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return json(401, { error: "Invalid or expired session" });

  const metadataRole = authData.user.app_metadata?.role;
  const metadataAdmin = metadataRole === "admin" || metadataRole === "platform_admin";

  // Keep the Edge Function authorization aligned with apps/web/src/lib/admin/auth.ts.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  const { data: adminRoles } = await supabase
    .from("user_roles")
    .select("role, expires_at")
    .eq("profile_id", authData.user.id)
    .in("role", ["admin", "platform_admin"]);

  const profileAdmin = profile?.role === "admin" || profile?.role === "platform_admin";
  const databaseRoleAdmin = adminRoles?.some((role) =>
    !role.expires_at || new Date(role.expires_at).getTime() > Date.now()
  ) ?? false;
  const roleValid = metadataAdmin || profileAdmin || databaseRoleAdmin;
  if (!roleValid) return json(403, { error: "Admin role required" });

  const caller = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const proof = await caller.rpc("mfa_verified_session");
  if (proof.error || !proof.data || metadataRole === "farmalink_auditor") {
    return json(403, { code: "MFA_REQUIRED", verificationUrl: "/auth/2fa" });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const to = typeof body.to === "string" ? body.to.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const toName = typeof body.toName === "string" ? body.toName.trim().slice(0, 120) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json(400, { error: "Valid recipient email required" });
  if (!subject || subject.length > 180) return json(400, { error: "Subject must contain 1 to 180 characters" });
  if (!message || message.length > 12000) return json(400, { error: "Message must contain 1 to 12000 characters" });

  const payload = {
    sender: { name: "AutaMedica", email: "contacto@autamedica.com" },
    replyTo: { name: "AutaMedica", email: "contacto@autamedica.com" },
    to: [{ email: to, ...(toName ? { name: toName } : {}) }],
    subject,
    textContent: message,
    htmlContent: `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#202124;line-height:1.6"><div style="max-width:600px;margin:0 auto;padding:24px">${plainTextToHtml(message)}<p style="margin-top:28px">Saludos,<br><strong>Equipo AutaMedica</strong></p></div></body></html>`,
  };

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("[send-transactional-email] Brevo rejected request", { status: response.status });
      return json(502, { error: "Brevo rejected the email request", providerStatus: response.status });
    }

    const providerMessageId = typeof result.messageId === "string" ? result.messageId : null;
    const { error: auditError } = await supabase.from("email_events_log").insert({
      email: to,
      event_type: "sent",
      provider: "brevo",
      provider_message_id: providerMessageId,
      subject,
      metadata: { source: "admin_panel" },
    });
    if (auditError) {
      console.error("[send-transactional-email] Accepted by provider; audit insert failed", {
        code: auditError.code ?? "unknown",
      });
    }
    console.info("[send-transactional-email] accepted by Brevo", {
      actor: authData.user.id,
      providerMessageId,
      auditLogged: !auditError,
    });
    return json(200, {
      success: true,
      provider: "brevo",
      messageId: providerMessageId,
      auditLogged: !auditError,
    });
  } catch {
    console.error("[send-transactional-email] Provider request failed");
    return json(502, { error: "Could not reach Brevo" });
  }
});