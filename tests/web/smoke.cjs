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
  for (let turn = 0; turn < 3 && (await chip.getByText(/:02$/).count()); turn++) {
    await page.mouse.wheel(0, 3 * 36);
    await chip.getByText(/:05$/).waitFor({ timeout: 2500 }).catch(() => undefined);
  }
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
    await tab(owner, 'Accounts');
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
    await shot(owner, 'accounts');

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

    step('owner searches for the place to share');
    await tab(owner, 'Location');
    await tap(owner, 'Set Location');
    await tap(owner, 'Share this location');
    await see(owner, 'Choose a place first.');
    await tap(owner, 'Choose on the Map or Search');
    await fill(owner, 'Search for a place or an address', 'nowhere');
    await see(owner, 'Nothing was found for “nowhere”.');
    await fill(owner, 'Search for a place or an address', 'hall');
    await see(owner, '12 Main St, Springfield');
    await shot(owner, 'place-search');
    await tap(owner, 'Town Hall');
    await see(owner, 'Town Hall');
    await shot(owner, 'place-found');
    await tap(owner, 'Choose This Place');
    await fill(owner, 'Name, e.g. Home or Studio', 'Studio');
    await fill(owner, 'Note (optional)', 'Ring the bell twice');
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
    await tap(alice, 'Show the large map');
    await see(alice, 'Open in Maps');
    await shot(alice, 'location-on-the-map');
    await ui.back(alice);

    step('her phone keeps the main lists for the next start, but not the location');
    const saved = await ui.leave(alice);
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
    await check(owner, 'checkbox', 'Alice, @alice');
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
    await ui.leave(alice); // coming back to the app asks again at once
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
    if (await ui.leave(alice)) throw new Error('her lists are still on the phone');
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

// Meetings between an owner in New York and a member in Tokyo.
async function meetings(browser) {
  const [NEW_YORK, TOKYO] = ['America/New_York', 'Asia/Tokyo'];
  let owner = await ui.phone(browser, 'owner', { timezoneId: NEW_YORK });
  const mei = await ui.phone(browser, 'mei', { timezoneId: TOKYO });
  let current = owner;
  // "Fri 25 Dec, 23:00–23:30", as the app writes it.
  const range = (from, until, zone) => {
    const [a, b] = [ui.clock(from, zone), ui.clock(until, zone)];
    return a.day === b.day ? `${a.day}, ${a.time}–${b.time}` : `${a.day}, ${a.time} – ${b.day}, ${b.time}`;
  };
  const at = (when, zone) => `${ui.clock(when, zone).day}, ${ui.clock(when, zone).time}`;
  const booked = async () => (await admin.from('meeting_requests').select('starts_at, ends_at').single()).data;
  const same = (what, is, expected) => {
    if (is !== expected) throw new Error(`${what}: "${is}" instead of "${expected}"`);
  };
  try {
    step('owner creates an account for Mei, whose phone is in Tokyo');
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await tab(owner, 'Accounts');
    await tap(owner, 'New account');
    await fill(owner, 'Username', 'mei');
    await fill(owner, 'Password', 'mei-password-1');
    await fill(owner, 'Name shown in the app', 'Mei');
    await tap(owner, 'Create account');
    await tap(owner, 'Done');
    current = mei;
    await ui.signIn(mei, 'mei', 'mei-password-1');
    await mei.waitForURL('**/member');
    await shot(mei, 'home');
    await tap(mei, 'Book a Meeting');
    await see(mei, 'Olivia has not set any times for meetings yet.');
    await shot(mei, 'no-hours');

    step('owner sets the hours, and sees what they are for Mei');
    current = owner;
    await ui.back(owner);
    await tab(owner, 'Requests');
    await see(owner, 'Set your hours, and members can book a time');
    await tap(owner, 'Meetings');
    await tap(owner, 'Set Meeting Hours');
    await see(owner, `${ui.clock(ui.at('09:00', NEW_YORK), TOKYO).time}–${ui.clock(ui.at('17:00', NEW_YORK), TOKYO).time} for Mei (Tokyo)`);
    await check(owner, 'checkbox', 'Sat');
    await check(owner, 'checkbox', 'Sun');
    await tap(owner, 'Add Days Off');
    await shot(owner, 'meeting-hours');
    await tap(owner, 'Remove These Days');
    await tap(owner, 'Save');
    await see(owner, 'Meeting hours saved');
    await see(owner, 'Every day');
    await shot(owner, 'meetings');

    step('Mei sees the free times on both clocks and books one');
    current = mei;
    await mei.reload();
    await see(mei, 'in New York, 1'); // 14 hours behind her, or 13 in summer
    await shot(mei, 'free-times');
    await tap(mei, 'Book a Meeting');
    await tap(mei, '15 min');
    await tap(mei, '30 min');
    const day = new Date(Date.now() + 3 * 86_400_000);
    const words = { timeZone: TOKYO, day: 'numeric', month: 'long', year: 'numeric' };
    const dayName = new Intl.DateTimeFormat('en-GB', words).format(day); // "28 December 2026"
    if (!(await mei.getByRole('button', { name: dayName, exact: true }).count())) await tap(mei, 'Next month');
    await check(mei, 'button', dayName);
    await see(mei, ui.clock(day, TOKYO).day);
    const last = mei.getByRole('radio', { name: / in New York$/ }).filter({ visible: true }).last();
    const label = await last.getAttribute('aria-label');
    await last.click();
    await tap(mei, 'Send Request');
    await see(mei, 'Please say what the meeting is about.');
    await fill(mei, 'What is the meeting about?', 'My thesis');
    await shot(mei, 'meeting-request');

    step('she tries other lengths, once without a connection, and loses nothing');
    await mei.getByRole('radio', { name: /16:30 in New York$/ }).filter({ visible: true }).first().click();
    await tap(mei, '1 h');
    await see(mei, ' is not free for 1 h. Choose another time.');
    await shot(mei, 'time-not-free');
    await ui.goOffline(mei);
    await tap(mei, '45 min');
    await see(mei, 'Could not load this', 30000);
    await shot(mei, 'no-times');
    await ui.goOnline(mei);
    await tap(mei, 'Try Again');
    await tap(mei, '30 min');
    await see(mei, '16:30 for Olivia (New York time)');
    await last.click();
    same('the topic', await (await ui.field(mei, 'What is the meeting about?')).inputValue(), 'My thesis');
    await tap(mei, 'Send Request');
    await see(mei, 'Waiting for approval');
    const asked = await booked();
    // 23:30 in Tokyo is half past nine in New York, and half past ten in summer.
    same('the time that was booked', label, `${ui.clock(asked.starts_at, TOKYO).time}, ${ui.clock(asked.starts_at, NEW_YORK).time} in New York`);
    same('the day that was booked', ui.clock(asked.starts_at, TOKYO).day, ui.clock(day, TOKYO).day);
    await see(mei, range(asked.starts_at, asked.ends_at, TOKYO));
    await see(mei, range(asked.starts_at, asked.ends_at, NEW_YORK));
    await shot(mei, 'meeting-sent');

    step('she leaves the app at once; without a connection it opens with the meeting');
    await ui.leave(mei);
    await ui.goOffline(mei);
    await mei.goto(`${ui.BASE}/`);
    await see(mei, range(asked.starts_at, asked.ends_at, TOKYO), 30000);
    await shot(mei, 'home-offline');
    await ui.goOnline(mei);
    await tap(mei, 'Video Call', false);
    await see(mei, 'Withdraw Request');

    step('owner approves it at another time, with a link');
    current = owner;
    await ui.back(owner);
    await tap(owner, 'Video Call', false);
    await see(owner, "Mei's time (Tokyo)");
    await see(owner, range(asked.starts_at, asked.ends_at, NEW_YORK));
    await see(owner, range(asked.starts_at, asked.ends_at, TOKYO));
    await turnMinuteWheel(owner, 'Starts');
    const hour = 3_600_000;
    const start = Math.floor(Date.parse(asked.starts_at) / hour) * hour + 5 * 60_000; // the wheel now says :05
    await see(owner, `Mei's time (Tokyo): ${range(start, start + hour / 2, TOKYO)}`);
    await fill(owner, 'Message to the member (optional)', 'Join here: https://meet.example.com/mei');
    await shot(owner, 'meeting-decide');
    await tapLast(owner, 'Approve');
    await see(owner, 'Approved. The member has been notified.');
    await shot(owner, 'meeting-approved');

    step('Mei sees the new time on her clock');
    current = mei;
    await see(mei, 'Approved · upcoming', 30000);
    await see(mei, range(start, start + hour / 2, TOKYO));
    await see(mei, 'Asked for (your time)');
    await see(mei, 'Open Link');
    await shot(mei, 'meeting-approved');
    await ui.back(mei);
    await tap(mei, /^Notifications/);
    await see(mei, `With Olivia: ${range(start, start + hour / 2, TOKYO)}, Tokyo time. You asked for ${at(asked.starts_at, TOKYO)}. Join here`);
    await shot(mei, 'notifications-meeting');
    await tap(mei, 'Meeting approved for another time');
    await see(mei, 'Open Link');

    step('owner makes it longer');
    current = owner;
    await tap(owner, 'Change Time');
    await tap(owner, 'Length');
    await tapLast(owner, '45 min');
    await see(owner, `Mei's time (Tokyo): ${range(start, start + 0.75 * hour, TOKYO)}`);
    await shot(owner, 'meeting-move');
    await tap(owner, 'Move Meeting');
    await see(owner, 'Moved. The member has been notified.');
    await see(mei, range(start, start + 0.75 * hour, TOKYO), 30000);
    await ui.back(owner);
    await see(owner, `${range(start, start + 0.75 * hour, NEW_YORK)} with Mei`);
    await shot(owner, 'inbox-meetings');
    await tap(owner, /^Notifications/);
    const [here, there] = [ui.clock(asked.starts_at, NEW_YORK), ui.clock(asked.starts_at, TOKYO)];
    const inTokyo = here.day === there.day ? there.time : `${there.day.slice(0, 3)} ${there.time}`;
    await see(owner, `Mei · ${range(asked.starts_at, asked.ends_at, NEW_YORK)} (${inTokyo} in Tokyo) · video call`);
    await ui.back(owner);

    step('owner lands in Tokyo without a connection; the times move to the new clock, the hours do not');
    await owner.waitForTimeout(500);
    await ui.leave(owner);
    owner = await ui.travel(browser, owner, TOKYO);
    current = owner;
    await ui.goOffline(owner);
    await owner.goto(`${ui.BASE}/`);
    await see(owner, 'All times are now in Tokyo time.', 60000);
    await see(owner, `${range(start, start + 0.75 * hour, TOKYO)} with Mei`);
    await ui.goOnline(owner);
    const zone = async () => (await admin.from('profiles').select('timezone').eq('username', 'owner').single()).data.timezone;
    for (let i = 0; (await zone()) !== TOKYO; i++) {
      if (i > 40) throw new Error('the server does not learn that the phone is in Tokyo');
      await owner.waitForTimeout(1000);
    }
    await tap(owner, /^Notifications/);
    await see(owner, `Mei · ${range(asked.starts_at, asked.ends_at, TOKYO)} · video call`); // the same text, now with one clock
    await ui.back(owner);
    await tap(owner, 'Meetings');
    await see(owner, 'This phone is now on Tokyo time. Your meeting hours are still in New York time.');
    await see(owner, '09:00–17:00');
    await shot(owner, 'meetings-travelling');
    await tap(owner, 'Change Hours');
    await check(owner, 'radio', 'Tokyo, Where this phone is now');
    await shot(owner, 'meeting-hours-travelling');
    await tap(owner, 'Cancel');
    await see(owner, 'Your meeting hours are still in New York time.');

    step('owner cancels the meeting with a reason');
    await tap(owner, 'Video Call', false);
    await tap(owner, 'Cancel Meeting');
    await fill(owner, 'Reason', 'My flight is late.');
    await shot(owner, 'meeting-cancel');
    await tap(owner, 'Cancel It');
    await see(owner, 'Cancelled. The member has been notified.');
    current = mei;
    await see(mei, 'Message: My flight is late.', 30000);
    await shot(mei, 'meeting-cancelled');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, mei]) await page.context().close();
  }
}

// The lock, with every answer that a phone can give, and another language.
async function lockAndLanguage(browser) {
  const alice = await ui.phone(browser, 'alice');
  const lock = await ui.addScreenLock(alice);
  const asked = (times) => {
    if (lock.asked !== times) throw new Error(`the app has asked ${lock.asked} times, not ${times}`);
  };
  const isCovered = async (label) => {
    const inReach = await ui.field(alice, label, 1000).catch(() => null);
    if (inReach) throw new Error(`the field "${label}" can be used while the app is locked`);
  };
  try {
    step('a password opens the app; at the next start, it is locked');
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    await tab(alice, 'Rooms');
    await tap(alice, 'Request to Enter');
    await fill(alice, 'What is the visit for?', 'Recording');
    asked(0);
    lock.answer = 'dismissed';
    await alice.reload();
    await see(alice, 'Pizzicato Is Locked', 30000);
    await see(alice, 'Confirm that it is you');
    await alice.waitForTimeout(500);
    asked(1);
    await isCovered('What is the visit for?');
    await shot(alice, 'locked');

    step('Alice gets nowhere without a good answer');
    lock.answer = 'tooManyAttempts';
    await tap(alice, 'Unlock');
    await see(alice, 'Too many attempts.');
    lock.answer = 'failed';
    await tap(alice, 'Unlock');
    await see(alice, 'This phone could not check that it is you.');
    lock.answer = 'noScreenLock';
    await tap(alice, 'Unlock');
    await see(alice, 'This Phone Has No Screen Lock');
    await see(alice, 'Open Settings');
    await shot(alice, 'no-screen-lock');
    asked(4);

    step('she sets one up and comes back; the app asks by itself');
    lock.answer = 'passed';
    await ui.leave(alice, 30);
    await fill(alice, 'What is the visit for?', 'Recording a song');
    asked(5);

    step('away for a moment, it stays open; for longer than a minute, it asks again and nothing is lost');
    await ui.leave(alice, 50);
    await fill(alice, 'What is the visit for?', 'Recording a longer song');
    asked(5);
    lock.answer = 'dismissed';
    await ui.leave(alice, 70);
    await see(alice, 'Pizzicato Is Locked');
    await isCovered('What is the visit for?');
    asked(6);
    lock.answer = 'passed';
    await tap(alice, 'Unlock');
    const kept = await (await ui.field(alice, 'What is the visit for?')).inputValue();
    if (kept !== 'Recording a longer song') throw new Error(`the form now says "${kept}"`);
    asked(7);

    step('what the app has to say waits until it is open');
    lock.answer = 'dismissed';
    await ui.goOffline(alice);
    await alice.goto(`${ui.BASE}/`);
    await see(alice, 'Pizzicato Is Locked', 30000);
    await alice.waitForTimeout(7000);
    if (await alice.getByText('Still waiting for the server').count()) throw new Error('it did not wait');
    lock.answer = 'passed';
    await tap(alice, 'Unlock');
    await see(alice, 'Still waiting for the server');
    await ui.goOnline(alice);

    step('in another language, it starts again and stays open');
    lock.asked = 0;
    await tap(alice, 'Settings');
    await tap(alice, 'Language');
    await shot(alice, 'languages');
    await tap(alice, 'Español');
    await see(alice, 'Idioma', 30000);
    await alice.waitForTimeout(500);
    asked(0);
    await shot(alice, 'language');
    lock.answer = 'dismissed';
    await alice.goto(`${ui.BASE}/`);
    await see(alice, 'Pizzicato está bloqueado', 30000);
    lock.answer = 'passed';
    await tap(alice, 'Desbloquear');
    await tap(alice, 'Ajustes');
    await tap(alice, 'Idioma');
    await tap(alice, 'Igual que este teléfono');
    await see(alice, 'Same as This Phone', 30000);

    step('she can sign out while it is locked, and the next password opens it');
    lock.answer = 'dismissed';
    await alice.goto(`${ui.BASE}/`);
    await see(alice, 'Pizzicato Is Locked', 30000);
    await tap(alice, 'Sign Out');
    await see(alice, 'Sign in with the account you were given.');
    lock.asked = 0;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    await tap(alice, 'Settings');
    asked(0);
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(alice, 'failure')}`);
    console.log(`page: ${alice.url()}`);
    throw e;
  } finally {
    await alice.context().close();
  }
}

// The owner's own account, and everything that can be changed about another one.
async function accounts(browser) {
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  let current = owner;
  const openOwn = async () => {
    await tap(owner, 'Settings');
    await tap(owner, 'Your Account');
  };
  const signedOutFrom = async (page) => see(page, 'Sign in with the account you were given.', 70000);
  try {
    step('owner takes another name to sign in with, and another password');
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await openOwn();
    await fill(owner, 'Username', 'O');
    await see(owner, 'Usernames are 3-32 characters');
    await fill(owner, 'Username', 'the.boss');
    await fill(owner, 'Name shown in the app', 'Olivia Boss');
    await see(owner, 'You sign in with this name from now on.');
    await tap(owner, 'Save Changes');
    await see(owner, 'Saved. The username is now the.boss.');
    await see(owner, '@the.boss');
    await shot(owner, 'own-account');
    await tap(owner, 'Change Password');
    await fill(owner, 'Current password', 'something else');
    await fill(owner, 'New password', 'owner-password-2');
    await tap(owner, 'Set');
    await see(owner, 'The current password is wrong.');
    await shot(owner, 'own-password');
    await fill(owner, 'Current password', 'owner-password-1');
    await tap(owner, 'Set');
    await see(owner, 'Password changed');

    step('only the new ones open the account');
    await owner.goto(`${ui.BASE}/`);
    await tap(owner, 'Settings');
    await see(owner, '@the.boss');
    await tap(owner, 'Sign Out');
    await tapLast(owner, 'Sign Out');
    await signedOutFrom(owner);
    await ui.signIn(owner, 'the.boss', 'owner-password-1');
    await see(owner, 'Wrong username or password.');
    await ui.signIn(owner, 'owner', 'owner-password-2');
    await see(owner, 'Wrong username or password.');
    await ui.signIn(owner, 'the.boss', 'owner-password-2');
    await owner.waitForURL('**/owner');

    step('owner gives Alice another username; one that is taken is refused');
    current = alice;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    current = owner;
    await tab(owner, 'Accounts');
    await shot(owner, 'accounts');
    await tap(owner, 'Alice');
    await fill(owner, 'Username', 'the.boss');
    await tap(owner, 'Save Changes');
    await see(owner, 'This username is already used.');
    await fill(owner, 'Username', 'alice.m');
    await see(owner, 'They sign in with this name from now on.');
    await tap(owner, 'Save Changes');
    await see(owner, 'Saved. The username is now alice.m.');
    current = alice;
    await ui.leave(alice); // coming back asks the server who this is
    await tap(alice, 'Settings');
    await see(alice, '@alice.m');

    step('owner chooses a new password for her; her phone is signed out');
    current = owner;
    await tap(owner, 'Set a New Password');
    await fill(owner, 'New password', 'short');
    await tap(owner, 'Set');
    await see(owner, 'Passwords are 8-72 characters.');
    await fill(owner, 'New password', 'alice-password-2');
    await shot(owner, 'member-password');
    await tap(owner, 'Set');
    await see(owner, 'alice-password-2');
    await tap(owner, 'Done');
    current = alice;
    await ui.leave(alice);
    await signedOutFrom(alice);
    await ui.signIn(alice, 'alice.m', 'alice-password-2');
    await alice.waitForURL('**/member');

    step('everything goes back to what it was');
    current = owner;
    await fill(owner, 'Username', 'alice');
    await tap(owner, 'Save Changes');
    await see(owner, 'Saved. The username is now alice.');
    await tap(owner, 'Set a New Password');
    await fill(owner, 'New password', 'alice-password-1');
    await tap(owner, 'Set');
    await tap(owner, 'Done');
    await ui.back(owner);
    await openOwn();
    await fill(owner, 'Username', 'owner');
    await fill(owner, 'Name shown in the app', 'Olivia');
    await tap(owner, 'Save Changes');
    await see(owner, 'Saved. The username is now owner.');
    await tap(owner, 'Change Password');
    await fill(owner, 'Current password', 'owner-password-2');
    await fill(owner, 'New password', 'owner-password-1');
    await tap(owner, 'Set');
    await see(owner, 'Password changed');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice]) await page.context().close();
  }
}

// Messages from the owner cover the app until they are confirmed.
async function messages(browser) {
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  const mei = await ui.phone(browser, 'mei', { timezoneId: 'Asia/Tokyo' });
  let current = owner;
  const write = async (text, choose) => {
    await tap(owner, 'New message');
    await fill(owner, 'Write a message', text);
    await choose();
    await shot(owner, 'message-new');
    await tap(owner, 'Send');
    await see(owner, 'Message sent');
  };
  const isCovered = async (page) => {
    await page.waitForTimeout(700); // the message slides in
    const free = await ui.onTop(page, page.getByRole('tab', { name: /^Home/, includeHidden: true }), 'the tabs', { timeout: 1000 }).catch(() => null);
    if (free) throw new Error(`${page.name} can use the app under the message`);
  };
  await admin.from('messages').delete().not('id', 'is', null); // what the last run of this part may have left
  try {
    step('owner writes to everybody; it covers the app of Alice, who is using it');
    current = alice;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    await tab(alice, 'Rooms');
    current = owner;
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await see(owner, 'Send a text that members have to confirm');
    await tap(owner, 'Messages');
    await see(owner, 'No Messages');
    await shot(owner, 'messages-none');
    await write('The studio is closed on Friday.\nPlease read this: https://example.com/friday', () => tap(owner, 'Choose All'));
    await see(owner, '0 of 2 confirmed');
    current = alice;
    await see(alice, 'Message from Olivia', 30000);
    await see(alice, 'The studio is closed on Friday.');
    await see(alice, 'Confirm this message to go on.');
    await see(alice, 'Open Link');
    await isCovered(alice);
    await shot(alice, 'message');

    step('a second one waits behind the first; both can be confirmed without a connection');
    current = owner;
    await write('The new key is in the box.', () => check(owner, 'checkbox', 'Alice, @alice'));
    current = alice;
    await see(alice, '1 more message after this one', 30000);
    await ui.goOffline(alice);
    await ui.tapTwice(alice, 'I Have Read This'); // too often: the second tap was not for the next one
    await alice.waitForTimeout(1000);
    await see(alice, 'The new key is in the box.');
    await isCovered(alice);
    await tap(alice, 'I Have Read This');
    await tab(alice, 'Home');
    await alice.reload(); // the server has not heard of it, but this phone has
    await see(alice, 'Still waiting for the server', 30000);
    await isFree(alice);

    step('the connection is back, and owner sees who has confirmed');
    await ui.goOnline(alice);
    await ui.leave(alice);
    current = owner;
    await see(owner, '1 of 2 confirmed', 30000);
    await see(owner, '1 of 1 confirmed');
    await shot(owner, 'messages');
    await tap(owner, 'The studio is closed on Friday.', false);
    await see(owner, 'Not Confirmed Yet (1)');
    await see(owner, 'Confirmed (1)');
    await shot(owner, 'message-confirmed');

    step('Alice can read them again');
    current = alice;
    await tab(alice, 'Home');
    await tap(alice, 'Message from Olivia', false);
    await tap(alice, 'The new key is in the box.');
    await see(alice, 'You confirmed it');
    await shot(alice, 'message-again');

    step('Mei opens the app later and finds it; owner deletes it, and it is gone');
    current = mei;
    await ui.signIn(mei, 'mei', 'mei-password-1');
    await see(mei, 'Message from Olivia', 30000);
    await isCovered(mei);
    current = owner;
    await tap(owner, 'Delete Message');
    await see(owner, 'Delete This Message?');
    await tapLast(owner, 'Delete');
    await see(owner, 'Message deleted');
    current = mei;
    await ui.visibleText(mei, 'Message from Olivia').waitFor({ state: 'hidden', timeout: 70000 });
    await isFree(mei);
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice, mei]) await page.context().close();
  }
}

const isFree = (page) => ui.onTop(page, page.getByRole('tab', { name: /^Home/ }), 'the tabs');

// Members share places with the owner, who can ask for them.
async function placesOfMembers(browser) {
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  let current = owner;
  const ask = async (text) => {
    await tap(owner, 'Ask for a Location');
    await check(owner, 'checkbox', 'Alice, @alice');
    await fill(owner, 'Message (optional)', text);
    await shot(owner, 'location-ask');
    await tap(owner, 'Ask');
    await see(owner, 'They have been asked');
  };
  const place = async () => (await admin.from('member_locations').select('label, address, latitude, longitude').maybeSingle()).data;
  // What the last run of this part may have left.
  for (const table of ['member_locations', 'location_asks', 'saved_places']) await admin.from(table).delete().not('user_id', 'is', null);
  try {
    step('owner asks Alice where she is; she does not say');
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await tab(owner, 'Location');
    await tap(owner, 'Members');
    await see(owner, 'Nobody Shares a Location');
    await shot(owner, 'members-none');
    await ask('Are you close?');
    await see(owner, 'Asked just now');
    current = alice;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    await tab(alice, 'Location');
    await see(alice, 'Olivia asks where you are');
    await see(alice, 'Are you close?');
    await shot(alice, 'location-asked');
    await tap(alice, 'Do Not Share');
    await fill(alice, 'Reason (optional)', 'I am at the doctor.');
    await tapLast(alice, 'Do Not Share');
    await see(alice, 'The owner has been told.');
    current = owner;
    await ui.visibleText(owner, 'Asked just now').waitFor({ state: 'hidden', timeout: 30000 });
    await tap(owner, /^Notifications/);
    await see(owner, 'Alice does not share a location with you now. I am at the doctor.');
    await ui.back(owner);

    step('owner asks again; she chooses a place by moving the map');
    await ask('And now?');
    current = alice;
    await see(alice, 'And now?', 30000);
    await tap(alice, 'Share My Location');
    await tap(alice, 'Choose on the Map or Search');
    await see(alice, 'Choose This Place');
    await tap(alice, 'Use Where I Am Now');
    await see(alice, '12 Main St');
    await ui.dragMap(alice, 100, 240);
    await see(alice, 'Place on the map');
    await see(alice, 'No address known');
    await shot(alice, 'place-on-the-map');
    await tap(alice, 'Choose This Place');
    await fill(alice, 'Name, e.g. Home or Studio', 'The café');
    await check(alice, 'switch', 'Save to My Places');
    await shot(alice, 'send-location');
    await tap(alice, 'Share this location');
    await see(alice, 'Location shared');
    await see(alice, 'The café');
    await see(alice, 'Olivia can see this until');
    await shot(alice, 'location-mine');
    const { label, address, latitude, longitude } = await place();
    // To the north-west of where she is: the map was pulled down and to the right.
    if (label !== 'The café' || address || !(latitude > 40.7135) || !(longitude < -74.0065)) {
      throw new Error(`the server has ${label} ${address} ${latitude} ${longitude}`);
    }

    step('owner sees it on the map');
    current = owner;
    await see(owner, 'Members (1)', 30000);
    await tap(owner, 'The café', false);
    await see(owner, 'Open in Maps');
    await see(owner, 'Me'); // the owner's own place is on it, too
    await shot(owner, 'member-place');
    await ui.back(owner);
    await shot(owner, 'members');

    step('she shares a saved place instead, and stops');
    current = alice;
    await tapLast(alice, 'The café'); // below the one that she shares now
    await tap(alice, 'Cancel');
    await tap(alice, 'Share Another Place');
    await tap(alice, 'Use Where I Am Now');
    const name = await ui.field(alice, 'Name, e.g. Home or Studio');
    await alice.waitForFunction((node) => node.value === 'Town Hall', await name.elementHandle());
    await tap(alice, 'Share this location');
    await see(alice, '12 Main St');
    current = owner;
    await see(owner, 'Town Hall', 30000);
    current = alice;
    await tap(alice, 'Stop Sharing');
    await see(alice, 'Olivia will no longer see your location.');
    await tapLast(alice, 'Stop');
    await see(alice, 'Stopped sharing');
    if (await place()) throw new Error('the server still has the place');
    current = owner;
    await see(owner, 'Nobody Shares a Location', 75000); // the page looks every minute

    step('she types another address over the one from the map, which takes the old position away');
    current = alice;
    await tap(alice, 'Share My Location');
    await tap(alice, 'Use Where I Am Now');
    await see(alice, 'Choose Another Place');
    await fill(alice, 'Address (optional)', '12 Main St, Springfield, United States, 3rd floor');
    await see(alice, 'Choose Another Place'); // it is still the same house
    await fill(alice, 'Name, e.g. Home or Studio', 'At my aunt');
    await fill(alice, 'Address (optional)', '5 Oak Lane, Shelbyville');
    await see(alice, 'Choose on the Map or Search');
    await tap(alice, 'Share this location');
    await see(alice, 'Location shared');
    const typed = await place();
    if (typed.address !== '5 Oak Lane, Shelbyville' || typed.latitude !== null) throw new Error(`the server has ${JSON.stringify(typed)}`);
    current = owner;
    await see(owner, '5 Oak Lane, Shelbyville', 30000); // there is no map to open, so all of it is here
    await see(owner, 'Open in Maps');
    await shot(owner, 'member-without-a-map');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    for (const page of [owner, alice]) await page.context().close();
  }
}

// Owner decides which accounts have the lock.
async function lockPerAccount(browser) {
  const owner = await ui.phone(browser, 'owner');
  const alice = await ui.phone(browser, 'alice');
  const lock = await ui.addScreenLock(alice);
  let current = owner;
  const isOn = async () => admin.from('profiles').update({ needs_lock: true }).eq('username', 'alice');
  await isOn();
  try {
    step('owner turns the lock off for Alice; her phone does not ask any more');
    current = alice;
    await ui.signIn(alice, 'alice', 'alice-password-1');
    await alice.waitForURL('**/member');
    lock.answer = 'dismissed';
    await alice.reload();
    await see(alice, 'Pizzicato Is Locked', 30000);
    current = owner;
    await ui.signIn(owner, 'owner', 'owner-password-1');
    await owner.waitForURL('**/owner');
    await tab(owner, 'Accounts');
    await tap(owner, 'Alice');
    await check(owner, 'switch', 'Ask for Fingerprint, Face or PIN');
    await see(owner, 'The app no longer asks.');
    current = alice;
    await ui.leave(alice);
    await ui.visibleText(alice, 'Pizzicato Is Locked').waitFor({ state: 'hidden', timeout: 30000 });
    lock.asked = 0;
    await alice.reload();
    await tap(alice, 'Settings');
    await see(alice, 'Off');
    await ui.leave(alice, 70);
    await see(alice, 'Off');
    if (lock.asked) throw new Error(`the app has asked ${lock.asked} times`);

    step('owner turns it on again; she has to confirm at once');
    current = owner;
    await check(owner, 'switch', 'Ask for Fingerprint, Face or PIN');
    await see(owner, 'The app asks from now on.');
    current = alice;
    await see(alice, 'Pizzicato Is Locked', 75000); // her phone looks for changes every minute
    lock.answer = 'passed';
    await tap(alice, 'Unlock');
    await see(alice, 'At every start');
  } catch (e) {
    console.log(`FAILED: ${e.message.split('\n')[0]}`);
    console.log(`screenshot: ${await shot(current, 'failure')}`);
    console.log(`page: ${current.url()}`);
    throw e;
  } finally {
    await isOn();
    for (const page of [owner, alice]) await page.context().close();
  }
}

// All parts on a fresh database, or one of them on what the last run left:
//   npm run test:web -- 3
(async () => {
  const parts = [
    roomsAndDevices,
    locationRentalsFiles,
    declineAndSignOut,
    meetings,
    lockAndLanguage,
    accounts,
    messages,
    placesOfMembers,
    lockPerAccount,
  ];
  const only = parts[Number(process.argv[2]) - 1];
  const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true });
  if (!only || !count) await createOwner();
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
