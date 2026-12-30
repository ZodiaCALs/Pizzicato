// End-to-end tests of the Pizzicato backend: sign-in rules, the five functions,
// and the security rules around them. Run with: npm test (resets the local database).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { before, describe, it } from "node:test";
import { fillTimes } from "../../app/src/lib/zones.ts";
import {
  accountsFunction,
  admin,
  anonClient,
  clock,
  emailFor,
  inHours,
  rpc,
  rpcError,
  signIn,
  waitForStack,
  type Device,
} from "./helpers.ts";

await waitForStack();

const OWNER = { username: "owner", password: "owner-password-1" };
const ALICE = { username: "alice", password: "alice-password-1" };
const BOB = { username: "bob", password: "bob-password-1" };

let owner: Device;
let alice: Device;
let bob: Device;
let aliceId: string;
let bobId: string;

describe("accounts and devices", () => {
  before(async () => {
    // The first account created becomes the owner (done once in the dashboard).
    const { error } = await admin.auth.admin.createUser({
      email: emailFor(OWNER.username),
      password: OWNER.password,
      email_confirm: true,
      user_metadata: { display_name: "Olivia Owner" },
    });
    assert.equal(error, null);
    owner = await signIn(OWNER.username, OWNER.password);
  });

  it("makes the first account the owner with every function", async () => {
    const me = await rpc(owner, "whoami");
    assert.equal(me.status, "ok");
    assert.equal(me.profile.role, "owner");
    assert.deepEqual(me.profile.features.sort(), ["files", "location", "meetings", "rentals", "rooms"]);
    const { data } = await admin.from("profiles").select("timezone").single();
    assert.equal(data!.timezone, "America/New_York");
  });

  it("refuses accounts outside the username email form", async () => {
    const { error } = await admin.auth.admin.createUser({
      email: "someone@example.com",
      password: "whatever-password",
      email_confirm: true,
    });
    assert.ok(error, "expected an error");
  });

  it("lets the owner create member accounts with chosen functions", async () => {
    const a = await accountsFunction(owner, {
      action: "create",
      username: ALICE.username,
      password: ALICE.password,
      display_name: "Alice",
      features: ["rooms", "files", "location", "rentals"],
    });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    aliceId = a.body.user_id;

    const b = await accountsFunction(owner, {
      action: "create",
      username: BOB.username,
      password: BOB.password,
      display_name: "Bob",
      features: ["rooms"],
    });
    assert.equal(b.status, 200, JSON.stringify(b.body));
    bobId = b.body.user_id;

    const { data } = await admin.from("profiles").select("username, role, features").eq("id", bobId).single();
    assert.deepEqual(data, { username: "bob", role: "member", features: ["rooms"] });

    const duplicate = await accountsFunction(owner, {
      action: "create",
      username: BOB.username,
      password: "another-password",
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error, "username_taken");

    const short = await accountsFunction(owner, { action: "create", username: "carol", password: "short" });
    assert.equal(short.body.error, "invalid_password");
  });

  it("refuses account management from members", async () => {
    alice = await signIn(ALICE.username, ALICE.password);
    const result = await accountsFunction(alice, { action: "create", username: "eve", password: "eve-password-1" });
    assert.equal(result.status, 403);
    assert.equal(await rpcError(alice, "owner_set_active", { p_user_id: bobId, p_active: false }), "not_allowed");
  });

  it("keeps only the newest device signed in", async () => {
    const phone1 = await signIn(ALICE.username, ALICE.password);
    assert.equal((await rpc(phone1, "whoami")).status, "ok");

    // Signing in on a second phone replaces the first.
    await new Promise((r) => setTimeout(r, 1100)); // sign-in times have 1 s resolution
    const phone2 = await signIn(ALICE.username, ALICE.password);
    assert.equal((await rpc(phone2, "whoami")).status, "ok");

    const old = await rpc(phone1, "whoami");
    assert.equal(old.status, "replaced");
    // The old phone sees nothing and can do nothing.
    const { data: rows } = await phone1.client.from("requests").select("id");
    assert.deepEqual(rows, []);
    assert.equal(await rpcError(phone1, "submit_location_request", { p_minutes: 30 }), "not_allowed");
    // ...and cannot take the account back.
    assert.equal(
      await rpcError(phone1, "register_device", { p_device_id: phone1.deviceId }),
      "session_replaced",
    );
    // Its refresh token was revoked too.
    const { error: refreshError } = await phone1.client.auth.refreshSession();
    assert.ok(refreshError, "old phone should not be able to refresh");

    alice = phone2;
  });

  it("lets the owner sign a member out, and disable or re-enable accounts", async () => {
    bob = await signIn(BOB.username, BOB.password);
    await rpc(owner, "owner_sign_out_user", { p_user_id: bobId });
    assert.equal((await rpc(bob, "whoami")).status, "signed_out_by_owner");
    assert.equal(await rpcError(bob, "register_device", { p_device_id: bob.deviceId }), "session_revoked");

    await new Promise((r) => setTimeout(r, 1100));
    bob = await signIn(BOB.username, BOB.password);
    assert.equal((await rpc(bob, "whoami")).status, "ok");

    await rpc(owner, "owner_set_active", { p_user_id: bobId, p_active: false });
    assert.equal((await rpc(bob, "whoami")).status, "disabled");
    await assert.rejects(signIn(BOB.username, BOB.password), /account_disabled/);

    await rpc(owner, "owner_set_active", { p_user_id: bobId, p_active: true });
    await new Promise((r) => setTimeout(r, 1100));
    bob = await signIn(BOB.username, BOB.password);
    assert.equal((await rpc(bob, "whoami")).status, "ok");
  });

  it("resets a member's password and signs them out", async () => {
    const result = await accountsFunction(owner, {
      action: "reset_password",
      user_id: bobId,
      password: "bob-password-2",
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await rpc(bob, "whoami")).status, "signed_out_by_owner");
    await assert.rejects(signIn(BOB.username, BOB.password));
    await new Promise((r) => setTimeout(r, 1100));
    bob = await signIn(BOB.username, "bob-password-2");
    BOB.password = "bob-password-2";
  });

  it("frees the device and ends the session when a member signs out", async () => {
    const phone = await signIn(BOB.username, BOB.password);
    assert.equal((await rpc(phone, "whoami")).status, "ok");
    await rpc(phone, "release_device");

    const { data: devices } = await admin.from("device_sessions").select("user_id").eq("user_id", bobId);
    assert.deepEqual(devices, []);
    // The signed-out token sees nothing, cannot register again and cannot refresh.
    const { data: rows } = await phone.client.from("requests").select("id");
    assert.deepEqual(rows, []);
    assert.equal(await rpcError(phone, "register_device", { p_device_id: phone.deviceId }), "signed_out");
    const { error: refreshError } = await phone.client.auth.refreshSession();
    assert.ok(refreshError, "a signed-out phone should not be able to refresh");

    // Signing in again works as usual.
    bob = await signIn(BOB.username, BOB.password);
    assert.equal((await rpc(bob, "whoami")).status, "ok");
  });

  it("updates names and functions", async () => {
    await rpc(owner, "owner_update_account", { p_user_id: bobId, p_display_name: "Bob B." });
    const { data } = await admin.from("profiles").select("display_name, features").eq("id", bobId).single();
    assert.deepEqual(data, { display_name: "Bob B.", features: ["rooms"] });
  });

  it("lets everybody choose a nickname, which nobody else has", async () => {
    await rpc(alice, "set_nickname", { p_nickname: "  Ally\u200B \n Cat " });
    const { profile } = await rpc(alice, "whoami");
    assert.deepEqual([profile.nickname, profile.display_name], ["Ally Cat", "Alice"]);
    // Requests and everything else show it to the owner.
    const { data } = await owner.client.from("profiles").select("display_name:called, name:display_name").eq("id", aliceId).single();
    assert.deepEqual(data, { display_name: "Ally Cat", name: "Alice" });

    // Not either with other spaces, wide letters or something that nobody sees.
    for (const taken of ["olivia owner", "OWNER", "Bob B.", "bob", "Olivia  Owner", "OliviaOwner", "ＯＬＩＶＩＡ Ｏｗｎｅｒ", "Bo\u00ADb", "b\u3164ob"]) {
      assert.equal(await rpcError(alice, "set_nickname", { p_nickname: taken }), "name_taken", taken);
    }
    for (const taken of ["ally cat", "Ally\u00A0Cat", "AllyCat"]) {
      assert.equal(await rpcError(bob, "set_nickname", { p_nickname: taken }), "name_taken", taken);
    }
    for (const invalid of ["x".repeat(41), "\u3164", "\u2800 \u00AD"]) {
      assert.equal(await rpcError(alice, "set_nickname", { p_nickname: invalid }), "invalid_name", JSON.stringify(invalid));
    }
    assert.equal(await rpcError(alice, "set_nickname", { p_nickname: "Bobby", p_user_id: bobId }), "not_allowed");

    // The owner can have one too, and members see it.
    await rpc(owner, "set_nickname", { p_nickname: "The Boss" });
    assert.equal((await rpc(alice, "whoami")).profile.owner_name, "The Boss");
    await rpc(owner, "set_nickname");
    await rpc(owner, "set_nickname", { p_user_id: aliceId, p_nickname: " " });
    assert.equal((await rpc(alice, "whoami")).profile.nickname, null);
  });

  it("knows the version of the app on every phone, unless it is an old one", async () => {
    const version = async () => (await owner.client.from("device_sessions").select("app_version").eq("user_id", aliceId).single()).data;
    const phone = { p_device_id: alice.deviceId, p_device_name: "Pixel", p_timezone: "America/New_York" };
    assert.deepEqual(await version(), { app_version: null });
    const profile = await rpc(alice, "register_device", { ...phone, p_app_version: "1.0.2" });
    assert.equal(profile.username, "alice");
    assert.deepEqual(await version(), { app_version: "1.0.2" });
    await rpc(alice, "register_device", phone);
    assert.deepEqual(await version(), { app_version: null });
    assert.notEqual(await rpcError(alice, "register_this_device", phone), null);
  });

  it("changes usernames, also the owner's own, without signing anybody out", async () => {
    const change = (device: Device, user_id: string, username: string) =>
      accountsFunction(device, { action: "change_username", user_id, username });

    const renamed = await change(owner, bobId, " Robert ");
    assert.deepEqual([renamed.status, renamed.body], [200, { username: "robert" }]);
    assert.equal((await rpc(bob, "whoami")).profile.username, "robert");
    await assert.rejects(signIn(BOB.username, BOB.password, false));
    await signIn("robert", BOB.password, false);

    assert.equal((await change(owner, bobId, ALICE.username)).body.error, "username_taken");
    assert.equal((await change(owner, bobId, "no spaces")).body.error, "invalid_username");
    assert.equal((await change(alice, aliceId, "queen")).status, 403);

    assert.equal((await change(owner, owner.userId, "boss")).status, 200);
    assert.equal((await rpc(owner, "whoami")).profile.username, "boss");
    await signIn("boss", OWNER.password, false);

    assert.equal((await change(owner, owner.userId, OWNER.username)).status, 200);
    assert.equal((await change(owner, bobId, BOB.username)).status, 200);
  });

  it("changes the owner's own password with the current one", async () => {
    // As the app does it: the current password makes a new sign-in for this phone, and that one changes it.
    await new Promise((r) => setTimeout(r, 1100));
    const phone = await signIn(OWNER.username, OWNER.password);
    const { error } = await phone.client.auth.updateUser({ password: "owner-password-2" });
    assert.equal(error, null);
    assert.equal((await rpc(phone, "whoami")).status, "ok");
    await assert.rejects(signIn(OWNER.username, OWNER.password, false));
    OWNER.password = "owner-password-2";
    owner = phone;
  });

  it("locks the app for every account, unless the owner turns that off", async () => {
    const isLocked = async (device: Device) => (await rpc(device, "whoami")).profile.needs_lock;
    const setLock = (user: string, on: boolean) => rpc(owner, "owner_set_lock", { p_user_id: user, p_needs_lock: on });
    assert.deepEqual([await isLocked(owner), await isLocked(alice)], [true, true]);
    await setLock(aliceId, false);
    await setLock(owner.userId, false);
    assert.deepEqual([await isLocked(owner), await isLocked(alice)], [false, false]);
    assert.equal(await rpcError(alice, "owner_set_lock", { p_user_id: aliceId, p_needs_lock: true }), "not_allowed");
    await setLock(aliceId, true);
    await setLock(owner.userId, true);

    const carl = { username: "carl", password: "carl-password-1", needs_lock: false };
    const created = await accountsFunction(owner, { action: "create", ...carl });
    const { data } = await admin.from("profiles").select("needs_lock").eq("id", created.body.user_id).single();
    assert.deepEqual(data, { needs_lock: false });
    assert.equal((await accountsFunction(owner, { action: "delete", user_id: created.body.user_id })).status, 200);
  });

  it("tells members the owner's name", async () => {
    assert.equal((await rpc(alice, "whoami")).profile.owner_name, "Olivia Owner");
  });

  it("shows anonymous visitors nothing", async () => {
    const anon = anonClient();
    const { data } = await anon.from("rooms").select("*");
    assert.deepEqual(data ?? [], []);
    const { error } = await anon.rpc("whoami");
    assert.ok(error, "anonymous calls must fail");
  });
});

describe("room requests", () => {
  let roomId: string;
  let requestId: string;

  before(async () => {
    const { data, error } = await owner.client
      .from("rooms")
      .insert({ name: "Studio A", description: "Practice room", capacity: 4 })
      .select("id")
      .single();
    assert.equal(error, null);
    roomId = data!.id;
  });

  it("lets only the owner manage rooms", async () => {
    const { error } = await alice.client.from("rooms").insert({ name: "Sneaky room" });
    assert.ok(error, "members cannot add rooms");
    const { data } = await alice.client.from("rooms").select("name");
    assert.deepEqual(data, [{ name: "Studio A" }]);
  });

  it("validates a request", async () => {
    const base = {
      p_room_id: roomId,
      p_starts_at: inHours(2),
      p_ends_at: inHours(4),
      p_purpose: "Rehearsal",
      p_visitor_count: 2,
    };
    assert.equal(await rpcError(alice, "submit_room_request", { ...base, p_visitor_count: 9 }), "over_capacity");
    assert.equal(
      await rpcError(alice, "submit_room_request", { ...base, p_ends_at: inHours(1) }),
      "invalid_time_range",
    );
    assert.equal(await rpcError(alice, "submit_room_request", { ...base, p_purpose: " " }), "purpose_required");
    assert.equal(
      await rpcError(alice, "submit_room_request", { ...base, p_items_moved: [{ name: "", quantity: 1 }] }),
      "invalid_items_moved",
    );
  });

  it("submits a request with visitors and moved items, and tells the owner", async () => {
    requestId = await rpc(alice, "submit_room_request", {
      p_room_id: roomId,
      p_starts_at: inHours(2),
      p_ends_at: inHours(4),
      p_purpose: "Rehearsal",
      p_visitor_count: 3,
      p_visitor_names: "Alice, Dan, Eve",
      p_items_moved: [
        { name: "Cello", quantity: 1, direction: "in" },
        { name: "Music stand", quantity: "2", direction: "out" },
      ],
    });
    const { data: mine } = await alice.client
      .from("requests")
      .select("status, kind, room:room_requests(room_name, visitor_count, items_moved)")
      .eq("id", requestId)
      .single();
    assert.equal(mine!.status, "pending");
    assert.equal((mine as any).room.items_moved[1].quantity, 2);

    const { data: notes } = await owner.client.from("notifications").select("title, body, request_id");
    assert.ok(notes!.some((n) => n.title === "New room request" && n.request_id === requestId));
  });

  it("hides other members' requests", async () => {
    const { data } = await bob.client.from("requests").select("id");
    assert.deepEqual(data, []);
    const { data: details } = await bob.client.from("room_requests").select("request_id");
    assert.deepEqual(details, []);
  });

  it("approves with an adjusted unlock window and notifies the member", async () => {
    assert.equal(await rpcError(alice, "approve_room_request", { p_request_id: requestId }), "not_allowed");
    await rpc(owner, "approve_room_request", {
      p_request_id: requestId,
      p_unlock_from: inHours(1.75),
      p_unlock_until: inHours(4.25),
      p_message: "Key is in the box.",
    });
    const { data } = await alice.client
      .from("room_requests")
      .select("unlock_from, unlock_until")
      .eq("request_id", requestId)
      .single();
    assert.ok(data!.unlock_from && data!.unlock_until);
    const { data: notes } = await alice.client.from("notifications").select("title, body");
    const note = notes!.find((n) => n.title === "Room request approved");
    assert.ok(note, "approval notification");
    assert.match(note!.body!, /Studio A is unlocked .*Key is in the box\./);
    assert.equal(await rpcError(owner, "approve_room_request", { p_request_id: requestId }), "not_pending");
  });

  it("blocks overlapping approvals unless forced, and shows busy times", async () => {
    const overlapping = await rpc(bob, "submit_room_request", {
      p_room_id: roomId,
      p_starts_at: inHours(3),
      p_ends_at: inHours(5),
      p_purpose: "Recording",
      p_visitor_count: 1,
    });
    const busy = await rpc<any[]>(bob, "room_busy_slots", {
      p_room_id: roomId,
      p_from: inHours(0),
      p_until: inHours(24),
    });
    assert.equal(busy.length, 1);
    assert.equal(Object.keys(busy[0]).sort().join(), "unlock_from,unlock_until");

    assert.equal(await rpcError(owner, "approve_room_request", { p_request_id: overlapping }), "room_conflict");
    const conflicts = await rpc<any[]>(owner, "room_conflicts", {
      p_room_id: roomId,
      p_from: inHours(3),
      p_until: inHours(5),
    });
    assert.equal(conflicts[0].requester_name, "Alice");
    await rpc(owner, "approve_room_request", { p_request_id: overlapping, p_force: true });
  });

  it("requires a reason to reject, and lets members cancel", async () => {
    const id = await rpc(bob, "submit_room_request", {
      p_room_id: roomId,
      p_starts_at: inHours(30),
      p_ends_at: inHours(31),
      p_purpose: "Lesson",
      p_visitor_count: 2,
    });
    assert.equal(await rpcError(owner, "reject_request", { p_request_id: id, p_reason: "" }), "reason_required");
    await rpc(owner, "reject_request", { p_request_id: id, p_reason: "Room is being cleaned." });
    const { data: notes } = await bob.client.from("notifications").select("title, body");
    assert.ok(notes!.some((n) => n.title === "Room request declined" && n.body === "Room is being cleaned."));

    const another = await rpc(bob, "submit_room_request", {
      p_room_id: roomId,
      p_starts_at: inHours(50),
      p_ends_at: inHours(52),
      p_purpose: "Lesson",
      p_visitor_count: 2,
    });
    await rpc(bob, "cancel_request", { p_request_id: another });
    assert.equal(await rpcError(bob, "cancel_request", { p_request_id: another }), "cannot_cancel");
    // Members cannot touch each other's requests.
    assert.equal(await rpcError(alice, "cancel_request", { p_request_id: another }), "request_not_found");
  });

  // An approved visit of Alice that is going on, in a room of its own.
  const visitNow = async (name: string) => {
    const { data: room } = await owner.client.from("rooms").insert({ name }).select("id").single();
    const id = await rpc<string>(alice, "submit_room_request", {
      p_room_id: room!.id, p_starts_at: inHours(0), p_ends_at: inHours(2), p_purpose: "Rehearsal", p_visitor_count: 1,
    });
    await rpc(owner, "approve_room_request", { p_request_id: id });
    return { id, roomId: room!.id as string };
  };
  const visitOf = async (id: string) => {
    const { data } = await alice.client
      .from("requests")
      .select("waits_for, completed_by, room:room_requests(unlock_until, booked_until), changes:request_changes(ends_at, answer, answer_note, agreed_until)")
      .eq("id", id)
      .order("created_at", { referencedTable: "request_changes" })
      .single();
    return data as any;
  };
  const lastNews = async (device: Device, id: string) => {
    const { data } = await device.client
      .from("notifications").select("title, body").eq("request_id", id).order("created_at", { ascending: false }).limit(1);
    return [data![0].title, data![0].body!.replace(/\{time [^}]*\}/g, "{time}")];
  };

  it("waits for the owner while a request is new, and for nobody once it is decided", async () => {
    const { data } = await owner.client.from("requests").select("status, waits_for").eq("kind", "room");
    assert.ok(data!.length > 3);
    for (const r of data!) assert.equal(r.waits_for, r.status === "pending" ? "owner" : null);
  });

  it("lets members ask for more time, and the owner decide", async () => {
    const { id, roomId: studio } = await visitNow("Studio X");
    const ask = (until: number, note?: string) =>
      rpc<string>(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(until), p_note: note });
    assert.equal(await rpcError(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(1) }), "invalid_time_range");
    assert.equal(await rpcError(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(24 * 31) }), "too_long");
    assert.equal(await rpcError(bob, "ask_for_more_time", { p_request_id: id, p_until: inHours(3) }), "request_not_found");

    const first = await ask(3, "We are not done yet.");
    assert.deepEqual(await lastNews(owner, id), [
      "More time requested", "Alice · Studio X · until {time} instead of {time}. We are not done yet.",
    ]);
    assert.equal((await visitOf(id)).waits_for, "owner");
    assert.equal(await rpcError(alice, "answer_change", { p_change_id: first, p_agree: true }), "not_allowed");
    const { data: seen } = await bob.client.from("request_changes").select("id");
    assert.deepEqual(seen, []);
    await rpc(owner, "answer_change", { p_change_id: first, p_agree: false, p_note: "Somebody else is coming." });
    assert.deepEqual(await lastNews(alice, id), ["Not extended", "Studio X: it stays until {time}. Somebody else is coming."]);

    // A new question takes the place of the one before, and the owner can give less.
    const second = await ask(5);
    const third = await ask(4);
    assert.equal(await rpcError(owner, "answer_change", { p_change_id: second, p_agree: true }), "not_open");
    const other = await rpc(bob, "submit_room_request", {
      p_room_id: studio, p_starts_at: inHours(3.5), p_ends_at: inHours(6), p_purpose: "Lesson", p_visitor_count: 1,
    });
    await rpc(owner, "approve_room_request", { p_request_id: other });
    assert.equal(await rpcError(owner, "answer_change", { p_change_id: third, p_agree: true }), "room_conflict");
    await rpc(owner, "answer_change", { p_change_id: third, p_agree: true, p_until: inHours(3) });
    assert.deepEqual(await lastNews(alice, id), ["More time approved", "Studio X: until {time}."]);
    const now = await visitOf(id);
    assert.ok(Math.abs(Date.parse(now.room.unlock_until) - Date.parse(inHours(3))) < 5000);
    assert.equal(now.waits_for, null);
    assert.deepEqual(now.changes.map((c: any) => c.answer), ["declined", "replaced", "agreed"]);
    assert.ok(now.changes[2].agreed_until < now.changes[2].ends_at);

    // Taken back, and closed with the end of the visit.
    const fourth = await ask(3.2);
    await rpc(alice, "take_back_change", { p_change_id: fourth });
    assert.equal((await visitOf(id)).waits_for, null);
    await ask(3.3);
    await rpc(alice, "cancel_request", { p_request_id: id });
    const over = await visitOf(id);
    assert.deepEqual([over.waits_for, over.changes.slice(3).map((c: any) => c.answer)], [null, ["taken_back", "closed"]]);
    assert.equal(await rpcError(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(5) }), "visit_over");
  });

  it("lets members complete a visit before its time is over, and the owner end it", async () => {
    const early = await rpc<string>(alice, "submit_room_request", {
      p_room_id: roomId, p_starts_at: inHours(70), p_ends_at: inHours(71), p_purpose: "Later", p_visitor_count: 1,
    });
    assert.equal(await rpcError(alice, "complete_request", { p_request_id: early }), "cannot_complete");
    await rpc(owner, "approve_room_request", { p_request_id: early });
    assert.equal(await rpcError(alice, "complete_request", { p_request_id: early }), "not_started");
    await rpc(alice, "cancel_request", { p_request_id: early });

    const { id, roomId: studio } = await visitNow("Studio Y");
    await rpc(alice, "set_nickname", { p_nickname: "Ally" });
    assert.equal(await rpcError(bob, "complete_request", { p_request_id: id }), "request_not_found");
    await rpc(alice, "complete_request", { p_request_id: id, p_note: "The lamp is broken." });
    assert.deepEqual(await lastNews(owner, id), ["Visit completed", "Ally has finished. Studio Y is free again. The lamp is broken."]);
    await rpc(alice, "set_nickname");
    const visit = await visitOf(id);
    assert.equal(visit.completed_by, "member");
    assert.ok(Date.parse(visit.room.unlock_until) <= Date.now() + 2000 && Date.parse(visit.room.booked_until) > Date.now() + 3_600_000);
    // The room is free again.
    assert.deepEqual(await rpc(bob, "room_busy_slots", { p_room_id: studio, p_from: inHours(0.01), p_until: inHours(3) }), []);
    assert.equal(await rpcError(alice, "complete_request", { p_request_id: id }), "cannot_complete");

    const second = await visitNow("Studio Z");
    await rpc(owner, "complete_request", { p_request_id: second.id });
    assert.deepEqual(await lastNews(alice, second.id), ["Visit ended", "Olivia Owner has ended your visit: Studio Z is closed now."]);
    await owner.client.from("rooms").delete().in("name", ["Studio X", "Studio Y", "Studio Z"]);
  });

  it("keeps members without the Rooms function out", async () => {
    await rpc(owner, "owner_update_account", { p_user_id: bobId, p_features: [] });
    assert.equal(
      await rpcError(bob, "submit_room_request", {
        p_room_id: roomId,
        p_starts_at: inHours(60),
        p_ends_at: inHours(61),
        p_purpose: "x",
        p_visitor_count: 1,
      }),
      "not_allowed",
    );
    await rpc(owner, "owner_update_account", { p_user_id: bobId, p_features: ["rooms"] });
  });
});

describe("location", () => {
  let requestId: string;

  it("is only for members with the Location function", async () => {
    assert.equal(await rpcError(bob, "submit_location_request", { p_minutes: 30 }), "not_allowed");
    const view = await rpc(bob, "get_owner_location");
    assert.equal(view.status, "not_allowed");
  });

  it("shows nothing until a request is approved", async () => {
    requestId = await rpc(alice, "submit_location_request", { p_minutes: 30, p_reason: "Meeting you" });
    assert.equal(await rpcError(alice, "submit_location_request", { p_minutes: 30 }), "already_pending");
    const view = await rpc(alice, "get_owner_location");
    assert.deepEqual(view, { status: "no_access", pending: true });
    const { data } = await alice.client.from("owner_location").select("*");
    assert.deepEqual(data, []);
  });

  it("shares the chosen location for the approved time", async () => {
    await rpc(owner, "approve_location_request", { p_request_id: requestId, p_minutes: 60 });
    assert.equal((await rpc(alice, "get_owner_location")).status, "not_set");

    await rpc(owner, "set_owner_location", {
      p_label: "Library, 2nd floor",
      p_address: "360 Huntington Ave",
      p_latitude: 42.3389,
      p_longitude: -71.0889,
      p_note: "Until 5 pm",
    });
    const view = await rpc(alice, "get_owner_location");
    assert.equal(view.status, "ok");
    assert.equal(view.location.label, "Library, 2nd floor");
    assert.ok(new Date(view.access_until).getTime() > Date.now() + 55 * 60_000);

    const { data: log } = await owner.client.from("audit_log").select("action").eq("action", "location.view");
    assert.equal(log!.length, 1);
  });

  it("ends access when revoked or expired", async () => {
    await rpc(owner, "revoke_location_access", { p_request_id: requestId });
    assert.equal((await rpc(alice, "get_owner_location")).status, "no_access");

    const granted = await rpc(owner, "grant_location_access", { p_user_id: aliceId, p_minutes: 15 });
    assert.equal((await rpc(alice, "get_owner_location")).status, "ok");
    await admin
      .from("location_requests")
      .update({ access_until: new Date(Date.now() - 1000).toISOString() })
      .eq("request_id", granted);
    assert.equal((await rpc(alice, "get_owner_location")).status, "no_access");

    assert.equal(
      await rpcError(owner, "grant_location_access", { p_user_id: bobId, p_minutes: 15 }),
      "member_lacks_feature",
    );
  });
});

describe("location in the other direction", () => {
  const PLACE = { p_label: "Curry Center", p_address: "346 Huntington Ave", p_latitude: 42.3391, p_longitude: -71.0875 };
  const share = (more: Record<string, unknown> = {}) => ({ ...PLACE, p_minutes: 60, ...more });
  const newest = async (device: Device) => {
    const { data } = await device.client
      .from("notifications")
      .select("title, body, request_id, page")
      .order("created_at", { ascending: false })
      .limit(1);
    return data![0];
  };
  const seenByOwner = async () => (await owner.client.from("member_locations").select("user_id, label, note")).data;

  it("is only for members with the Location function", async () => {
    assert.equal(await rpcError(bob, "share_my_location", share()), "not_allowed");
    assert.equal(await rpcError(owner, "share_my_location", share()), "not_allowed");
    assert.equal(await rpcError(bob, "save_place", { p_label: "Home" }), "not_allowed");
    assert.equal(await rpcError(owner, "ask_for_location", { p_user_ids: [bobId] }), "member_lacks_feature");
  });

  it("checks the place and the time", async () => {
    assert.equal(await rpcError(alice, "share_my_location", share({ p_label: " " })), "label_required");
    assert.equal(await rpcError(alice, "share_my_location", share({ p_longitude: null })), "invalid_coordinates");
    assert.equal(await rpcError(alice, "share_my_location", share({ p_minutes: 1 })), "invalid_duration");
    assert.equal(await rpcError(alice, "share_my_location", share({ p_note: "n".repeat(501) })), "text_too_long");
    assert.deepEqual(await seenByOwner(), []);
  });

  it("shows the owner the place that a member shares, until the time is up", async () => {
    await rpc(alice, "share_my_location", share({ p_note: "Second floor" }));
    assert.deepEqual(await seenByOwner(), [{ user_id: aliceId, label: "Curry Center", note: "Second floor" }]);
    // The news stays longer than the place, so it does not name the place.
    const news = await newest(owner);
    assert.deepEqual([news.title, news.request_id, news.page], ["Location shared with you", null, "location"]);
    assert.match(news.body!, /^Alice shares a location with you\. You can see it until \{time \d+\}\.$/);
    const { data: others } = await bob.client.from("member_locations").select("user_id");
    assert.deepEqual(others, []);

    // A new place takes the place of the one before.
    await rpc(alice, "share_my_location", share({ p_label: "Snell Library" }));
    assert.deepEqual(await seenByOwner(), [{ user_id: aliceId, label: "Snell Library", note: null }]);

    await admin.from("member_locations").update({ access_until: inHours(-0.1) }).eq("user_id", aliceId);
    assert.deepEqual(await seenByOwner(), []);
    await rpc(alice, "share_my_location", share());
    await rpc(alice, "stop_my_location");
    const { data: left } = await admin.from("member_locations").select("user_id");
    assert.deepEqual(left, []);
  });

  it("lets the owner ask, and the member share or decline", async () => {
    const waiting = async (device: Device) => (await device.client.from("location_asks").select("user_id, message")).data;
    const ask = () => rpc(owner, "ask_for_location", { p_user_ids: [aliceId], p_message: "I can pick you up." });

    await ask();
    assert.deepEqual(await waiting(alice), [{ user_id: aliceId, message: "I can pick you up." }]);
    assert.deepEqual(await waiting(bob), []);
    const question = await newest(alice);
    assert.deepEqual([question.title, question.page], ["Where are you?", "location"]);
    assert.equal(question.body, "Olivia Owner asks for your location. I can pick you up.");
    await rpc(alice, "share_my_location", share());
    assert.deepEqual(await waiting(owner), []);
    await rpc(alice, "stop_my_location");

    // Saying no also ends a place that she shared before.
    await rpc(alice, "share_my_location", share());
    await ask();
    assert.equal((await seenByOwner())!.length, 1);
    await rpc(alice, "decline_location_ask", { p_reason: "I am in a meeting." });
    assert.deepEqual(await seenByOwner(), []);
    assert.deepEqual(await waiting(owner), []);
    const answer = await newest(owner);
    assert.equal(answer.title, "Location not shared");
    assert.equal(answer.body, "Alice does not share a location with you now. I am in a meeting.");
    assert.equal(await rpcError(alice, "decline_location_ask"), "not_pending");

    await ask();
    await rpc(owner, "cancel_location_ask", { p_user_id: aliceId });
    assert.deepEqual(await waiting(alice), []);
    assert.equal(await rpcError(alice, "ask_for_location", { p_user_ids: [aliceId] }), "not_allowed");
  });

  it("forgets the place and the question when the owner turns the function or the account off", async () => {
    const left = async () => {
      const { data: places } = await admin.from("member_locations").select("user_id");
      const { data: asks } = await admin.from("location_asks").select("user_id");
      return [places!.length, asks!.length];
    };
    const shareAndAsk = async () => {
      await rpc(alice, "share_my_location", share());
      await rpc(owner, "ask_for_location", { p_user_ids: [aliceId] });
      assert.deepEqual(await left(), [1, 1]);
    };
    const { data: profile } = await admin.from("profiles").select("features").eq("id", aliceId).single();
    const features = profile!.features as string[];
    const setFeatures = (list: string[]) => rpc(owner, "owner_update_account", { p_user_id: aliceId, p_features: list });

    await shareAndAsk();
    await setFeatures(features.filter((f) => f !== "location"));
    assert.deepEqual(await left(), [0, 0]);
    await setFeatures(features);

    await shareAndAsk();
    await admin.from("profiles").update({ is_active: false }).eq("id", aliceId);
    assert.deepEqual(await left(), [0, 0]);
    await admin.from("profiles").update({ is_active: true }).eq("id", aliceId);

    // Another change of the account does not touch them.
    await shareAndAsk();
    await rpc(owner, "owner_update_account", { p_user_id: aliceId, p_display_name: "Alice" });
    assert.deepEqual(await left(), [1, 1]);
    await rpc(alice, "stop_my_location");
    await rpc(owner, "cancel_location_ask", { p_user_id: aliceId });
    assert.deepEqual(await left(), [0, 0]);
  });

  it("keeps the saved places of everybody apart", async () => {
    const labels = async (device: Device) => (await device.client.from("saved_places").select("label")).data!.map((p) => p.label);
    const id = await rpc(alice, "save_place", { p_label: "Dorm", p_latitude: 42.34, p_longitude: -71.09 });
    // Version 1.0.0 of the app writes the owner's places without the function.
    const { error } = await owner.client.from("saved_places").insert({ label: "Studio", address: null });
    assert.equal(error, null);
    assert.deepEqual([await labels(alice), await labels(owner), await labels(bob)], [["Dorm"], ["Studio"], []]);

    const { error: refused } = await alice.client.from("saved_places").insert({ label: "Directly" });
    assert.equal(refused?.code, "42501");
    await rpc(owner, "delete_place", { p_id: id }); // not the owner's
    assert.deepEqual(await labels(alice), ["Dorm"]);
    await rpc(alice, "delete_place", { p_id: id });
    assert.deepEqual(await labels(alice), []);
  });
});

describe("rentals", () => {
  let itemId: string;
  let firstId: string;

  before(async () => {
    const { data, error } = await owner.client
      .from("items")
      .insert({ name: "Tripod", quantity: 2, rules: "Return it clean." })
      .select("id")
      .single();
    assert.equal(error, null);
    itemId = data!.id;
    await owner.client.from("items").insert({ name: "Hidden mic", quantity: 1, is_visible: false });
  });

  it("shows visible items with availability to members with Rentals", async () => {
    const { data } = await alice.client.from("items").select("name, available_now");
    assert.deepEqual(data, [{ name: "Tripod", available_now: 2 }]);
    const { data: none } = await bob.client.from("items").select("name");
    assert.deepEqual(none, []);
  });

  it("keeps item photos with a small version for lists", async () => {
    const { data: items } = await owner.client.from("items").select("id, name").order("name");
    const [hidden, tripod] = items!;
    assert.deepEqual([hidden.name, tripod.name], ["Hidden mic", "Tripod"]);
    const photo = (item: { id: string }, thumb: string | null) =>
      ({ item_id: item.id, mime_type: "image/jpeg", data_base64: "A".repeat(4000), thumb_base64: thumb });
    for (const item of [hidden, tripod]) {
      const { error } = await owner.client.from("item_photos").upsert(photo(item, "B".repeat(400)));
      assert.equal(error, null);
    }
    const { error: tooLong } = await owner.client.from("item_photos").upsert(photo(tripod, "B".repeat(60_001)));
    assert.equal(tooLong?.code, "23514");

    // A list asks for the small versions together and gets those of items it shows.
    const thumbs = (who: Device) =>
      who.client.from("item_photos").select("item_id, thumb_base64").in("item_id", [hidden.id, tripod.id]);
    assert.deepEqual((await thumbs(alice)).data, [{ item_id: tripod.id, thumb_base64: "B".repeat(400) }]);
    assert.equal((await thumbs(owner)).data!.length, 2);
    assert.deepEqual((await thumbs(bob)).data, []);
    const { error: denied } = await alice.client.from("item_photos").upsert(photo(tripod, null));
    assert.ok(denied, "members cannot change photos");

    assert.equal((await rpc(owner, "storage_usage")).photo_bytes, 2 * 4400);
    await owner.client.from("item_photos").delete().in("item_id", [hidden.id, tripod.id]);
  });

  it("requires agreeing to the rules and enough stock", async () => {
    const base = {
      p_item_id: itemId,
      p_quantity: 2,
      p_pickup_at: inHours(24),
      p_return_at: inHours(72),
      p_purpose: "Concert video",
    };
    assert.equal(await rpcError(alice, "submit_rental_request", base), "must_agree_to_rules");
    assert.equal(
      await rpcError(alice, "submit_rental_request", { ...base, p_quantity: 3, p_agreed_to_rules: true }),
      "invalid_quantity",
    );
    firstId = await rpc(alice, "submit_rental_request", { ...base, p_agreed_to_rules: true });
    await rpc(owner, "approve_rental_request", { p_request_id: firstId, p_message: "Front desk." });

    assert.equal(
      await rpc(alice, "item_availability", { p_item_id: itemId, p_from: inHours(48), p_until: inHours(50) }),
      0,
    );
    assert.equal(
      await rpcError(alice, "submit_rental_request", { ...base, p_quantity: 1, p_agreed_to_rules: true }),
      "not_available",
    );
    // Later dates are free again.
    const later = await rpc(alice, "submit_rental_request", {
      ...base,
      p_quantity: 1,
      p_pickup_at: inHours(100),
      p_return_at: inHours(120),
      p_agreed_to_rules: true,
    });
    assert.ok(later);
  });

  it("tracks pickup and return", async () => {
    await rpc(owner, "mark_rental_picked_up", { p_request_id: firstId });
    assert.equal(await rpcError(alice, "cancel_request", { p_request_id: firstId }), "cannot_cancel");
    await rpc(owner, "mark_rental_returned", { p_request_id: firstId, p_note: "All good" });
    const { data } = await alice.client
      .from("rental_requests")
      .select("picked_up_at, returned_at, return_note")
      .eq("request_id", firstId)
      .single();
    assert.ok(data!.picked_up_at && data!.returned_at);
    assert.equal(data!.return_note, "All good");
    assert.equal(
      await rpc(alice, "item_availability", { p_item_id: itemId, p_from: inHours(48), p_until: inHours(50) }),
      2,
    );
  });
});

describe("rentals that take longer, or end early", () => {
  let tent: string;
  const rent = async (quantity: number) => {
    const id = await rpc<string>(alice, "submit_rental_request", {
      p_item_id: tent, p_quantity: quantity, p_pickup_at: inHours(-0.5), p_return_at: inHours(24), p_purpose: "Trip",
    });
    await rpc(owner, "approve_rental_request", { p_request_id: id });
    return id;
  };
  const news = async (device: Device, id: string) => {
    const { data } = await device.client
      .from("notifications").select("title, body").eq("request_id", id).order("created_at", { ascending: false }).limit(1);
    return [data![0].title, data![0].body!.replace(/\{time [^}]*\}/g, "{time}")];
  };
  const waitsFor = async (id: string) => (await admin.from("requests").select("waits_for").eq("id", id).single()).data!.waits_for;

  before(async () => {
    const { data } = await owner.client.from("items").insert({ name: "Tent", quantity: 3 }).select("id").single();
    tent = data!.id;
  });

  it("gives more time only if the owner agrees, and if enough are there", async () => {
    const id = await rent(2);
    const change = await rpc<string>(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(48), p_note: "It rains." });
    assert.deepEqual(await news(owner, id), ["More time requested", "Alice · 2 × Tent · until {time} instead of {time}. It rains."]);
    const other = await rpc<string>(alice, "submit_rental_request", {
      p_item_id: tent, p_quantity: 2, p_pickup_at: inHours(30), p_return_at: inHours(40), p_purpose: "Another trip",
    });
    await rpc(owner, "approve_rental_request", { p_request_id: other });
    assert.equal(await rpcError(owner, "answer_change", { p_change_id: change, p_agree: true }), "not_available");
    await rpc(owner, "answer_change", { p_change_id: change, p_agree: true, p_force: true, p_note: "Enjoy." });
    assert.deepEqual(await news(alice, id), ["More time approved", "2 × Tent: until {time}. Enjoy."]);
    const { data } = await alice.client.from("rental_requests").select("return_at").eq("request_id", id).single();
    assert.ok(Math.abs(Date.parse(data!.return_at) - Date.parse(inHours(48))) < 5000);
    await rpc(alice, "cancel_request", { p_request_id: other });

    // The owner marks it as returned while a question is open.
    await rpc(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(72) });
    assert.equal(await waitsFor(id), "owner");
    await rpc(owner, "mark_rental_returned", { p_request_id: id });
    assert.equal(await waitsFor(id), null);
    assert.equal(await rpcError(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(90) }), "rental_over");
  });

  it("does not let an overdue item stand in the way of its own later return", async () => {
    const id = await rent(3); // all of them
    const { error } = await admin.from("rental_requests")
      .update({ pickup_at: inHours(-5), picked_up_at: inHours(-5), return_at: inHours(-1) }).eq("request_id", id);
    assert.equal(error, null);
    const free = (device: Device, but?: string) =>
      rpc(device, "item_availability", { p_item_id: tent, p_from: inHours(-1), p_until: inHours(3), p_except_id: but });
    assert.deepEqual([await free(alice), await free(alice, id), await free(owner, id)], [0, 3, 3]);
    // Nobody finds out what other people have by leaving out their requests.
    await rpc(owner, "owner_update_account", { p_user_id: bobId, p_features: ["rooms", "rentals"] });
    assert.equal(await free(bob, id), 0);
    await rpc(owner, "owner_update_account", { p_user_id: bobId, p_features: ["rooms"] });

    const change = await rpc<string>(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(3) });
    await rpc(owner, "answer_change", { p_change_id: change, p_agree: true });
    await rpc(owner, "mark_rental_returned", { p_request_id: id });
  });

  it("lets members say that an item is back, and the owner that it is not", async () => {
    const id = await rent(1);
    assert.equal(await rpcError(owner, "complete_request", { p_request_id: id }), "request_not_found");
    await rpc(alice, "complete_request", { p_request_id: id, p_note: "It is dry." });
    assert.deepEqual(await news(owner, id), ["Item returned", "Alice says that 1 × Tent is back. It is dry."]);
    assert.equal(await rpc(alice, "item_availability", { p_item_id: tent, p_from: inHours(1), p_until: inHours(2) }), 3);

    assert.equal(await rpcError(alice, "reopen_rental", { p_request_id: id }), "not_allowed");
    await rpc(owner, "reopen_rental", { p_request_id: id, p_note: "The shelf is empty." });
    assert.deepEqual(await news(alice, id), ["Item not back yet", "Olivia Owner says that 1 × Tent is not back yet. The shelf is empty."]);
    assert.equal(await rpc(alice, "item_availability", { p_item_id: tent, p_from: inHours(1), p_until: inHours(2) }), 2);
    assert.equal(await rpcError(owner, "reopen_rental", { p_request_id: id }), "invalid_state");
    await rpc(alice, "complete_request", { p_request_id: id });
  });

  it("gives more time for an item that the owner has deleted since", async () => {
    const id = await rent(1);
    const change = await rpc<string>(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(30) });
    await owner.client.from("items").delete().eq("id", tent);
    await rpc(owner, "answer_change", { p_change_id: change, p_agree: true });
    assert.deepEqual(await news(alice, id), ["More time approved", "1 × Tent: until {time}."]);
    await rpc(alice, "complete_request", { p_request_id: id });
  });

  it("closes a question for more time that nobody has answered", async () => {
    const { data } = await owner.client.from("items").insert({ name: "Tent", quantity: 1 }).select("id").single();
    tent = data!.id;
    const id = await rent(1);
    const change = await rpc<string>(alice, "ask_for_more_time", { p_request_id: id, p_until: inHours(30) });
    await admin.from("request_changes").update({ ends_at: inHours(-0.1) }).eq("id", change);
    await admin.rpc("run_reminders");
    assert.equal(await waitsFor(id), null);
    const { data: closed } = await alice.client.from("request_changes").select("answer").eq("id", change).single();
    assert.deepEqual(closed, { answer: "closed" });
    await rpc(alice, "complete_request", { p_request_id: id });
    await owner.client.from("items").delete().eq("id", tent);
  });
});

describe("shared files", () => {
  let folderId: string;
  let subfolderId: string;
  let fileId: string;
  let content: Buffer;

  async function upload(name: string, bytes: Buffer, folder: string | null): Promise<string> {
    const chunkSize = 512 * 1024;
    const count = Math.ceil(bytes.length / chunkSize);
    const id = await rpc(owner, "create_file", {
      p_name: name,
      p_mime_type: "application/octet-stream",
      p_size_bytes: bytes.length,
      p_chunk_count: count,
      p_folder_id: folder,
    });
    for (let i = 0; i < count; i++) {
      await rpc(owner, "put_file_chunk", {
        p_file_id: id,
        p_idx: i,
        p_data_base64: bytes.subarray(i * chunkSize, (i + 1) * chunkSize).toString("base64"),
      });
    }
    await rpc(owner, "finish_file", { p_file_id: id });
    return id;
  }

  async function download(device: Device, id: string): Promise<Buffer> {
    const { data: file, error } = await device.client.from("files").select("chunk_count").eq("id", id).single();
    if (error) throw new Error(error.message);
    const parts: Buffer[] = [];
    for (let i = 0; i < file!.chunk_count; i++) {
      parts.push(Buffer.from(await rpc<string>(device, "read_file_chunk", { p_file_id: id, p_idx: i }), "base64"));
    }
    return Buffer.concat(parts);
  }

  before(async () => {
    folderId = await rpc(owner, "create_folder", { p_name: "Scores" });
    subfolderId = await rpc(owner, "create_folder", { p_name: "Bach", p_parent_id: folderId });
    content = randomBytes(1_300_000); // three chunks
    fileId = await upload("suite.pdf", content, subfolderId);
  });

  it("refuses incomplete uploads and uploads by members", async () => {
    const id = await rpc(owner, "create_file", {
      p_name: "half.bin",
      p_mime_type: "application/octet-stream",
      p_size_bytes: 600_000,
      p_chunk_count: 2,
    });
    await rpc(owner, "put_file_chunk", { p_file_id: id, p_idx: 0, p_data_base64: randomBytes(524_288).toString("base64") });
    assert.equal(await rpcError(owner, "finish_file", { p_file_id: id }), "upload_incomplete");
    assert.equal(
      await rpcError(alice, "create_file", { p_name: "x", p_mime_type: "a/b", p_size_bytes: 1, p_chunk_count: 1 }),
      "not_allowed",
    );
  });

  it("shows members nothing until shared", async () => {
    const { data } = await alice.client.from("files").select("id");
    assert.deepEqual(data, []);
    assert.equal(await rpcError(alice, "read_file_chunk", { p_file_id: fileId, p_idx: 0 }), "not_allowed");
    const { error } = await alice.client.from("file_chunks").select("*");
    assert.ok(error, "chunks are never directly readable");
  });

  it("shares a folder with everything inside it, intact", async () => {
    assert.equal(
      await rpcError(owner, "share_with", { p_user_ids: [bobId], p_folder_id: folderId }),
      "member_lacks_feature",
    );
    assert.equal(await rpc(owner, "share_with", { p_user_ids: [aliceId], p_folder_id: folderId }), 1);

    const { data: grants } = await alice.client.from("file_grants").select("folder:folders(name)");
    assert.deepEqual(grants, [{ folder: { name: "Scores" } }]);
    const { data: sub } = await alice.client.from("folders").select("name").eq("parent_id", folderId);
    assert.deepEqual(sub, [{ name: "Bach" }]);

    const downloaded = await download(alice, fileId);
    assert.equal(downloaded.length, content.length);
    assert.ok(downloaded.equals(content), "downloaded bytes match the upload");

    const { data: views } = await owner.client.from("file_views").select("user_id").eq("file_id", fileId);
    assert.deepEqual(views, [{ user_id: aliceId }]);

    // Bob, without a share, still cannot read it.
    assert.equal(await rpcError(bob, "read_file_chunk", { p_file_id: fileId, p_idx: 0 }), "not_allowed");
  });

  it("stops access when a share expires or is removed", async () => {
    const { data: grant } = await admin.from("file_grants").select("id").eq("user_id", aliceId).single();
    await admin.from("file_grants").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", grant!.id);
    assert.equal(await rpcError(alice, "read_file_chunk", { p_file_id: fileId, p_idx: 0 }), "not_allowed");

    await rpc(owner, "share_with", { p_user_ids: [aliceId], p_file_id: fileId, p_expires_at: inHours(1) });
    assert.ok((await download(alice, fileId)).equals(content));
    const { data: fileGrant } = await owner.client.from("file_grants").select("id").eq("file_id", fileId).single();
    await rpc(owner, "revoke_file_grant", { p_grant_id: fileGrant!.id });
    assert.equal(await rpcError(alice, "read_file_chunk", { p_file_id: fileId, p_idx: 0 }), "not_allowed");
  });

  it("tells the owner who downloads what, when and on which phone", async () => {
    await rpc(owner, "share_with", { p_user_ids: [aliceId], p_file_id: fileId });
    const { data: phone } = await alice.client.from("device_sessions").select("device_name").eq("user_id", aliceId).single();
    await admin.from("file_views").delete().eq("user_id", aliceId);
    await download(alice, fileId);
    const downloads = async (device: Device) =>
      (await device.client
        .from("file_views")
        .select("file_name, device_name, signed_in_at, viewed_at, finished_at, file:files(name), user:profiles!user_id(display_name:called)")
        .order("viewed_at", { ascending: false })).data as any[];
    const [whole] = await downloads(owner);
    assert.deepEqual([whole.file_name, whole.file.name, whole.user.display_name], ["suite.pdf", "suite.pdf", "Alice"]);
    assert.equal(whole.device_name, phone!.device_name);
    assert.ok(Date.parse(whole.signed_in_at) < Date.parse(whole.viewed_at) && Date.parse(whole.viewed_at) <= Date.parse(whole.finished_at));
    assert.deepEqual(await downloads(alice), []);

    // The app asks for a part again when the answer was lost on its way. That is still the same download.
    const first = () => rpc(alice, "read_file_chunk", { p_file_id: fileId, p_idx: 0 });
    const earlier = async (minutes: number) => {
      for (const { viewed_at } of await downloads(owner)) {
        const before = new Date(Date.parse(viewed_at) - minutes * 60_000).toISOString();
        await admin.from("file_views").update({ viewed_at: before }).eq("user_id", aliceId).eq("viewed_at", viewed_at);
      }
    };
    await first();
    assert.equal((await downloads(owner)).length, 1);
    await earlier(2);
    await first(); // broken off, and asked for again a little later
    await earlier(2);
    await first();
    const list = await downloads(owner);
    assert.deepEqual(list.map((d) => d.finished_at !== null), [false, true]);
    await earlier(5);
    await first(); // anew
    assert.equal((await downloads(owner)).length, 3);
    // Nobody gets around the list by leaving out the first part.
    await admin.from("file_views").delete().eq("user_id", aliceId);
    for (const p_idx of [1, 2, 1]) await rpc(alice, "read_file_chunk", { p_file_id: fileId, p_idx });
    assert.deepEqual((await downloads(owner)).map((d) => d.file_name), ["suite.pdf"]);
    await admin.from("file_views").delete().eq("user_id", aliceId);
    // What the owner opens is not in the list.
    await download(owner, fileId);
    assert.deepEqual(await downloads(owner), []);

    // The list outlives the file.
    const gone = await upload("old.txt", randomBytes(100), null);
    await rpc(owner, "share_with", { p_user_ids: [aliceId], p_file_id: gone });
    await download(alice, gone);
    await owner.client.from("files").delete().eq("id", gone);
    const [last] = await downloads(owner);
    assert.deepEqual([last.file_name, last.file], ["old.txt", null]);
  });

  it("shows a hidden file only to the people who are chosen for it", async () => {
    await admin.from("file_grants").delete().eq("user_id", aliceId);
    await rpc(owner, "share_with", { p_user_ids: [aliceId], p_folder_id: folderId });
    const sees = async () => ((await alice.client.from("files").select("name").order("name")).data ?? []).map((f) => f.name);
    assert.deepEqual(await sees(), ["suite.pdf"]);
    const through = (target: Record<string, string>) => rpc<any[]>(owner, "seen_through_folders", target);
    assert.deepEqual((await through({ p_file_id: fileId })).map((p) => [p.name, p.folder_name]), [["Alice", "Scores"]]);
    const features = (list: string[]) => rpc(owner, "owner_update_account", { p_user_id: aliceId, p_features: list });
    await features(["rooms"]);
    assert.deepEqual([await sees(), await through({ p_file_id: fileId })], [[], []], "without the function Files, she sees nothing");
    await features(["rooms", "files", "location", "rentals"]);

    // A file that is hidden from the start, in a folder that is shared.
    const secret = await rpc(owner, "create_file", {
      p_name: "secret.txt", p_mime_type: "text/plain", p_size_bytes: 3, p_chunk_count: 1, p_folder_id: subfolderId, p_hidden: true,
    });
    await rpc(owner, "put_file_chunk", { p_file_id: secret, p_idx: 0, p_data_base64: Buffer.from("abc").toString("base64") });
    await rpc(owner, "finish_file", { p_file_id: secret });
    assert.deepEqual(await sees(), ["suite.pdf"]);
    assert.equal(await rpcError(alice, "read_file_chunk", { p_file_id: secret, p_idx: 0 }), "not_allowed");
    await rpc(owner, "share_with", { p_user_ids: [aliceId], p_file_id: secret });
    assert.deepEqual(await sees(), ["secret.txt", "suite.pdf"]);

    // Hidden later, and shown again.
    assert.equal(await rpcError(alice, "set_hidden", { p_hidden: false, p_file_id: fileId }), "not_allowed");
    await rpc(owner, "set_hidden", { p_hidden: true, p_file_id: fileId });
    assert.deepEqual(await sees(), ["secret.txt"]);
    assert.equal(await rpcError(alice, "read_file_chunk", { p_file_id: fileId, p_idx: 0 }), "not_allowed");
    assert.deepEqual((await through({ p_file_id: fileId })).map((p) => p.name), ["Alice"], "who would see it");
    await rpc(owner, "set_hidden", { p_hidden: false, p_file_id: fileId });

    // A hidden folder: nothing from outside reaches in, but it can be shared itself.
    await rpc(owner, "set_hidden", { p_hidden: true, p_folder_id: subfolderId });
    assert.deepEqual(await sees(), ["secret.txt"]);
    const folders = async () => ((await alice.client.from("folders").select("name").order("name")).data ?? []).map((f) => f.name);
    assert.deepEqual(await folders(), ["Scores"]);
    assert.deepEqual(await through({ p_file_id: fileId }), []);
    assert.deepEqual((await through({ p_folder_id: subfolderId })).map((p) => p.name), ["Alice"]);
    await rpc(owner, "share_with", { p_user_ids: [aliceId], p_folder_id: subfolderId });
    assert.deepEqual(await sees(), ["secret.txt", "suite.pdf"]);
    assert.deepEqual(await folders(), ["Bach", "Scores"]);
    await rpc(owner, "set_hidden", { p_hidden: false, p_folder_id: subfolderId });
  });

  it("reports storage use to the owner only", async () => {
    const usage = await rpc(owner, "storage_usage");
    assert.ok(usage.file_bytes >= content.length);
    assert.equal(await rpcError(alice, "storage_usage"), "not_allowed");
  });
});

describe("meetings", () => {
  const MEI = { username: "mei", password: "mei-password-1" };
  const NEW_YORK = "America/New_York"; // the owner
  const TOKYO = "Asia/Tokyo"; // Mei
  const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
  const HOURS = [{ weekdays: EVERY_DAY, starts: "09:00", ends: "17:00" }];
  type Free = { starts_at: string; there: string };

  let mei: Device;

  const settings = (values: Record<string, unknown> = {}) => ({
    p_hours: HOURS,
    p_days_off: [],
    p_timezone: NEW_YORK,
    p_max_minutes: 60,
    p_notice_minutes: 0,
    ...values,
  });
  const freeTimes = async (who: Device, minutes = 30): Promise<Free[]> =>
    (await rpc(who, "meeting_times", { p_minutes: minutes })).times;
  const book = (who: Device, startsAt: string, values: Record<string, unknown> = {}) =>
    ({ p_starts_at: startsAt, p_minutes: 30, p_purpose: "Thesis draft", p_meet_by: "video", ...values });
  // What a phone in this time zone makes of a text.
  const shown = (body: string, zone: string) => fillTimes(body, zone, (ms) => clock(new Date(ms), zone).iso);
  // The notification about a request, on such a phone. It must be the only one with this title.
  const told = async (who: Device, requestId: string, title: string, zone = NEW_YORK): Promise<string> => {
    const { data } = await who.client.from("notifications").select("title, body").eq("request_id", requestId).eq("title", title);
    assert.equal(data!.length, 1, `${data!.length} notifications "${title}"`);
    return shown(data![0].body!, zone);
  };
  const later = (when: string, minutes: number) => new Date(Date.parse(when) + minutes * 60_000).toISOString();
  // "Fri 25 Dec, 23:00"
  const at = (when: string, zone: string) => `${clock(when, zone).day}, ${clock(when, zone).time}`;
  // "Fri 25 Dec, 23:00–23:30", or with both days when it goes past midnight.
  const range = (when: string, minutes: number, zone: string) => {
    const end = later(when, minutes);
    const sameDay = clock(when, zone).day === clock(end, zone).day;
    return sameDay ? `${at(when, zone)}–${clock(end, zone).time}` : `${at(when, zone)} – ${at(end, zone)}`;
  };
  // The time in another place, next to the time here: "23:00", or "Fri 10:00" if it is another day there.
  const elsewhere = (when: string, zone: string, here = NEW_YORK) => {
    const { day, time } = clock(when, zone);
    return day === clock(when, here).day ? time : `${day.slice(0, 3)} ${time}`;
  };

  before(async () => {
    const { status, body } = await accountsFunction(owner, {
      action: "create",
      username: MEI.username,
      password: MEI.password,
      display_name: "Mei",
      features: ["meetings", "rooms", "files"],
    });
    assert.equal(status, 200, JSON.stringify(body));
    mei = await signIn(MEI.username, MEI.password, true, TOKYO);
  });

  it("knows the time zone of every phone", async () => {
    const zones = async () => {
      const { data } = await admin.from("profiles").select("username, timezone").order("username");
      return Object.fromEntries(data!.map((p) => [p.username, p.timezone]));
    };
    assert.deepEqual(await zones(), { alice: NEW_YORK, bob: NEW_YORK, mei: TOKYO, owner: NEW_YORK });
    // Travelling, and a name that no list has.
    await rpc(mei, "register_device", { p_device_id: mei.deviceId, p_timezone: "Europe/London" });
    assert.equal((await zones()).mei, "Europe/London");
    await rpc(mei, "register_device", { p_device_id: mei.deviceId, p_timezone: "Mars/Olympus" });
    assert.equal((await zones()).mei, "Europe/London");
    await rpc(mei, "register_device", { p_device_id: mei.deviceId, p_timezone: TOKYO });
  });

  it("tells members nothing about where the owner's phone is", async () => {
    // Without hours there is no clock of the owner's that they may know.
    await rpc(owner, "register_device", { p_device_id: owner.deviceId, p_timezone: "Europe/Paris" });
    const { data: room } = await owner.client.from("rooms").select("id").single();
    const [starts_at, ends_at] = [inHours(50), inHours(51)];
    const visit = await rpc(mei, "submit_room_request", {
      p_room_id: room!.id, p_starts_at: starts_at, p_ends_at: ends_at, p_purpose: "Tour", p_visitor_count: 1,
    });
    await rpc(owner, "approve_room_request", { p_request_id: visit });
    const { data } = await mei.client.from("notifications").select("body").eq("request_id", visit).single();
    assert.match(data!.body!, /^Studio A is unlocked \{time \d+ \d+\}\.$/);
    assert.equal(await told(mei, visit, "Room request approved", TOKYO), `Studio A is unlocked ${range(starts_at, 60, TOKYO)}.`);
    // Asking about a meeting that does not exist.
    const { timezone, ...there } = await rpc(mei, "there", { p_meeting: { request_id: visit, starts_at, ends_at, meet_by: "phone" } });
    assert.deepEqual([timezone, there.starts_at, there.ends_at], [null, null, null]);
    await rpc(owner, "register_device", { p_device_id: owner.deviceId, p_timezone: NEW_YORK });
  });

  it("offers nothing until the owner sets the hours, and only the owner can", async () => {
    const before = await rpc(mei, "meeting_times", { p_minutes: 30 });
    assert.deepEqual([before.has_hours, before.timezone, before.times], [false, null, []]);
    assert.equal(await rpcError(mei, "save_meeting_settings", settings()), "not_allowed");

    const wrong = {
      invalid_timezone: { p_timezone: "Mars/Olympus" },
      invalid_duration: { p_max_minutes: 5 },
      invalid_notice: { p_notice_minutes: -1 },
      invalid_days_off: { p_days_off: [{ first: "2027-01-05", last: "2027-01-04" }] },
    };
    for (const [code, values] of Object.entries(wrong)) {
      assert.equal(await rpcError(owner, "save_meeting_settings", settings(values)), code);
    }
    for (const block of [
      { weekdays: [], starts: "09:00", ends: "17:00" },
      { weekdays: [8], starts: "09:00", ends: "17:00" },
      { weekdays: [1], starts: "09:00" },
      { weekdays: [1], starts: "25:00", ends: "26:00" },
      "Monday",
    ]) {
      assert.equal(await rpcError(owner, "save_meeting_settings", settings({ p_hours: [block] })), "invalid_hours");
    }

    // Days off that are over are not kept.
    await rpc(owner, "save_meeting_settings", settings({
      p_hours: [{ weekdays: [5, 1, 1], starts: "9:00", ends: "24:00" }],
      p_days_off: [{ first: "2099-01-01", last: "2099-01-02" }, { first: "2020-01-01", last: "2020-01-02" }],
    }));
    const { data } = await owner.client.from("meeting_settings").select("hours, days_off, timezone").single();
    assert.deepEqual(data, {
      hours: [{ weekdays: [1, 5], starts: "09:00", ends: "00:00" }],
      days_off: [{ first: "2099-01-01", last: "2099-01-02" }],
      timezone: NEW_YORK,
    });
    assert.deepEqual((await mei.client.from("meeting_settings").select("*")).data, []);
  });

  it("offers the free times of the next 60 days on both clocks", async () => {
    await rpc(owner, "save_meeting_settings", settings({ p_notice_minutes: 120 }));
    const answer = await rpc(mei, "meeting_times", { p_minutes: 30 });
    assert.deepEqual(
      [answer.owner_name, answer.timezone, answer.max_minutes, answer.minutes, answer.has_hours],
      ["Olivia Owner", NEW_YORK, 60, 30, true],
    );
    const times: Free[] = answer.times;
    assert.ok(times.length > 59 * 15 && times.length <= 61 * 16, `${times.length} times`);
    for (const t of times) {
      const here = clock(t.starts_at, NEW_YORK);
      assert.equal(t.there, here.iso);
      assert.ok(here.time >= "09:00" && here.time <= "16:30", here.time);
      assert.match(here.time, /:(00|30)$/);
    }
    assert.ok(Date.parse(times[0].starts_at) > Date.now() + 119 * 60_000, "two hours to answer");
    assert.ok(Date.parse(times.at(-1)!.starts_at) > Date.now() + 58 * 86_400_000, "two months ahead");

    // Longer meetings end within the hours; the shortest ones start every quarter.
    assert.ok((await freeTimes(mei, 60)).every((t) => clock(t.starts_at, NEW_YORK).time <= "16:00"));
    assert.ok((await freeTimes(mei, 15)).some((t) => t.there.endsWith(":45")));
    assert.equal((await rpc(mei, "meeting_times", { p_minutes: 240 })).minutes, 60);
  });

  it("keeps the hours on the owner's clock when daylight saving starts or ends", async () => {
    // The next day on which New York's clocks change, but not one of the days around today.
    const offset = (day: Date) => Date.parse(`${clock(day, NEW_YORK).iso}Z`) - day.getTime();
    const change = new Date(Date.now() + 3 * 86_400_000);
    change.setUTCHours(12, 0, 0, 0);
    while (offset(change) === offset(new Date(change.getTime() + 86_400_000))) change.setUTCDate(change.getUTCDate() + 1);
    const { data, error } = await admin.rpc("free_meeting_starts", {
      p_minutes: 60,
      p_from: new Date(change.getTime() - 2 * 86_400_000).toISOString(),
      p_until: new Date(change.getTime() + 2 * 86_400_000).toISOString(),
    });
    assert.equal(error, null);
    const first = (data as string[]).filter((t) => clock(t, NEW_YORK).time === "09:00");
    const inUtc = new Set(first.map((t) => clock(t, "UTC").time));
    assert.equal(first.length, 4);
    assert.deepEqual([...inUtc].sort(), ["13:00", "14:00"]);
  });

  it("follows hours past midnight, and leaves days off out", async () => {
    const day = clock(new Date(Date.now() + 3 * 86_400_000), NEW_YORK).iso.slice(0, 10);
    const night = [{ weekdays: EVERY_DAY, starts: "22:00", ends: "01:00" }];
    await rpc(owner, "save_meeting_settings", settings({ p_hours: night }));
    const on = async () => (await freeTimes(mei, 60)).map((t) => t.there).filter((t) => t.startsWith(day));
    assert.deepEqual(await on(), ["00:00", "22:00", "22:30", "23:00", "23:30"].map((t) => `${day}T${t}`));
    await rpc(owner, "save_meeting_settings", settings({ p_hours: night, p_days_off: [{ first: day, last: day }] }));
    assert.deepEqual(await on(), []);
    await rpc(owner, "save_meeting_settings", settings());
  });

  it("takes every time that it offers, also one that ends on the next day", async () => {
    await rpc(owner, "save_meeting_settings", settings({ p_hours: [{ weekdays: EVERY_DAY, starts: "00:00", ends: "00:00" }] }));
    const late = (await freeTimes(mei, 60)).filter((t) => t.there.endsWith("T23:30"));
    assert.ok(late.length > 57, `${late.length} times`);
    const request = await rpc(mei, "submit_meeting_request", book(mei, late[5].starts_at, { p_minutes: 60 }));
    await rpc(mei, "cancel_request", { p_request_id: request });
    await rpc(owner, "save_meeting_settings", settings());
  });

  let meeting: string; // Mei's
  let asked: string; // when it starts

  it("books a free time and tells the owner on both clocks", async () => {
    const free = await freeTimes(mei);
    asked = free[40].starts_at;
    const wrong: Record<string, Record<string, unknown>> = {
      purpose_required: { p_purpose: " " },
      invalid_meet_by: { p_meet_by: "pigeon" },
      invalid_duration: { p_minutes: 90 },
      time_not_free: { p_starts_at: later(asked, 10) },
    };
    for (const [code, values] of Object.entries(wrong)) {
      assert.equal(await rpcError(mei, "submit_meeting_request", book(mei, asked, values)), code);
    }
    const night = new Date(Date.parse(asked) + 12 * 3_600_000).toISOString();
    assert.equal(await rpcError(mei, "submit_meeting_request", book(mei, night)), "time_not_free");

    meeting = await rpc(mei, "submit_meeting_request", book(mei, asked, { p_details: " https://meet.example/mei " }));
    assert.equal(
      await told(owner, meeting, "Meeting request"),
      `Mei · ${range(asked, 30, NEW_YORK)} (${elsewhere(asked, TOKYO)} in Tokyo) · video call`,
    );

    // Each sees the other's clock.
    const details = async (who: Device) =>
      (await who.client.from("meeting_requests").select("details, there").eq("request_id", meeting).single()).data as any;
    assert.deepEqual(await details(mei), {
      details: "https://meet.example/mei",
      there: { name: "Olivia Owner", timezone: NEW_YORK, starts_at: clock(asked, NEW_YORK).iso, ends_at: clock(later(asked, 30), NEW_YORK).iso },
    });
    assert.deepEqual((await details(owner)).there, {
      name: "Mei", timezone: TOKYO, starts_at: clock(asked, TOKYO).iso, ends_at: clock(later(asked, 30), TOKYO).iso,
    });
  });

  it("does not offer a time that someone asked for", async () => {
    await rpc(owner, "owner_update_account", { p_user_id: aliceId, p_features: ["rooms", "files", "location", "rentals", "meetings"] });
    const free = await freeTimes(alice);
    assert.ok(!free.some((t) => t.starts_at === asked));
    assert.equal(await rpcError(alice, "submit_meeting_request", book(alice, asked)), "time_not_free");
    // Two people at the same moment: one of them gets it.
    const same = free[50].starts_at;
    const answers = await Promise.all([alice, mei, alice, mei].map((who) => rpcError(who, "submit_meeting_request", book(who, same))));
    assert.deepEqual(answers.sort(), [null, "time_not_free", "time_not_free", "time_not_free"].sort());
    // Nobody can fill the whole calendar.
    let error: string | null = null;
    for (const t of free.slice(60, 70)) error ??= await rpcError(alice, "submit_meeting_request", book(alice, t.starts_at));
    assert.equal(error, "too_many_waiting");
    const { data } = await alice.client.from("requests").select("id").eq("kind", "meeting");
    for (const { id } of data!) await rpc(alice, "cancel_request", { p_request_id: id });
    assert.ok((await freeTimes(alice)).some((t) => t.starts_at === free[60].starts_at), "free again");
  });

  it("hides meetings from other members", async () => {
    assert.deepEqual((await alice.client.from("meeting_requests").select("request_id").eq("request_id", meeting)).data, []);
    assert.equal(await rpcError(alice, "meeting_check", { p_request_id: meeting, p_starts_at: asked, p_minutes: 30 }), "not_allowed");
    assert.equal(await rpcError(mei, "approve_meeting_request", { p_request_id: meeting }), "not_allowed");
    assert.equal(await rpcError(mei, "cancel_meeting", { p_request_id: meeting, p_reason: "x" }), "not_allowed");
    assert.equal(await rpcError(bob, "meeting_times", { p_minutes: 30 }), "not_allowed");
    assert.equal(await rpcError(bob, "submit_meeting_request", book(bob, asked)), "not_allowed");
    assert.ok((await anonClient().rpc("meeting_times", { p_minutes: 30 })).error, "anonymous calls must fail");
    const internal = {
      meeting_zone: {},
      on_clock: { p_ts: asked, p_timezone: TOKYO },
      fmt_ts: { p_ts: asked },
      free_meeting_starts: { p_minutes: 30, p_from: asked, p_until: later(asked, 60) },
    };
    for (const [name, args] of Object.entries(internal)) {
      assert.match((await rpcError(mei, name, args)) ?? "it works", /^permission denied/, name);
    }
  });

  it("answers only the phone that is signed in", async () => {
    const before = mei;
    mei = await signIn(MEI.username, MEI.password, true, TOKYO);
    const p_meeting = { request_id: meeting, starts_at: asked, ends_at: later(asked, 30), meet_by: "video" };
    assert.equal(await rpc(before, "there", { p_meeting }), null);
    assert.equal(await rpcError(before, "meeting_times", { p_minutes: 30 }), "not_allowed");
    assert.equal((await rpc(mei, "there", { p_meeting })).starts_at, clock(asked, NEW_YORK).iso);
  });

  it("tells the owner how far the clocks of the members are", async () => {
    const [tokyo, newYork] = [TOKYO, NEW_YORK].map((zone) => Date.parse(`${clock(new Date(), zone).iso}Z`));
    const minutes = (tokyo - newYork) / 60_000; // 14 hours, or 13 in summer
    // Alice has the owner's clock, and Bob may not book.
    assert.deepEqual(await rpc(owner, "member_clocks", { p_timezone: NEW_YORK }), [{ timezone: TOKYO, names: ["Mei"], minutes }]);
    assert.deepEqual(await rpc(owner, "member_clocks", { p_timezone: TOKYO }), [{ timezone: NEW_YORK, names: ["Alice"], minutes: -minutes }]);
    assert.equal(await rpcError(mei, "member_clocks", { p_timezone: NEW_YORK }), "not_allowed");
  });

  it("approves at another time, and says so on the member's clock", async () => {
    const other = later(asked, 60);
    const check = await rpc(owner, "meeting_check", { p_request_id: meeting, p_starts_at: other, p_minutes: 45 });
    assert.deepEqual(check, {
      there: { name: "Mei", timezone: TOKYO, starts_at: clock(other, TOKYO).iso, ends_at: clock(later(other, 45), TOKYO).iso },
      overlaps: [],
    });
    assert.equal(await rpcError(owner, "approve_meeting_request", { p_request_id: meeting, p_starts_at: inHours(-1) }), "window_in_past");
    await rpc(owner, "approve_meeting_request", { p_request_id: meeting, p_starts_at: other, p_minutes: 45, p_message: "See you!" });
    // The same text, before and after she has flown to London.
    for (const [zone, city] of [[TOKYO, "Tokyo"], ["Europe/London", "London"]]) {
      assert.equal(
        await told(mei, meeting, "Meeting approved for another time", zone),
        `With Olivia Owner: ${range(other, 45, zone)}, ${city} time. You asked for ${at(asked, zone)}. See you!`,
      );
    }
    const { data } = await mei.client
      .from("requests")
      .select("status, response, meeting:meeting_requests(starts_at, ends_at, asked_for)")
      .eq("id", meeting)
      .single();
    const { starts_at, ends_at, asked_for } = (data as any).meeting;
    assert.deepEqual([data!.status, data!.response], ["approved", "See you!"]);
    assert.deepEqual([starts_at, ends_at, asked_for].map(Date.parse), [other, later(other, 45), asked].map(Date.parse));
    // Approving it again changes nothing and tells nobody.
    assert.equal(await rpcError(owner, "approve_meeting_request", { p_request_id: meeting }), "not_pending");
  });

  it("warns about overlapping meetings, and moves an approved one", async () => {
    const free = await freeTimes(alice);
    const second = await rpc(alice, "submit_meeting_request", book(alice, free[80].starts_at));
    const onMei = { p_request_id: second, p_starts_at: later(asked, 75), p_minutes: 30 };
    const { overlaps } = await rpc(owner, "meeting_check", onMei);
    assert.deepEqual(overlaps.map((o: any) => [o.name, Date.parse(o.starts_at)]), [["Mei", Date.parse(later(asked, 60))]]);
    assert.equal(await rpcError(owner, "approve_meeting_request", onMei), "meeting_conflict");
    await rpc(owner, "approve_meeting_request", { p_request_id: second });
    // Alice is where the owner is, so her phone names no time zone.
    assert.equal(await told(alice, second, "Meeting approved"), `With Olivia Owner: ${range(free[80].starts_at, 30, NEW_YORK)}.`);

    await rpc(owner, "approve_meeting_request", { ...onMei, p_force: true });
    assert.equal(
      await told(alice, second, "Meeting moved"),
      `With Olivia Owner: ${range(onMei.p_starts_at, 30, NEW_YORK)}. It was ${at(free[80].starts_at, NEW_YORK)}.`,
    );
    await rpc(alice, "cancel_request", { p_request_id: second });
    assert.equal(await told(owner, second, "Meeting cancelled"), `Alice cancelled the meeting on ${range(onMei.p_starts_at, 30, NEW_YORK)}.`);
    assert.equal(await rpcError(owner, "approve_meeting_request", { ...onMei, p_minutes: 60 }), "not_pending");
  });

  it("lets the owner cancel an approved meeting with a reason", async () => {
    assert.equal(await rpcError(owner, "cancel_meeting", { p_request_id: meeting, p_reason: " " }), "reason_required");
    await rpc(owner, "cancel_meeting", { p_request_id: meeting, p_reason: "I am ill, sorry." });
    assert.equal(
      await told(mei, meeting, "Meeting cancelled", TOKYO),
      `Olivia Owner cancelled the meeting on ${range(later(asked, 60), 45, TOKYO)}, Tokyo time. I am ill, sorry.`,
    );
    assert.equal(await rpcError(owner, "cancel_meeting", { p_request_id: meeting, p_reason: "Again" }), "cannot_cancel");
    const declined = await rpc(mei, "submit_meeting_request", book(mei, asked));
    await rpc(owner, "reject_request", { p_request_id: declined, p_reason: "Exams." });
    assert.equal(await told(mei, declined, "Meeting request declined"), "Exams.");
  });

  const turn = async (id: string) => {
    const { data } = await owner.client
      .from("requests")
      .select("status, waits_for, response, meeting:meeting_requests(starts_at, asked_for), changes:request_changes(answer, by_owner)")
      .eq("id", id)
      .order("created_at", { referencedTable: "request_changes" })
      .single();
    return data as any;
  };
  const suggest = (who: Device, id: string, startsAt: string, more: Record<string, unknown> = {}) =>
    ({ p_request_id: id, p_starts_at: startsAt, p_minutes: 30, ...more });
  const same = (a: string | null, b: string) => assert.equal(a && Date.parse(a), Date.parse(b));

  it("goes back and forth until both agree on a time, and only then books it", async () => {
    const free = await freeTimes(mei);
    const [first, second, third] = [100, 110, 120].map((n) => free[n].starts_at);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, first));
    assert.deepEqual([(await turn(id)).status, (await turn(id)).waits_for], ["pending", "owner"]);

    // It does not suit the owner.
    assert.equal(await rpcError(owner, "suggest_meeting_time", suggest(owner, id, first)), "same_time");
    assert.equal(await rpcError(owner, "suggest_meeting_time", suggest(owner, id, inHours(-1))), "window_in_past");
    assert.equal(await rpcError(alice, "suggest_meeting_time", suggest(alice, id, second)), "request_not_found");
    const ofOwner = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, second, { p_minutes: 45, p_note: "I teach until then." }));
    assert.equal(
      await told(mei, id, "Another meeting time", TOKYO),
      `Olivia Owner suggests ${range(second, 45, TOKYO)}, Tokyo time instead of ${at(first, TOKYO)}. I teach until then.`,
    );
    assert.deepEqual([(await turn(id)).status, (await turn(id)).waits_for], ["pending", "member"]);
    const { data: change } = await mei.client.from("request_changes").select("there, note").eq("id", ofOwner).single();
    assert.deepEqual([(change as any).there.starts_at, (change as any).there.timezone], [clock(second, NEW_YORK).iso, NEW_YORK]);
    const others = (await freeTimes(alice)).map((t) => t.starts_at);
    assert.ok(others.includes(first) && !others.includes(second), "the time from before is free again, the new one is not");
    assert.deepEqual((await alice.client.from("request_changes").select("id").not("starts_at", "is", null)).data, []);

    // Nor does the new time suit her.
    assert.equal(await rpcError(owner, "answer_change", { p_change_id: ofOwner, p_agree: true }), "not_allowed");
    assert.equal(await rpcError(mei, "answer_change", { p_change_id: ofOwner, p_agree: false }), "needs_time");
    assert.equal(await rpcError(mei, "suggest_meeting_time", suggest(mei, id, later(third, 10))), "time_not_free");
    const ofMei = await rpc<string>(mei, "suggest_meeting_time", suggest(mei, id, third));
    assert.equal(
      await told(owner, id, "Another meeting time"),
      `Mei suggests ${range(third, 30, NEW_YORK)} (${elsewhere(third, TOKYO)} in Tokyo) instead of ${at(second, NEW_YORK)}.`,
    );
    // Pages that were open for a while.
    assert.equal(await rpcError(mei, "answer_change", { p_change_id: ofOwner, p_agree: true }), "not_open");
    assert.equal(await rpcError(owner, "approve_meeting_request", { p_request_id: id }), "time_changed");

    await rpc(owner, "answer_change", { p_change_id: ofMei, p_agree: true, p_note: "https://meet.example/olivia" });
    assert.equal(
      await told(mei, id, "Meeting confirmed", TOKYO),
      `With Olivia Owner: ${range(third, 30, TOKYO)}, Tokyo time. https://meet.example/olivia`,
    );
    const booked = await turn(id);
    assert.deepEqual([booked.status, booked.waits_for, booked.response], ["approved", null, "https://meet.example/olivia"]);
    same(booked.meeting.starts_at, third);
    same(booked.meeting.asked_for, first);
    assert.deepEqual(booked.changes, [{ answer: "replaced", by_owner: true }, { answer: "agreed", by_owner: false }]);
    moving = { id, at: third };
  });
  let moving: { id: string; at: string };

  it("moves a booked meeting only when the other one agrees", async () => {
    const { id, at: booked } = moving;
    const free = await freeTimes(mei);
    const [next, another] = [130, 140].map((n) => free[n].starts_at);
    assert.equal(await rpcError(mei, "suggest_meeting_time", suggest(mei, id, booked)), "same_time");
    const wish = await rpc<string>(mei, "suggest_meeting_time", suggest(mei, id, next, { p_note: "I have a class." }));
    assert.equal(
      await told(owner, id, "New time for a meeting"),
      `Mei would like to move the meeting from ${at(booked, NEW_YORK)} to ${range(next, 30, NEW_YORK)} (${elsewhere(next, TOKYO)} in Tokyo). I have a class.`,
    );
    const waiting = await turn(id);
    assert.deepEqual([waiting.status, waiting.waits_for], ["approved", "owner"]);
    same(waiting.meeting.starts_at, booked);
    const others = (await freeTimes(alice)).map((t) => t.starts_at);
    assert.ok(!others.includes(next) && !others.includes(booked), "both times are taken");
    // She sees them as free for this meeting.
    const mine = (await rpc(mei, "meeting_times", { p_minutes: 30, p_request_id: id })).times.map((t: Free) => t.starts_at);
    assert.ok(mine.includes(next) && mine.includes(booked));

    await rpc(owner, "answer_change", { p_change_id: wish, p_agree: false, p_note: "Sorry." });
    assert.equal(
      await told(mei, id, "Meeting time stays", TOKYO),
      `Olivia Owner cannot move the meeting. It stays at ${range(booked, 30, TOKYO)}, Tokyo time. Sorry.`,
    );
    same((await turn(id)).meeting.starts_at, booked);

    // The owner suggests a time at which Alice comes, by mistake and then knowingly.
    const hers = await rpc<string>(alice, "submit_meeting_request", book(alice, another));
    await rpc(owner, "approve_meeting_request", { p_request_id: hers });
    assert.equal(await rpcError(owner, "suggest_meeting_time", suggest(owner, id, another)), "meeting_conflict");
    const both = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, another, { p_force: true }));
    assert.equal((await turn(id)).waits_for, "member");
    await rpc(mei, "answer_change", { p_change_id: both, p_agree: true });
    assert.equal(await told(owner, id, "Meeting confirmed"), `With Mei: ${range(another, 30, NEW_YORK)} (${elsewhere(another, TOKYO)} in Tokyo).`);
    same((await turn(id)).meeting.starts_at, another);

    // A time that somebody else has got meanwhile. That the other one only wants to move does not matter.
    const late = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, next));
    await rpc(owner, "approve_meeting_request", { p_request_id: hers, p_starts_at: next, p_force: true });
    assert.equal(await rpcError(mei, "answer_change", { p_change_id: late, p_agree: true }), "time_not_free");
    const known = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, later(next, 15), { p_force: true }));
    const wishes = await rpc<string>(alice, "suggest_meeting_time", suggest(alice, hers, free[145].starts_at));
    await rpc(mei, "answer_change", { p_change_id: known, p_agree: true });
    await rpc(alice, "take_back_change", { p_change_id: wishes });

    // Taken back, and closed with the meeting.
    const again = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, later(next, 120)));
    assert.equal(await rpcError(mei, "take_back_change", { p_change_id: again }), "request_not_found");
    await rpc(owner, "take_back_change", { p_change_id: again });
    assert.equal((await turn(id)).waits_for, null);
    await rpc(owner, "suggest_meeting_time", suggest(owner, id, later(next, 180)));
    await rpc(owner, "cancel_meeting", { p_request_id: id, p_reason: "I am ill." });
    const over = await turn(id);
    assert.deepEqual([over.waits_for, over.changes.at(-1).answer], [null, "closed"]);
    assert.equal(await rpcError(mei, "suggest_meeting_time", suggest(mei, id, next)), "not_pending");
    await rpc(alice, "cancel_request", { p_request_id: hers });
  });

  it("goes back to what the other side has suggested last, when a suggestion is taken back", async () => {
    const free = await freeTimes(mei);
    const [first, second, third, fourth] = [150, 155, 160, 165].map((n) => free[n].starts_at);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, first));
    const answers = async () => {
      const { waits_for, changes } = await turn(id);
      return [waits_for, ...changes.map((c: { answer: string | null }) => c.answer)];
    };
    const ofMei = await rpc<string>(mei, "suggest_meeting_time", suggest(mei, id, second));
    await rpc(owner, "suggest_meeting_time", suggest(owner, id, third));
    const ofOwner = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, fourth));
    assert.deepEqual(await answers(), ["member", "replaced", "replaced", null]);
    await rpc(owner, "take_back_change", { p_change_id: ofOwner });
    assert.deepEqual(await answers(), ["owner", null, "replaced", "taken_back"]);
    assert.equal(await rpcError(owner, "approve_meeting_request", { p_request_id: id }), "time_changed");
    await rpc(mei, "take_back_change", { p_change_id: ofMei });
    assert.deepEqual(await answers(), ["owner", "taken_back", "replaced", "taken_back"]);

    const again = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, second));
    const other = await rpc<string>(mei, "suggest_meeting_time", suggest(mei, id, third));
    await rpc(mei, "take_back_change", { p_change_id: other });
    assert.deepEqual((await answers()).filter((_, i) => i === 0 || i > 3), ["member", null, "taken_back"]);
    await rpc(mei, "answer_change", { p_change_id: again, p_agree: true });
    same((await turn(id)).meeting.starts_at, second);

    // Once it is booked, nothing from before comes back.
    const move = await rpc<string>(mei, "suggest_meeting_time", suggest(mei, id, fourth));
    await rpc(mei, "take_back_change", { p_change_id: move });
    assert.deepEqual((await answers()).filter((_, i) => i === 0 || i > 3), [null, "agreed", "taken_back", "taken_back"]);
    await rpc(mei, "cancel_request", { p_request_id: id });
  });

  it("takes an approval from an older version of the app only for the time that was suggested last", async () => {
    const free = await freeTimes(mei);
    const [first, second] = [170, 180].map((n) => free[n].starts_at);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, first));
    await rpc(owner, "suggest_meeting_time", suggest(owner, id, second));
    assert.equal(await rpcError(owner, "approve_meeting_request", { p_request_id: id }), "time_changed");
    await rpc(mei, "suggest_meeting_time", suggest(mei, id, later(second, 60)));
    assert.equal(await rpcError(owner, "approve_meeting_request", { p_request_id: id, p_starts_at: second }), "time_changed");
    await rpc(owner, "approve_meeting_request", { p_request_id: id, p_starts_at: later(second, 60) });
    const booked = await turn(id);
    assert.deepEqual([booked.status, booked.waits_for, booked.changes.at(-1).answer], ["approved", null, "agreed"]);
    await rpc(mei, "cancel_request", { p_request_id: id });
  });

  it("closes what nobody has answered when the meeting is over", async () => {
    const free = await freeTimes(mei);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, free[190].starts_at));
    await rpc(owner, "approve_meeting_request", { p_request_id: id });
    const wish = await rpc<string>(mei, "suggest_meeting_time", suggest(mei, id, free[200].starts_at));
    await admin.from("meeting_requests").update({ starts_at: inHours(-2), ends_at: inHours(-1) }).eq("request_id", id);
    assert.equal(await rpcError(owner, "answer_change", { p_change_id: wish, p_agree: true }), "not_open");
    await admin.rpc("run_reminders");
    const over = await turn(id);
    assert.deepEqual([over.status, over.waits_for, over.changes.at(-1).answer], ["approved", null, "closed"]);
  });

  it("lets the owner decide again when a member has not answered in time", async () => {
    const free = await freeTimes(mei);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, free[190].starts_at));
    const change = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, free[200].starts_at));
    await admin.rpc("run_reminders");
    assert.equal((await turn(id)).waits_for, "member");
    await admin.from("request_changes").update({ starts_at: inHours(-2), ends_at: inHours(-1) }).eq("id", change);
    await admin.rpc("run_reminders");
    const back = await turn(id);
    assert.deepEqual([back.status, back.waits_for, back.changes.at(-1).answer], ["pending", "owner", "closed"]);
    await rpc(owner, "approve_meeting_request", { p_request_id: id });
    await rpc(mei, "cancel_request", { p_request_id: id });
  });

  it("does not go back and forth for ever", async () => {
    const free = await freeTimes(mei);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, free[190].starts_at));
    const [starts_at, ends_at] = [free[200].starts_at, later(free[200].starts_at, 30)];
    const { error } = await admin.from("request_changes").insert(Array.from({ length: 49 }, () => (
      { request_id: id, by_owner: false, starts_at, ends_at, instead_of: starts_at, answer: "taken_back", answered_at: inHours(0) })));
    assert.equal(error, null);
    await rpc(mei, "suggest_meeting_time", suggest(mei, id, starts_at));
    assert.equal(await rpcError(mei, "suggest_meeting_time", suggest(mei, id, free[210].starts_at)), "too_many_changes");
    await rpc(mei, "cancel_request", { p_request_id: id });
  });

  it("needs the function Meetings to agree to a time", async () => {
    const features = (list: string[]) => rpc(owner, "owner_update_account", { p_user_id: mei.userId, p_features: list });
    const free = await freeTimes(mei);
    const id = await rpc<string>(mei, "submit_meeting_request", book(mei, free[210].starts_at));
    const change = await rpc<string>(owner, "suggest_meeting_time", suggest(owner, id, free[220].starts_at));
    await features(["rooms", "files"]);
    assert.equal(await rpcError(mei, "answer_change", { p_change_id: change, p_agree: true }), "not_allowed");
    await features(["meetings", "rooms", "files"]);
    await rpc(mei, "answer_change", { p_change_id: change, p_agree: true });
    await rpc(mei, "cancel_request", { p_request_id: id });
  });

  it("reminds both, each on their own clock", async () => {
    await rpc(owner, "save_meeting_settings", settings({ p_hours: [{ weekdays: EVERY_DAY, starts: "00:00", ends: "00:00" }] }));
    const { starts_at } = (await freeTimes(mei, 15)).find((t) => Date.parse(t.starts_at) > Date.now() + 120_000)!;
    const soon = await rpc(mei, "submit_meeting_request", book(mei, starts_at, { p_minutes: 15, p_meet_by: "phone" }));
    await admin.rpc("run_reminders");
    assert.deepEqual((await mei.client.from("notifications").select("title").eq("request_id", soon)).data, [], "not before it is approved");
    await rpc(owner, "approve_meeting_request", { p_request_id: soon });
    for (let i = 0; i < 2; i++) assert.equal((await admin.rpc("run_reminders")).error, null);
    assert.equal(await told(mei, soon, "Meeting soon", TOKYO), `With Olivia Owner: ${range(starts_at, 15, TOKYO)}, Tokyo time.`);
    assert.equal(await told(owner, soon, "Meeting soon"), `With Mei: ${range(starts_at, 15, NEW_YORK)}.`);

    // From version 1.0.2 on, the phone does it itself.
    await rpc(mei, "register_device", { p_device_id: mei.deviceId, p_timezone: TOKYO, p_app_version: "1.0.2" });
    await admin.from("notifications").delete().eq("title", "Meeting soon");
    await admin.from("meeting_requests").update({ reminded_at: null }).eq("request_id", soon);
    assert.equal((await admin.rpc("run_reminders")).error, null);
    const { data: reminded } = await admin.from("notifications").select("user_id").eq("title", "Meeting soon");
    assert.deepEqual(reminded, [{ user_id: owner.userId }]);
    await rpc(mei, "register_device", { p_device_id: mei.deviceId, p_timezone: TOKYO });
    await rpc(owner, "save_meeting_settings", settings());
  });

  it("gives the times of everything else on the member's clock too", async () => {
    const { data: room } = await owner.client.from("rooms").select("id").single();
    const [from, until] = [inHours(30), inHours(32)];
    const visit = await rpc(mei, "submit_room_request", {
      p_room_id: room!.id, p_starts_at: from, p_ends_at: until, p_purpose: "Tour", p_visitor_count: 1,
    });
    assert.equal(await told(owner, visit, "New room request"), `Mei · Studio A · ${range(from, 120, NEW_YORK)} · 1 visitor(s)`);
    await rpc(owner, "approve_room_request", { p_request_id: visit });
    assert.equal(
      await told(mei, visit, "Room request approved", TOKYO),
      `Studio A is unlocked ${range(from, 120, TOKYO)}, Tokyo time.`,
    );

    const folder = await rpc(owner, "create_folder", { p_name: "For Mei" });
    await rpc(owner, "share_with", { p_user_ids: [mei.userId], p_folder_id: folder });
    await rpc(owner, "share_with", { p_user_ids: [mei.userId], p_folder_id: folder, p_expires_at: until });
    const { data: shared } = await mei.client.from("notifications").select("body").eq("title", "Shared with you").order("created_at");
    assert.deepEqual(shared!.map((n) => shown(n.body, TOKYO)), [
      "Folder: For Mei",
      `Folder: For Mei (until ${at(until, TOKYO)}, Tokyo time)`,
    ]);
    await owner.client.from("folders").delete().eq("id", folder);
  });

  it("gets along without knowing where a phone is", async () => {
    assert.equal((await admin.from("profiles").update({ timezone: null }).eq("id", mei.userId)).error, null);
    const { starts_at } = (await freeTimes(mei))[45];
    const request = await rpc(mei, "submit_meeting_request", book(mei, starts_at));
    assert.equal(await told(owner, request, "Meeting request"), `Mei · ${range(starts_at, 30, NEW_YORK)} · video call`);
    const { data } = await owner.client.from("meeting_requests").select("there").eq("request_id", request).single();
    assert.equal((data as any).there.timezone, NEW_YORK); // like the owner's, until it is known
    await rpc(mei, "cancel_request", { p_request_id: request });
    await rpc(mei, "register_device", { p_device_id: mei.deviceId, p_timezone: TOKYO });
  });

  it("keeps the hours when the owner travels, and tells members nothing about it", async () => {
    await rpc(owner, "register_device", { p_device_id: owner.deviceId, p_timezone: "Europe/London" });
    const answer = await rpc(alice, "meeting_times", { p_minutes: 30 });
    assert.equal(answer.timezone, NEW_YORK);
    assert.ok(answer.times.every((t: Free) => t.there === clock(t.starts_at, NEW_YORK).iso && t.there.slice(11) >= "09:00"));
    const { starts_at } = answer.times[30];
    const request = await rpc(alice, "submit_meeting_request", book(alice, starts_at));
    assert.equal(
      await told(owner, request, "Meeting request", "Europe/London"),
      `Alice · ${range(starts_at, 30, "Europe/London")} (${elsewhere(starts_at, NEW_YORK, "Europe/London")} in New York) · video call`,
    );
    await rpc(owner, "approve_meeting_request", { p_request_id: request });
    assert.equal(await told(alice, request, "Meeting approved"), `With Olivia Owner: ${range(starts_at, 30, NEW_YORK)}.`);
    const { data } = await alice.client.from("meeting_requests").select("there").eq("request_id", request).single();
    assert.equal((data as any).there.timezone, NEW_YORK);
    assert.deepEqual((await alice.client.from("profiles").select("timezone").eq("role", "owner")).data, []);
    await rpc(owner, "register_device", { p_device_id: owner.deviceId, p_timezone: NEW_YORK });
  });
});

describe("messages", () => {
  const TEXT = "The studio stays closed on Friday.\n\nPlease take your things home.";
  let messageId: string;
  const received = async (device: Device) =>
    (await device.client.from("message_recipients").select("message_id, confirmed_at, message:messages(body)")).data!;

  it("sends a text to the chosen members, and only to them", async () => {
    assert.equal(await rpcError(alice, "send_message", { p_user_ids: [bobId], p_body: "Hi" }), "not_allowed");
    assert.equal(await rpcError(owner, "send_message", { p_user_ids: [], p_body: "Hi" }), "no_members");
    assert.equal(await rpcError(owner, "send_message", { p_user_ids: [aliceId], p_body: " \n " }), "message_required");
    assert.equal(await rpcError(owner, "send_message", { p_user_ids: [aliceId], p_body: "x".repeat(4001) }), "text_too_long");
    assert.equal(await rpcError(owner, "send_message", { p_user_ids: [owner.userId], p_body: "Hi" }), "account_not_found");

    messageId = await rpc(owner, "send_message", { p_user_ids: [aliceId, aliceId], p_body: `  ${TEXT}\n` });
    assert.deepEqual(await received(alice), [{ message_id: messageId, confirmed_at: null, message: { body: TEXT } }]);
    assert.deepEqual(await received(bob), []);
    const { data: hidden } = await bob.client.from("messages").select("id");
    assert.deepEqual(hidden, []);
    const { data: news } = await alice.client.from("notifications").select("title, body, read_at").eq("message_id", messageId);
    assert.deepEqual(news, [{ title: "New message", body: TEXT, read_at: null }]);
  });

  it("knows who has confirmed", async () => {
    await rpc(bob, "confirm_message", { p_message_id: messageId }); // not sent to Bob
    assert.equal((await received(owner))[0].confirmed_at, null);

    await rpc(alice, "confirm_message", { p_message_id: messageId });
    const [{ confirmed_at }] = await received(owner);
    assert.ok(Math.abs(Date.now() - Date.parse(confirmed_at)) < 60_000);
    const { data: unread } = await alice.client.from("notifications").select("id").eq("message_id", messageId).is("read_at", null);
    assert.deepEqual(unread, []);

    await rpc(alice, "confirm_message", { p_message_id: messageId }); // again, for example after a lost connection
    assert.equal((await received(owner))[0].confirmed_at, confirmed_at);
  });

  it("goes away everywhere when the owner deletes it", async () => {
    const id = await rpc(owner, "send_message", { p_user_ids: [aliceId, bobId], p_body: "A mistake" });
    assert.equal(await rpcError(alice, "delete_message", { p_message_id: id }), "not_allowed");
    await rpc(owner, "delete_message", { p_message_id: id });
    assert.deepEqual(await received(bob), []);
    const { data: news } = await admin.from("notifications").select("id").eq("message_id", id);
    assert.deepEqual(news, []);
    await rpc(alice, "confirm_message", { p_message_id: id }); // still on the screen when it was deleted
    assert.equal(await rpcError(owner, "delete_message", { p_message_id: id }), "not_found");
  });

  it("is not for accounts that are disabled", async () => {
    await rpc(owner, "owner_set_active", { p_user_id: bobId, p_active: false });
    assert.equal(await rpcError(owner, "send_message", { p_user_ids: [aliceId, bobId], p_body: "Hi" }), "account_not_found");
    assert.deepEqual(await received(bob), []);
    await rpc(owner, "owner_set_active", { p_user_id: bobId, p_active: true });
    await new Promise((r) => setTimeout(r, 1100));
    bob = await signIn(BOB.username, BOB.password);
  });
});

describe("notifications and reminders", () => {
  it("marks notifications read", async () => {
    await rpc(alice, "mark_notifications_read");
    const { data } = await alice.client.from("notifications").select("id").is("read_at", null);
    assert.deepEqual(data, []);
  });

  it("reminds about visits starting soon and overdue rentals", async () => {
    const { data: room } = await owner.client.from("rooms").select("id").single();
    const id = await rpc(alice, "submit_room_request", {
      p_room_id: room!.id,
      p_starts_at: inHours(0.5),
      p_ends_at: inHours(0.9),
      p_purpose: "Quick check",
      p_visitor_count: 1,
    });
    await rpc(owner, "approve_room_request", { p_request_id: id, p_force: true });

    const { error } = await admin.rpc("run_reminders");
    assert.equal(error, null);
    const { data: notes } = await alice.client.from("notifications").select("title").eq("request_id", id);
    assert.ok(notes!.some((n) => n.title === "Room visit soon"));

    // Running again does not repeat the reminder.
    await admin.rpc("run_reminders");
    const { data: again } = await alice.client.from("notifications").select("title").eq("request_id", id);
    assert.equal(again!.filter((n) => n.title === "Room visit soon").length, 1);

    // An item that was picked up and not returned in time.
    const { data: item } = await owner.client.from("items").select("id").eq("name", "Tripod").single();
    const rental = await rpc(alice, "submit_rental_request", {
      p_item_id: item!.id,
      p_quantity: 1,
      p_pickup_at: inHours(0),
      p_return_at: inHours(2),
      p_purpose: "Short shoot",
      p_agreed_to_rules: true,
    });
    await rpc(owner, "approve_rental_request", { p_request_id: rental });
    await rpc(owner, "mark_rental_picked_up", { p_request_id: rental });
    const { error: timeError } = await admin
      .from("rental_requests")
      .update({ pickup_at: inHours(-3), return_at: inHours(-0.1) })
      .eq("request_id", rental);
    assert.equal(timeError, null);
    await admin.rpc("run_reminders");
    const { data: overdue } = await alice.client.from("notifications").select("title").eq("request_id", rental);
    assert.ok(overdue!.some((n) => n.title === "Rental overdue"));
    const { data: ownerNotes } = await owner.client.from("notifications").select("title, body").eq("request_id", rental);
    assert.ok(ownerNotes!.some((n) => n.title === "Rental overdue" && /Alice has 1 × Tripod/.test(n.body!)));
  });
});
