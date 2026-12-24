// End-to-end tests of the Pizzicato backend: sign-in rules, the four functions,
// and the security rules around them. Run with: npm test (resets the local database).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { before, describe, it } from "node:test";
import {
  accountsFunction,
  admin,
  anonClient,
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
    assert.deepEqual(me.profile.features.sort(), ["files", "location", "rentals", "rooms"]);
    const { data } = await admin.from("app_settings").select("timezone").single();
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

  it("reports storage use to the owner only", async () => {
    const usage = await rpc(owner, "storage_usage");
    assert.ok(usage.file_bytes >= content.length);
    assert.equal(await rpcError(alice, "storage_usage"), "not_allowed");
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
