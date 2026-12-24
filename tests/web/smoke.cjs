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
// SCHEME=dark runs it with the phone in dark mode.
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');
const ui = require('./ui.cjs');
const { step, tap, tapLast, fill, check, see, tab, shot } = ui;

function localStatus() {
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out.slice(out.indexOf('{')));
}

// Used only to prepare: it bypasses all security.
const status = localStatus();
const admin = createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

// The owner account is made once by hand in the dashboard; here, with the admin API.
async function createOwner() {
  const { error } = await admin.auth.admin.createUser({
    email: 'owner@pizzicato.invalid',
    password: 'owner-password-1',
    email_confirm: true,
    user_metadata: { display_name: 'Olivia' },
  });
  if (error) throw new Error(`Could not create the owner (run npm run db:reset first): ${error.message}`);
}

// Many notifications at once, for the long list.
async function sendNews(username, count) {
  const { data: profile } = await admin.from('profiles').select('id').eq('username', username).single();
  const news = Array.from({ length: count }, (_, i) => ({ user_id: profile.id, title: `News ${i + 1}` }));
  const { error } = await admin.from('notifications').insert(news);
  if (error) throw new Error(`Could not add notifications: ${error.message}`);
}

// Turns the minute wheel of a time row: by a tap on a number, then by scrolling.
async function turnMinuteWheel(page, row) {
  const chip = await ui.onTop(page, page.getByRole('button', { name: `${row} time`, exact: true }), `the ${row} time`);
  await chip.click();
  const wheel = page.getByRole('slider', { name: `${row} minute`, exact: true });
  await (await ui.onTop(page, wheel.getByText('02', { exact: true }), 'minute 02')).click();
  await chip.getByText(/:02$/).waitFor({ timeout: 5000 });
  // The number changes at once and the wheel follows. A browser can lose a turn made before it rests.
  await wheel.evaluate(async (node) => {
    const list = [...node.querySelectorAll('*')].find((n) => n.scrollHeight > n.clientHeight + 40);
    for (let last = -1, still = 0; still < 3; ) {
      await new Promise((resolve) => setTimeout(resolve, 60));
      still = list.scrollTop === last ? still + 1 : 0;
      last = list.scrollTop;
    }
  });
  await wheel.hover();
  await page.mouse.wheel(0, 3 * 36);
  await chip.getByText(/:05$/).waitFor({ timeout: 5000 });
  await shot(page, 'time-wheel');
  await chip.click();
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
    await see(owner, 'Nothing to Decide');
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
    await tap(alice, 'Request to Enter');
    await see(alice, 'Number of visitors');
    await turnMinuteWheel(alice, 'Starts');
    await fill(alice, 'What is the visit for?', 'Band rehearsal');
    await fill(alice, 'Names of visitors (optional)', 'Bea, Cal');
    await tap(alice, 'Add Item');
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
    await fill(owner, 'Message to the member (optional)', 'The key is in the box by the door.');
    await shot(owner, 'decide');
    await tapLast(owner, 'Approve');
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
    await tap(owner, 'Set Location');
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
    await see(alice, "Ask to See the Owner's Location");
    await alice.getByText('12 Main St').filter({ visible: true }).count().then((n) => {
      if (n) throw new Error('location visible before approval');
    });
    await fill(alice, 'Reason (optional)', 'Dropping off the amplifier');
    await tap(alice, 'Send Request');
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

    step('her phone keeps the main lists for the next start, but not the location');
    const saved = await ui.savedOnLeaving(alice);
    if (!saved.includes('Studio A')) throw new Error('the lists were not kept');
    if (saved.includes('12 Main St') || saved.includes('Ring the bell')) throw new Error('the location was kept');

    step('owner adds an item to rent, with a photo');
    current = owner;
    await tab(owner, 'Items');
    await tap(owner, 'Add item');
    const photoChooser = owner.waitForEvent('filechooser');
    await tap(owner, 'Add Photo');
    await (await photoChooser).setFiles({ name: 'cello.jpg', mimeType: 'image/jpeg', buffer: await ui.makePhoto(owner) });
    await see(owner, 'Change Photo');
    await fill(owner, 'Name', 'Cello');
    await fill(owner, 'Category (optional)', 'Instruments');
    await fill(owner, 'How many you have', '2');
    await fill(owner, 'Rules members must agree to (optional)', 'Return it in its case.');
    await shot(owner, 'item-edit');
    await tap(owner, 'Save');
    await see(owner, 'Cello');
    await ui.seePhoto(owner, 240); // lists load a small version
    await shot(owner, 'items');

    step('Alice applies to borrow it');
    current = alice;
    await tab(alice, 'Rent');
    await ui.seePhoto(alice, 240);
    await tap(alice, 'Cello', false);
    await see(alice, 'Return it in its case.');
    await ui.seePhoto(alice, 1024);
    await fill(alice, 'What do you need it for?', 'Concert on Friday');
    await check(alice, 'checkbox', 'I agree to the rules above');
    await shot(alice, 'rent-form');
    await tap(alice, 'Send Application');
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
    await tap(owner, 'Mark as Picked Up');
    await see(owner, 'Marked as picked up');
    await tap(owner, 'Mark as Returned');
    await see(owner, 'You can add a note');
    await tap(owner, 'Returned');
    await see(owner, 'Marked as returned');
    await shot(owner, 'rental-done');
    await ui.back(owner);

    step('owner uploads a file and shares it with Alice, who has the page of files open');
    await tab(alice, 'Files');
    await see(alice, 'Nothing Shared Yet');
    const content = crypto.randomBytes(900_000).toString('base64'); // 1.2 MB of text, 3 chunks
    await tab(owner, 'Files');
    await tap(owner, 'Add');
    const chooser = owner.waitForEvent('filechooser');
    await tap(owner, 'Upload a file (up to 25 MB)');
    await (await chooser).setFiles({ name: 'setlist.txt', mimeType: 'text/plain', buffer: Buffer.from(content) });
    await see(owner, 'setlist.txt', 60000);
    await shot(owner, 'files');
    await tap(owner, 'More for setlist.txt');
    await tap(owner, 'Share with members');
    await check(owner, 'checkbox', 'Alice');
    await tapLast(owner, 'Share');
    await see(owner, 'Shared with', 15000);
    await shot(owner, 'shared');

    step('Alice opens the file and gets the same bytes');
    current = alice;
    await see(alice, 'setlist.txt', 20000); // it came by itself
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

// Staying signed in across a reload, opening without a connection or a server,
// declining with a reason, long lists, and signing out.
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
    await tap(alice, 'Request to Enter');
    await fill(alice, 'What is the visit for?', 'Recording');
    await tap(alice, 'Send request');
    await see(alice, 'Waiting');

    await ui.back(alice);
    await tab(alice, 'Home');
    await see(alice, 'Waiting');

    step('her phone loses the connection; the app still opens with what it showed last');
    await ui.goOffline(alice);
    await alice.reload();
    await see(alice, 'Waiting', 60000);
    await see(alice, 'Still waiting for the server');
    await see(alice, 'This may be out of date', 30000);
    await shot(alice, 'offline');
    await tap(alice, 'Studio A', false);
    await see(alice, 'Recording');

    current = owner;
    await see(owner, 'Recording', 30000).catch(() => undefined);
    await tap(owner, 'Studio A', false);
    await see(owner, 'Recording');
    await tap(owner, 'Decline');
    await fill(owner, 'Reason (the member sees this)', 'The room is being painted that day.');
    await tapLast(owner, 'Decline');
    await see(owner, 'Declined. The member has been notified.');

    step('the connection is back, and with it the answer');
    current = alice;
    await ui.goOnline(alice);
    await see(alice, 'Reason: The room is being painted that day.', 30000);
    await ui.visibleText(alice, 'This may be out of date', false).waitFor({ state: 'hidden', timeout: 15000 });
    await shot(alice, 'declined');
    await ui.back(alice);
    await alice.waitForURL('**/member');

    step('the server is paused; the app says so and keeps her signed in');
    await ui.goOffline(alice, 540);
    await alice.reload();
    await see(alice, 'The server is not answering right now', 60000);
    await alice.waitForTimeout(2000); // by now it has asked three times who is signed in
    await see(alice, 'Studio A', 1000);
    await shot(alice, 'paused');
    await ui.goOnline(alice);
    await ui.savedOnLeaving(alice); // coming back to the app asks again at once
    await ui.visibleText(alice, 'The server is not answering', false).waitFor({ state: 'hidden', timeout: 15000 });

    step('a long list is drawn in pieces');
    await sendNews('alice', 100);
    await tap(alice, /^Notifications/);
    const news = alice.getByText(/^News \d+$/).filter({ visible: true });
    await news.first().waitFor();
    const first = await news.count();
    if (first >= 100) throw new Error('the whole list was drawn at once');
    for (let i = 0; i < 40 && (await news.count()) < 100; i++) {
      await news.last().scrollIntoViewIfNeeded();
      await alice.waitForTimeout(250);
    }
    if ((await news.count()) < 100) throw new Error(`the list stopped at ${await news.count()} rows`);
    console.log(`${first} rows at first, all 100 after scrolling`);
    await ui.back(alice);

    step('Alice chooses another app icon');
    const icon = (name) => alice.locator(`img[src*="app-icons/${name}"]`).filter({ visible: true }).first().waitFor();
    const chosen = (name) => alice.getByRole('radio', { name, checked: true }).waitFor();
    await ui.tapTwice(alice, 'Settings');
    await see(alice, 'Note'); // the default
    await icon('note_gold_on_black');
    // Screens underneath stay in the page, so a second one would show here.
    const opened = await alice.getByRole('button', { name: 'App Icon', includeHidden: true }).count();
    if (opened !== 1) throw new Error(`a double tap opened Settings ${opened} times`);
    await tap(alice, 'App Icon');
    await see(alice, 'The home screen shows the new icon a few seconds after you leave the app.');
    await chosen('Note');
    await tap(alice, 'Face');
    await chosen('Face');
    await tap(alice, 'Black on Gold');
    await icon('face_black_on_gold');
    await chosen('Face');
    await shot(alice, 'app-icon');
    await ui.back(alice);
    await see(alice, 'Face');
    await icon('face_black_on_gold');
    await shot(alice, 'settings');

    step('Alice signs out; a reload keeps her signed out');
    await tap(alice, 'Sign Out');
    await see(alice, 'Sign Out?');
    await tapLast(alice, 'Sign Out'); // the button in the confirmation
    await see(alice, 'Sign in with the account you were given.');
    await icon('face_black_on_gold'); // the choice stays with the phone
    if (await ui.savedOnLeaving(alice)) throw new Error('her lists are still on the phone');
    await alice.reload();
    await see(alice, 'Sign in with the account you were given.', 30000);
    await shot(alice, 'signed-out');

    step('she can sign in again');
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');

    step('days later, nothing is saved and the server is silent; she can still sign out');
    await ui.goOffline(alice, 'silent');
    await alice.addInitScript(() => {
      localStorage.removeItem('pizzicato.last-visit');
      const saved = JSON.parse(localStorage.getItem('pizzicato.sign-in'));
      localStorage.setItem('pizzicato.sign-in', JSON.stringify({ ...saved, expires_at: 1 }));
    });
    await alice.reload();
    await see(alice, 'Cannot Connect', 30000);
    await shot(alice, 'cannot-connect');
    await tap(alice, 'Sign Out');
    await see(alice, 'Sign in with the account you were given.', 5000);
    if (await alice.evaluate(() => localStorage.getItem('pizzicato.sign-in'))) throw new Error('she is still signed in');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice]) await page.context().close();
  }
}

// All parts on a fresh database, or one of them on what the last run left:
//   npm run test:web -- 3
(async () => {
  const parts = [roomsAndDevices, locationRentalsFiles, declineAndSignOut];
  const only = parts[Number(process.argv[2]) - 1];
  if (!only) await createOwner();
  const browser = await ui.chromium.launch();
  try {
    for (const part of only ? [only] : parts) await part(browser);
    console.log(only ? '\nThis part passed.' : '\nAll flows passed.');
  } catch {
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
