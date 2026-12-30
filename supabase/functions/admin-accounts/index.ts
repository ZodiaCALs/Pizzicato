// admin-accounts: account management that needs the sign-in service's admin API.
//
// Only the owner, on the owner's registered device, may call this function.
// Actions (POST JSON):
//   { "action": "create", "username", "password", "display_name", "features": [...], "needs_lock" }
//   { "action": "change_username", "user_id", "username" }   also for the owner's own account
//   { "action": "reset_password", "user_id", "password" }
//   { "action": "delete", "user_id" }
//
// Everything else (name, features, lock, enable/disable, sign out) is done with the database functions
// owner_update_account, owner_set_lock, owner_set_active and owner_sign_out_user. The owner's own
// password is changed by the app, with the current one.
//
// Uses plain fetch, no npm packages, so it deploys as a single file.

// Must match public.login_domain() in the database and LOGIN_DOMAIN in the app.
const LOGIN_DOMAIN = "pizzicato.invalid";
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,31}$/;
const FEATURES = new Set(["rooms", "files", "location", "rentals", "meetings"]);

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
// The new API keys first (a project can turn the legacy keys off), then the legacy ones.
const PUBLIC_KEY = firstKey("SUPABASE_PUBLISHABLE_KEYS") || (Deno.env.get("SUPABASE_ANON_KEY") ?? "");
const SECRET_KEY = firstKey("SUPABASE_SECRET_KEYS") || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

function firstKey(name: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(name) ?? "{}") as Record<string, string>;
    return keys.default ?? Object.values(keys)[0] ?? "";
  } catch {
    return "";
  }
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

async function call(
  path: string,
  init: { method?: string; key: string; bearer: string; body?: unknown },
): Promise<{ status: number; data: any }> {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      apikey: init.key,
      Authorization: `Bearer ${init.bearer}`,
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

// Database function, called as the owner (so its own checks and audit apply).
async function ownerRpc(token: string, name: string, args: Record<string, unknown>) {
  const { status, data } = await call(`/rest/v1/rpc/${name}`, {
    method: "POST",
    key: PUBLIC_KEY,
    bearer: token,
    body: args,
  });
  if (status >= 300) {
    throw new HttpError(400, data?.message ?? "failed", data?.details ?? "The request failed.");
  }
  return data;
}

// Sign-in service admin API (needs the secret key).
async function authAdmin(path: string, method: string, body?: unknown) {
  return await call(`/auth/v1/admin${path}`, { method, key: SECRET_KEY, bearer: SECRET_KEY, body });
}

function requireString(value: unknown, code: string, message: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new HttpError(400, code, message);
  return value;
}

function checkUsername(value: unknown): string {
  const username = requireString(value, "invalid_username", "Enter a username.").trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) {
    throw new HttpError(
      400,
      "invalid_username",
      "Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore, starting with a letter or digit.",
    );
  }
  return username;
}

function checkPassword(value: unknown): string {
  const password = requireString(value, "invalid_password", "Enter a password.");
  if (password.length < 8 || password.length > 72) {
    throw new HttpError(400, "invalid_password", "Passwords are 8-72 characters.");
  }
  return password;
}

// Why the sign-in service did not take a username.
function usernameError(answer: { status: number; data: any }, message: string): HttpError {
  const reason = String(answer.data?.msg ?? answer.data?.message ?? "");
  // For a new account it says that the address is there already. For a change it passes on the database's error.
  if ((answer.status === 422 && /already|exists|registered/i.test(reason)) || answer.data?.code === "23505") {
    return new HttpError(409, "username_taken", "This username is already used.");
  }
  return new HttpError(400, "not_accepted", reason || message);
}

async function getMember(userId: string) {
  const { status, data } = await call(
    `/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,username,role`,
    { key: SECRET_KEY, bearer: SECRET_KEY },
  );
  const profile = status < 300 && Array.isArray(data) ? data[0] : null;
  if (!profile) throw new HttpError(404, "account_not_found", "This account does not exist.");
  if (profile.role !== "member") {
    throw new HttpError(400, "not_allowed", "The owner account cannot be changed here.");
  }
  return profile as { id: string; username: string; role: string };
}

async function audit(actorId: string, action: string, targetId: string | null, details: unknown) {
  await call("/rest/v1/audit_log", {
    method: "POST",
    key: SECRET_KEY,
    bearer: SECRET_KEY,
    body: { actor_id: actorId, action, target_id: targetId, details },
  });
}

async function handle(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (request.method !== "POST") throw new HttpError(405, "method_not_allowed", "Use POST.");
  if (!SUPABASE_URL || !PUBLIC_KEY || !SECRET_KEY) {
    throw new HttpError(500, "misconfigured", "The function is missing its Supabase keys.");
  }

  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new HttpError(401, "not_signed_in", "Please sign in.");

  // Who is calling? whoami also checks that this is the account's registered device.
  const me = await call("/rest/v1/rpc/whoami", { method: "POST", key: PUBLIC_KEY, bearer: token, body: {} });
  if (me.status >= 300 || me.data?.status !== "ok") {
    throw new HttpError(401, "not_signed_in", "Please sign in again.");
  }
  if (me.data.profile?.role !== "owner") {
    throw new HttpError(403, "not_allowed", "Only the owner can manage accounts.");
  }
  const ownerId: string = me.data.profile.id;

  let body: any;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "invalid_body", "Send a JSON body.");
  }

  switch (body?.action) {
    case "create": {
      const username = checkUsername(body.username);
      const password = checkPassword(body.password);
      const displayName = (typeof body.display_name === "string" && body.display_name.trim()) || username;
      if (displayName.length > 80) throw new HttpError(400, "invalid_name", "Names are 1-80 characters.");
      const features: string[] = Array.isArray(body.features)
        ? [...new Set(body.features.filter((f: unknown) => typeof f === "string" && FEATURES.has(f)))]
        : [];

      const created = await authAdmin("/users", "POST", {
        email: `${username}@${LOGIN_DOMAIN}`,
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      });
      if (created.status >= 300) throw usernameError(created, "The account could not be created.");
      const userId: string = created.data.id;
      await ownerRpc(token, "owner_update_account", {
        p_user_id: userId,
        p_display_name: displayName,
        p_features: features,
      });
      if (body.needs_lock === false) {
        await ownerRpc(token, "owner_set_lock", { p_user_id: userId, p_needs_lock: false });
      }
      await audit(ownerId, "account.create", userId, { username, features });
      return reply(200, { user_id: userId, username });
    }

    case "change_username": {
      const userId = requireString(body.user_id, "invalid_user", "Choose an account.");
      const username = checkUsername(body.username);
      if (userId !== ownerId) await getMember(userId);
      // The profile follows (see handle_changed_auth_email in the database). Nobody is signed out.
      const updated = await authAdmin(`/users/${encodeURIComponent(userId)}`, "PUT", {
        email: `${username}@${LOGIN_DOMAIN}`,
        email_confirm: true,
      });
      if (updated.status >= 300) throw usernameError(updated, "The username could not be changed.");
      await audit(ownerId, "account.change_username", userId, { username });
      return reply(200, { username });
    }

    case "reset_password": {
      const userId = requireString(body.user_id, "invalid_user", "Choose an account.");
      const password = checkPassword(body.password);
      await getMember(userId);
      const updated = await authAdmin(`/users/${encodeURIComponent(userId)}`, "PUT", { password });
      if (updated.status >= 300) {
        throw new HttpError(400, "reset_failed", "The password could not be changed.");
      }
      // The member must sign in again with the new password.
      await ownerRpc(token, "owner_sign_out_user", { p_user_id: userId });
      await audit(ownerId, "account.reset_password", userId, null);
      return reply(200, { ok: true });
    }

    case "delete": {
      const userId = requireString(body.user_id, "invalid_user", "Choose an account.");
      const member = await getMember(userId);
      await audit(ownerId, "account.delete", userId, { username: member.username });
      const deleted = await authAdmin(`/users/${encodeURIComponent(userId)}`, "DELETE");
      if (deleted.status >= 300) {
        throw new HttpError(400, "delete_failed", "The account could not be deleted.");
      }
      return reply(200, { ok: true });
    }

    default:
      throw new HttpError(400, "unknown_action", "Unknown action.");
  }
}

Deno.serve(async (request) => {
  try {
    return await handle(request);
  } catch (error) {
    if (error instanceof HttpError) {
      return reply(error.status, { error: error.code, message: error.message });
    }
    console.error(error);
    return reply(500, { error: "internal_error", message: "Something went wrong." });
  }
});
