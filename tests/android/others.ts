// Plays the other people while the phone under test shows one of them, and
// looks into the database for what the phone cannot show. Used by run.py:
//   node --experimental-strip-types tests/android/others.ts <what> [details]
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { setLanguage, t, type Language } from "../../app/src/text/index.ts";
import { accountsFunction, admin, type Device, emailFor, inHours, rpc, signIn, waitForStack } from "../e2e/helpers.ts";

const passwordOf = (username: string) => `${username}-password-1`;
const as = (username: string): Promise<Device> => signIn(username, passwordOf(username));

async function idOf(table: "rooms" | "profiles", column: string, value: string): Promise<string> {
  const { data, error } = await admin.from(table).select("id").eq(column, value).single();
  if (error) throw new Error(`${table} ${value}: ${error.message}`);
  return data.id as string;
}

async function waiting(username: string) {
  const { data, error } = await admin
    .from("requests")
    .select("id, kind")
    .eq("status", "pending")
    .eq("requester_id", await idOf("profiles", "username", username))
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  if (error) throw new Error(`nothing is waiting: ${error.message}`);
  return data as { id: string; kind: "room" | "location" | "rental" | "meeting" };
}

async function meetingOf(username: string) {
  const { data, error } = await admin
    .from("requests")
    .select("id, meeting:meeting_requests!inner(starts_at, ends_at)")
    .eq("requester_id", await idOf("profiles", "username", username))
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  if (error) throw new Error(`no meeting: ${error.message}`);
  const meeting = [data.meeting].flat()[0] as { starts_at: string; ends_at: string };
  return { id: data.id as string, ...meeting };
}

const things: Record<string, (...details: string[]) => Promise<unknown>> = {
  // The owner account. In real life it is made by hand in the dashboard.
  async owner() {
    await waitForStack();
    const { error } = await admin.auth.admin.createUser({
      email: emailFor("owner"),
      password: passwordOf("owner"),
      email_confirm: true,
      user_metadata: { display_name: "Olivia" },
    });
    if (error) throw error;
  },

  // What the app says in one of its languages, as far as it does not depend on names, times and the like.
  async texts(language) {
    setLanguage(language as Language);
    return t;
  },

  async member(username, name) {
    const { status, body } = await accountsFunction(await as("owner"), {
      action: "create",
      username,
      password: passwordOf(username),
      display_name: name,
      features: ["rooms", "meetings", "files", "location", "rentals"],
    });
    if (status >= 300) throw new Error(`${status} ${JSON.stringify(body)}`);
  },

  async room(name) {
    const { error } = await (await as("owner")).client.from("rooms").insert({ name, capacity: 6 });
    if (error) throw error;
  },

  async asks(username, room, purpose) {
    return rpc(await as(username), "submit_room_request", {
      p_room_id: await idOf("rooms", "name", room),
      p_starts_at: inHours(26),
      p_ends_at: inHours(28),
      p_purpose: purpose,
      p_visitor_count: 2,
    });
  },

  async wantsLocation(username, reason) {
    return rpc(await as(username), "submit_location_request", { p_minutes: 60, p_reason: reason });
  },

  async approves(username, message) {
    const { id, kind } = await waiting(username);
    await rpc(await as("owner"), `approve_${kind}_request`, { p_request_id: id, p_message: message });
  },

  async declines(username, reason) {
    const { id } = await waiting(username);
    await rpc(await as("owner"), "reject_request", { p_request_id: id, p_reason: reason });
  },

  // Moves the approved meeting of a member, by some minutes.
  async moves(username, minutes) {
    const { id, starts_at } = await meetingOf(username);
    await rpc(await as("owner"), "approve_meeting_request", {
      p_request_id: id,
      p_starts_at: new Date(Date.parse(starts_at) + Number(minutes) * 60_000).toISOString(),
    });
  },

  async meeting(username) {
    return meetingOf(username);
  },

  // The time zone that a person's phone has reported.
  async zone(username) {
    const { data, error } = await admin.from("profiles").select("timezone").eq("username", username).single();
    if (error) throw error;
    return data.timezone;
  },

  async shares(path, type, username) {
    const owner = await as("owner");
    const bytes = readFileSync(path);
    const size = 512 * 1024;
    const count = Math.ceil(bytes.length / size);
    const file = await rpc(owner, "create_file", {
      p_name: basename(path),
      p_mime_type: type,
      p_size_bytes: bytes.length,
      p_chunk_count: count,
    });
    for (let i = 0; i < count; i++) {
      const data = bytes.subarray(i * size, (i + 1) * size).toString("base64");
      await rpc(owner, "put_file_chunk", { p_file_id: file, p_idx: i, p_data_base64: data });
    }
    await rpc(owner, "finish_file", { p_file_id: file });
    await rpc(owner, "share_with", { p_user_ids: [await idOf("profiles", "username", username)], p_file_id: file });
  },

  // A message that the member has to confirm.
  async writes(username, body) {
    return rpc(await as("owner"), "send_message", { p_user_ids: [await idOf("profiles", "username", username)], p_body: body });
  },

  // How many of the messages that a member has got are confirmed, as far as the server knows.
  async confirmed(username) {
    const user = await idOf("profiles", "username", username);
    const { data, error } = await admin.from("message_recipients").select("confirmed_at").eq("user_id", user);
    if (error) throw error;
    return data.filter((r) => r.confirmed_at).length;
  },

  async deletesMessage(id) {
    await rpc(await as("owner"), "delete_message", { p_message_id: id });
  },

  // The place that a member shares with the owner, and whether the owner still waits for one.
  async placeOf(username) {
    const user = await idOf("profiles", "username", username);
    const { data: place } = await admin.from("member_locations").select("label, address, latitude, longitude").eq("user_id", user).maybeSingle();
    const { count } = await admin.from("location_asks").select("user_id", { count: "exact", head: true }).eq("user_id", user);
    return { place, asked: count === 1 };
  },

  async asksWhere(username, message) {
    await rpc(await as("owner"), "ask_for_location", { p_user_ids: [await idOf("profiles", "username", username)], p_message: message });
  },

  async needsLock(username, answer) {
    await rpc(await as("owner"), "owner_set_lock", { p_user_id: await idOf("profiles", "username", username), p_needs_lock: answer === "yes" });
  },

  async canSignIn(username, password) {
    return signIn(username, password).then(() => true, () => false);
  },

  // The owner's username and password as the other parts of the test need them.
  async ownerAsBefore() {
    const { data } = await admin.from("profiles").select("id").eq("role", "owner").single();
    const { error } = await admin.auth.admin.updateUserById(data!.id, { email: emailFor("owner"), password: passwordOf("owner"), email_confirm: true });
    if (error) throw error;
  },

  // Compares a file in the database with the one that went into the phone.
  async stored(path) {
    const { data: file, error } = await admin.from("files").select("id, size_bytes, mime_type").eq("name", basename(path)).single();
    if (error) throw error;
    const { data: chunks } = await admin.from("file_chunks").select("data").eq("file_id", file.id).order("idx");
    const bytes = Buffer.concat((chunks ?? []).map((c) => Buffer.from((c.data as string).slice(2), "hex")));
    return { same: bytes.equals(readFileSync(path)), bytes: bytes.length, type: file.mime_type };
  },

  async place() {
    const { data } = await admin.from("owner_location").select("label, address, latitude, longitude").single();
    return data;
  },

  async photo(item) {
    const { data, error } = await admin.from("items").select("name, quantity, rules, photo:item_photos(*)").eq("name", item).single();
    if (error) throw error;
    const photo = [data.photo].flat()[0] as Record<string, unknown> | undefined;
    const sizes = Object.fromEntries(Object.entries(photo ?? {}).map(([k, v]) => [k, typeof v === "string" ? v.length : v]));
    return { ...data, photo: sizes };
  },

  // Signing in on another phone, which signs the phone under test out.
  async signsIn(username) {
    return (await as(username)).deviceId;
  },
};

const [what, ...details] = process.argv.slice(2);
if (!things[what]) throw new Error(`others.ts cannot do "${what}"`);
console.log(JSON.stringify((await things[what](...details)) ?? null));
process.exit(0);
