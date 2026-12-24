// Browser test of the main flows, run against the web build of the app with a
// fresh local database. It drives two "phones" (owner and member) side by side.
//
//   npm run db:reset
//   cd app && EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
//     EXPO_PUBLIC_SUPABASE_KEY=<PUBLISHABLE_KEY from npx supabase status> npx expo start --web
//   npm run test:web        (from the repository root, in another terminal)
//
// Needs Playwright with Chromium: npm install -g playwright && npx playwright install chromium
// Screenshots go to $SHOTS (default: a pizzicato-web-smoke folder in the temp directory).
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');
const ui = require('./ui.cjs');
const { step, tap, tapLast, fill, see, tab, shot } = ui;

function localStatus() {
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out.slice(out.indexOf('{')));
}

// The owner account is made once by hand in the dashboard; here, with the admin API.
async function createOwner() {
  const status = localStatus();
  const admin = createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.auth.admin.createUser({
    email: 'owner@pizzicato.invalid',
    password: 'owner-password-1',
    email_confirm: true,
    user_metadata: { display_name: 'Olivia' },
  });
  if (error) throw new Error(`Could not create the owner (run npm run db:reset first): ${error.message}`);
}

// Accounts, a room request and its approval, and the one-phone rule.
async function roomsAndDevices(browser) {
  const extra = [];
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  let current = owner;
  try {
    step('owner signs in');
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await see(owner, 'Nothing to decide');
    await shot(owner, 'inbox');

    step('owner creates an account for Alice');
    await tab(owner, 'People');
    await tap(owner, 'New account');
    await fill(owner, 'Username', 'alice');
    await fill(owner, 'Password', 'alice-password-1');
    await fill(owner, 'Name shown in the app', 'Alice');
    await tap(owner, 'Create account');
    await see(owner, 'alice-password-1');
    await shot(owner, 'credentials');
    await tap(owner, 'Done');
    await see(owner, '@alice');
    await shot(owner, 'account');
    await ui.back(owner);
    await see(owner, 'Alice');
    await shot(owner, 'people');

    step('owner adds a room');
    await tab(owner, 'Rooms');
    await tap(owner, 'Add room');
    await fill(owner, 'Name', 'Studio A');
    await fill(owner, 'Capacity, people (optional)', '6');
    await tap(owner, 'Save');
    await see(owner, 'Studio A');
    await shot(owner, 'rooms');

    step('Alice signs in and asks to enter the room');
    current = alice;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    await shot(alice, 'home');
    await tab(alice, 'Rooms');
    await see(alice, 'Studio A');
    await tap(alice, 'Request to enter');
    await see(alice, 'Number of visitors');
    await fill(alice, 'What is the visit for?', 'Band rehearsal');
    await fill(alice, 'Names of visitors (optional)', 'Bea, Cal');
    await tap(alice, 'Add item');
    await fill(alice, 'Item', 'Amplifier');
    await shot(alice, 'room-request');
    await tap(alice, 'Send request');
    await see(alice, 'Waiting');
    await shot(alice, 'request-sent');

    step('owner approves it');
    current = owner;
    await tab(owner, 'Requests');
    await see(owner, 'Studio A', 30000);
    await shot(owner, 'inbox-pending');
    await tap(owner, 'Studio A', false);
    await see(owner, 'Band rehearsal');
    await fill(owner, 'Message to the member (optional)', 'The key is in the box by the door.').catch(async (e) => {
      console.log('message field:', e.message);
    });
    await shot(owner, 'decide');
    await ui.tapLast(owner, 'Approve');
    await see(owner, 'Approved. The member has been notified.');
    await shot(owner, 'approved');

    step('Alice sees the approval');
    current = alice;
    await see(alice, 'unlocked', 70000);
    await shot(alice, 'approved');

    step('Alice signs in on a second phone; the first phone is signed out');
    const alice2 = await ui.phone(browser, 'alice2');
    extra.push(alice2);
    current = alice2;
    await ui.signIn(alice2, 'alice', 'alice-password-1');
    await alice2.waitForURL('**/member');
    current = alice;
    await see(alice, 'signed in on another phone', 75000);
    await shot(alice, 'replaced');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice, ...extra]) await page.context().close();
  }
}

// Location, rentals and shared files.
async function locationRentalsFiles(browser) {
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  let current = owner;
  try {
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');

    step('owner sets the location to share');
    await tab(owner, 'Location');
    await tap(owner, 'Set location');
    await fill(owner, 'Name, e.g. Home or Studio', 'Studio');
    await fill(owner, 'Address (optional)', '12 Main St, Springfield');
    await fill(owner, 'Latitude', '40.7128');
    await fill(owner, 'Longitude', '-74.006');
    await fill(owner, 'Note for members (optional)', 'Ring the bell twice');
    await shot(owner, 'set-location');
    await tap(owner, 'Share this location');
    await see(owner, '12 Main St');
    await shot(owner, 'location');

    step('Alice cannot see it yet, and asks');
    current = alice;
    await tab(alice, 'Location');
    await see(alice, "Ask to see the owner's location");
    await alice.getByText('12 Main St').filter({ visible: true }).count().then((n) => {
      if (n) throw new Error('location visible before approval');
    });
    await fill(alice, 'Reason (optional)', 'Dropping off the amplifier');
    await tap(alice, 'Send request');
    await see(alice, 'Waiting');
    await shot(alice, 'location-asked');

    step('owner approves the location request');
    current = owner;
    await tab(owner, 'Requests');
    await tap(owner, 'Location for', false);
    await see(owner, 'Dropping off the amplifier');
    await tapLast(owner, 'Approve');
    await see(owner, 'Approved. The member has been notified.');
    await shot(owner, 'location-approved');
    await ui.back(owner);

    step('Alice sees the location');
    current = alice;
    await tab(alice, 'Location');
    await see(alice, '12 Main St', 70000);
    await see(alice, 'Ring the bell twice');
    await shot(alice, 'location-visible');

    step('owner adds an item to rent');
    current = owner;
    await tab(owner, 'Items');
    await tap(owner, 'Add item');
    await fill(owner, 'Name', 'Cello');
    await fill(owner, 'Category (optional)', 'Instruments');
    await fill(owner, 'How many you have', '2');
    await fill(owner, 'Rules members must agree to (optional)', 'Return it in its case.');
    await shot(owner, 'item-edit');
    await tap(owner, 'Save');
    await see(owner, 'Cello');
    await shot(owner, 'items');

    step('Alice applies to borrow it');
    current = alice;
    await tab(alice, 'Rent');
    await tap(alice, 'Cello', false);
    await see(alice, 'Return it in its case.');
    await fill(alice, 'What do you need it for?', 'Concert on Friday');
    const agree = alice.getByRole('checkbox', { name: 'I agree to the rules above' }).filter({ visible: true }).first();
    console.log('agree checkbox found:', await agree.count());
    await agree.click();
    await shot(alice, 'rent-form');
    await tap(alice, 'Send application');
    await see(alice, 'Waiting');
    await shot(alice, 'rent-sent');
    await ui.back(alice);

    step('owner approves, then marks pickup and return');
    current = owner;
    await tab(owner, 'Requests');
    await tap(owner, '1 × Cello', false);
    await see(owner, 'Concert on Friday');
    await tapLast(owner, 'Approve');
    await see(owner, 'Approved. The member has been notified.');
    await tap(owner, 'Mark as picked up');
    await see(owner, 'Marked as picked up');
    await tap(owner, 'Mark as returned');
    await tapLast(owner, 'Returned');
    await see(owner, 'Marked as returned');
    await shot(owner, 'rental-done');
    await ui.back(owner);

    step('owner uploads a file and shares it with Alice');
    const content = crypto.randomBytes(900_000).toString('base64'); // 1.2 MB of text, 3 chunks
    await tab(owner, 'Files');
    await owner.getByLabel('Add', { exact: true }).filter({ visible: true }).first().click();
    const chooser = owner.waitForEvent('filechooser');
    await tap(owner, 'Upload a file (up to 25 MB)');
    await (await chooser).setFiles({ name: 'setlist.txt', mimeType: 'text/plain', buffer: Buffer.from(content) });
    await see(owner, 'setlist.txt', 60000);
    await shot(owner, 'files');
    await owner.getByLabel('More for setlist.txt', { exact: true }).filter({ visible: true }).first().click();
    await tap(owner, 'Share with members');
    await owner.getByRole('checkbox', { name: 'Alice' }).filter({ visible: true }).first().click();
    await tapLast(owner, 'Share');
    await see(owner, 'Shared with', 15000);
    await shot(owner, 'shared');

    step('Alice opens the file and gets the same bytes');
    current = alice;
    await tab(alice, 'Files');
    await see(alice, 'setlist.txt', 70000);
    const popup = alice.context().waitForEvent('page');
    await tap(alice, 'setlist.txt');
    const tabPage = await popup;
    const text = await tabPage.evaluate(() => fetch(location.href).then((r) => r.text()));
    if (text !== content) throw new Error(`file differs: got ${text.length} bytes, expected ${content.length}`);
    console.log(`file intact: ${text.length} bytes`);
    await shot(alice, 'files');

    step('owner sees that Alice opened it');
    current = owner;
    await owner.reload();
    await see(owner, 'Opened by', 30000);
    await shot(owner, 'opened-by');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice]) await page.context().close();
  }
}

// Staying signed in across a reload, declining with a reason, and signing out.
async function declineAndSignOut(browser) {
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  let current = owner;
  try {
    step('a saved sign-in survives a reload');
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await owner.reload();
    await owner.waitForURL('**/owner', { timeout: 30000 });
    await see(owner, 'To decide');

    step('Alice asks for the room; the owner declines with a reason');
    current = alice;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    await tab(alice, 'Rooms');
    await tap(alice, 'Request to enter');
    await fill(alice, 'What is the visit for?', 'Recording');
    await tap(alice, 'Send request');
    await see(alice, 'Waiting');
    current = owner;
    await see(owner, 'Recording', 30000).catch(() => undefined);
    await tap(owner, 'Studio A', false);
    await see(owner, 'Recording');
    await tap(owner, 'Decline');
    await fill(owner, 'Reason (the member sees this)', 'The room is being painted that day.');
    await tapLast(owner, 'Decline');
    await see(owner, 'Declined. The member has been notified.');
    current = alice;
    await see(alice, 'Reason: The room is being painted that day.', 70000);
    await shot(alice, 'declined');

    step('Alice signs out; a reload keeps her signed out');
    await ui.back(alice);
    await ui.tapLabel(alice, 'Settings');
    await tapLast(alice, 'Sign out');
    await see(alice, 'Sign in with the account you were given.');
    await alice.reload();
    await see(alice, 'Sign in with the account you were given.', 30000);
    await shot(alice, 'signed-out');

    step('she can sign in again');
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice]) await page.context().close();
  }
}

(async () => {
  await createOwner();
  const browser = await ui.chromium.launch();
  try {
    await roomsAndDevices(browser);
    await locationRentalsFiles(browser);
    await declineAndSignOut(browser);
    console.log('\nAll flows passed.');
  } catch {
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
