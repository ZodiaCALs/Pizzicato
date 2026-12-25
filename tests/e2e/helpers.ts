// Helpers for end-to-end tests against the local Supabase stack (npm run db:start).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Status = { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };

function localStatus(): Status {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY) {
    return {
      API_URL: process.env.SUPABASE_URL,
      PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
      SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    };
  }
  const out = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  return JSON.parse(out.slice(out.indexOf("{")));
}

const status = localStatus();
export const API_URL = status.API_URL;
export const PUBLIC_KEY = status.PUBLISHABLE_KEY;
export const LOGIN_DOMAIN = "pizzicato.invalid";

const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

// Service-role client: bypasses all security; used only to set up and inspect.
export const admin = createClient(API_URL, status.SECRET_KEY, noSession);

export function anonClient(): SupabaseClient {
  return createClient(API_URL, PUBLIC_KEY, noSession);
}

export type Device = {
  client: SupabaseClient;
  token: string;
  deviceId: string;
  userId: string;
};

export function emailFor(username: string): string {
  return `${username}@${LOGIN_DOMAIN}`;
}

// Sign in like the app does: password sign-in, then register this device.
export async function signIn(
  username: string,
  password: string,
  register = true,
  timezone = "America/New_York",
): Promise<Device> {
  const client = anonClient();
  const { data, error } = await client.auth.signInWithPassword({ email: emailFor(username), password });
  if (error) throw new Error(`sign in ${username}: ${error.message}`);
  const deviceId = randomUUID();
  if (register) {
    const { error: regError } = await client.rpc("register_device", {
      p_device_id: deviceId,
      p_device_name: `Test phone ${deviceId.slice(0, 4)}`,
      p_timezone: timezone,
    });
    if (regError) throw new Error(`register ${username}: ${regError.message}`);
  }
  return { client, token: data.session!.access_token, deviceId, userId: data.user!.id };
}

// Call a database function and return its data, or throw with the error code.
export async function rpc<T = any>(device: Device, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await device.client.rpc(name, args);
  if (error) {
    const err = new Error(`${name}: ${error.message} (${error.details ?? ""})`) as Error & { code: string };
    err.code = error.message;
    throw err;
  }
  return data as T;
}

// The error code (exception message) a call fails with, or null when it succeeds.
export async function rpcError(device: Device, name: string, args: Record<string, unknown> = {}): Promise<string | null> {
  const { error } = await device.client.rpc(name, args);
  return error ? error.message : null;
}

export async function accountsFunction(device: Device, body: Record<string, unknown>) {
  const response = await fetch(`${API_URL}/functions/v1/admin-accounts`, {
    method: "POST",
    headers: {
      apikey: PUBLIC_KEY,
      Authorization: `Bearer ${device.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as any };
}

// After `supabase db reset` the services restart; wait until they answer.
export async function waitForStack(timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const checks = [
    () => fetch(`${API_URL}/auth/v1/health`, { headers: { apikey: PUBLIC_KEY } }),
    () => fetch(`${API_URL}/rest/v1/`, { headers: { apikey: PUBLIC_KEY } }),
    () => fetch(`${API_URL}/functions/v1/admin-accounts`, { method: "OPTIONS", headers: { apikey: PUBLIC_KEY } }),
  ];
  for (const check of checks) {
    for (;;) {
      try {
        const response = await check();
        if (response.ok) break;
      } catch {
        // not up yet
      }
      if (Date.now() > deadline) throw new Error("Supabase did not become ready; run npm run db:start");
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

export function inHours(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

const CLOCK = { hourCycle: "h23", weekday: "short", year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" } as const;

// What a clock in a time zone shows: { day: "Fri 25 Dec", time: "23:00", iso: "2026-12-25T23:00" }.
// The day of another year is "Fri 1 Jan 2027", as in the app.
export function clock(when: string | Date, timeZone: string): { day: string; time: string; iso: string } {
  const at = new Date(when);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { ...CLOCK, timeZone }).formatToParts(at).map((p) => [p.type, p.value]),
  );
  const month = new Intl.DateTimeFormat("en-US", { month: "2-digit", timeZone }).format(at);
  const time = `${parts.hour}:${parts.minute}`;
  return {
    day: [parts.weekday, Number(parts.day), parts.month, Number(parts.year) === new Date().getFullYear() ? "" : parts.year]
      .join(" ")
      .trim(),
    time,
    iso: `${parts.year}-${month}-${parts.day}T${time}`,
  };
}
