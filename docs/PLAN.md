# Pizzicato project plan

**Where things stand:** the app and its server are built, tested on a local copy of the server,
and pushed to this repository. The app follows the design of iPhone apps and is tuned for Android
phones. Three things remain before anyone can use it:

- compiling the Android APK, which has never been done: GitHub refused to start the first build
  because of the account's billing settings (section 13, phase 3)
- setting up your free Supabase project
- testing on real phones

## 1. Goal and scope

Pizzicato lets you, the owner, give accounts to a small group and handle their requests from your
phone. You switch on up to four functions per person: room requests, shared files, your location,
and rentals.

What you decided:

- Android only. The APK is installed directly, with no Play Store.
- Free to run.
- Sign-in with username and password, and one phone per account.
- Location is a place you choose, never live tracking.
- No separate file host.
- The look follows iOS and iPhone apps.

Not included: iOS, live tracking, a push notification service, or controlling a smart lock: an
approval only sends a notification.

## 2. Technology

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript | One language for the app and the server function |
| App | React Native 0.88, Expo SDK 58, Expo Router | A real Android app, built for free |
| Look | Pizzicato's own components in the iOS style (`app/src/ui`), light and dark | The iPhone look, on Android |
| Server | Supabase Free plan: Postgres database, sign-in, live updates, scheduled jobs, one server function | Everything the app needs for $0 |
| Builds | GitHub Actions free minutes, or your own computer | No paid build service |

## 3. How the parts fit together

```
Android phones (you and members)
  Pizzicato app: screens, phone notifications, background check every ~15 min
        │  HTTPS: sign-in, data, live updates
        ▼
Supabase Free plan
  ├─ Sign-in ......... usernames, passwords, sessions
  ├─ Database ........ 19 tables, a security rule on each, 59 server functions
  ├─ Live updates .... sends new notifications and request changes to open apps
  ├─ Scheduled job ... reminders every 15 minutes
  └─ admin-accounts .. server function: create and delete accounts, reset passwords
```

## 4. Design

The app follows Apple's Human Interface Guidelines rather than Android's Material Design.

| iOS element | In Pizzicato |
|---|---|
| Large titles | Each tab opens with a large title; a small title appears in the bar as you scroll |
| Inset grouped lists | Rounded white cards on a light gray background, as in Settings, with section headers and footers |
| Tab bar | A floating capsule at the bottom, with filled symbols for the open tab and badges for news |
| Bar buttons | Round "glass" buttons: back, add (+), notifications, settings; Cancel and Save/Send on forms |
| Forms | Slide up from the bottom like iOS sheets |
| Controls | iOS switches, segmented controls, steppers, an inline calendar and time wheels |
| Alerts and menus | iOS-style alerts with capsule buttons, and action sheets with a separate Cancel |
| Colors | iOS system colors; indigo as the accent; red, orange and green for status |
| Dark mode | Follows the phone, using the iOS dark palette (black background, dark gray cards) |
| App icon | A piggy that is also a musical note, in thin gold brushstrokes on black. Settings offers 11 more: six designs in all, each in gold on black or black on gold. The splash shows the Note on a plain screen |

Two substitutions are needed on Android:

- **Font:** Apple's SF Pro may only be used on Apple platforms, so the app uses Inter, which is
  close to it, with iOS sizes and spacing.
- **Symbols:** SF Symbols have the same restriction, so the app uses Ionicons, which are drawn in
  the iOS style.

Android still provides the back gesture and button, notifications, permission prompts and the
system keyboard.

## 5. Accounts and the one-phone rule

- **You:** the first account, created once in the Supabase dashboard. You get every function.
- **Members:** you create them in the app under People. For each person you set:
  - a username and password (suggested, or your own)
  - a name
  - which functions they can use

  Later you can rename them, change their functions, reset the password, sign them out of their
  phone, disable the account, or delete it.
- **One phone per account:** the newest sign-in wins. The server ends every other session, so the
  old phone loses access at once. It shows "signed in on another phone" at its next check: every
  minute while open, or when reopened.

## 6. The four functions

**Room requests**

- **Member fills in:** the room, start and end, visitors and their names, items moved in or out
  (name, quantity, direction), and the purpose.
  - Limits: up to 30 days long, the start can't be in the past, the purpose is required, and
    visitors are capped at the room's capacity.
  - The form warns if the room is already booked.
- **You decide:** approve, optionally changing the unlock time and adding a message such as "the
  key is in the box". Or decline, which requires a reason. If the visit overlaps another approved
  one, you're warned and asked to confirm.
- **The member is told:** the unlock time and your message, or your reason.
- **Reminder:** the member gets one in the hour before the visit.
- **Cancelling:** members can withdraw a pending request, or cancel an approved visit until it
  ends.

**Shared files**

- **You:**
  - create folders and upload files of up to 25 MB each
  - share a file or a whole folder with chosen people: with no end, for 1 day, 1 week or 30 days,
    or until a date
  - stop a share at any time, and see who opened what
  - watch a meter of the 500 MB storage
- **Members:** see only what's shared with them, and open it in their phone's apps.
- **Storage:** files are kept in the database in 512 KB parts. A file counts as uploaded only once
  every part has arrived.

**Your location**

- **You set the place:** type a name, address and coordinates, use your phone's position once, or
  pick a saved place. You can add a note and clear the place at any time.
- **Members ask:** for anything from 15 minutes to 7 days, with an optional reason.
- **You decide:** approve (you can change the duration), decline, or share with someone who hasn't
  asked. "Stop sharing" ends access early.
- **What members see:** the place, address, note, "Open in Maps", and how long they can see it.
  They see nothing before approval or after access ends. Each view is logged.

**Rentals**

- **You:** keep a catalog of items, each with a name, category, description, photo, quantity,
  rules, and whether members can see it.
- **Members:**
  - see how many are free now and for their chosen dates
  - apply with a quantity, pickup and return times (up to a year), and a purpose
  - must tick "I agree to the rules"
- **You decide:** approve (with a warning if not enough are free) or decline. Then you mark the
  item picked up, and returned with an optional note on its condition.
- **Reminders:** the member is told when the return is due within a day. Both of you are told
  when it's overdue.

## 7. Notifications

- Every event (new request, decision, share, reminder) creates a notification, listed under the
  bell button with an unread count.
- While the app is open, updates arrive instantly and also show as phone notifications.
- While it's closed, the app checks about every 15 minutes. Android decides the exact timing, and
  battery saving can delay it.
- Tapping a notification opens the request.
- Times in notifications use your phone's time zone.

## 8. Screens (26)

| Who | Screens |
|---|---|
| You, tabs | Requests (To decide / Approved / All), Rooms, Items, Files, Location, People |
| You, forms | Room, Item, Share a file or folder, Your location, Share your location, New account, Account |
| Members, tabs | Home (shortcuts and my requests), Rooms, Rent, Files, Location. Tabs for functions they don't have are hidden. |
| Members, forms | Request a room. They apply for an item on the item's own screen. |
| Everyone | Sign in, Request details, Item, Folder, Notifications, Settings, App icon |

## 9. Data

| Area | Tables |
|---|---|
| Accounts | profiles, device_sessions, app_settings |
| Requests | requests (shared fields), plus room_requests, location_requests, rental_requests |
| Rooms | rooms |
| Location | owner_location, saved_places |
| Rentals | items, item_photos |
| Files | folders, files, file_chunks, file_grants, file_views |
| System | notifications, audit_log |

## 10. Security

- A rule on every table decides who sees what, and the app can't get around it. Members see only
  their own requests, files shared with them, and your location while they're allowed to.
- Members change data only through server functions that check every input.
- Every rule also checks that the phone is the account's current one. A replaced or signed-out
  phone sees nothing, even if its old sign-in token hasn't expired yet.
- Public sign-up is off, so only you create accounts.
- The app contains only the publishable key; the secret key stays inside Supabase.
- Each phone keeps the sign-in, the main lists, item photos it has shown and files that were opened,
  in the app's private storage. Signing out deletes all of it, and Google's phone backup leaves it
  out. Your location and saved places are never kept there.
- Decisions and sensitive actions are recorded in an audit log.

## 11. Speed and lost connections

**What makes it quick**

- **Opening the app:** it shows what was on the screen last time at once, and asks the server in
  the background.
- **Long lists:** the first 20 rows are drawn at once, the rest as you scroll.
- **Photos:** lists load a small version of every photo in one request; the full photo loads on the
  item's page. Both stay on the phone, so each is downloaded once.
- **Server calls:** only the screen in front loads anything, and changes that arrive together cause
  one reload.
- **Animations:** Android runs most of them by itself, so they stay smooth while the app is busy.
- **APK:** the fonts are built in, and unused code, symbols and libraries are left out.

**What was measured**

| | Before | Now |
|---|---|---|
| Opening the app until the requests show | 615 ms | 157 ms |
| Opening a list of 100 notifications | 154 ms | 72 ms |
| Opening the time wheel | 56 ms | 31 ms |
| A list of 12 items with photos | 13 server calls, 936 KB | 2 server calls, 152 KB |
| One approval, both phones together | 14 server calls | 9 server calls |
| Five idle minutes | 20 server calls | 10 server calls |
| App code in the APK | 3.59 MB | 3.31 MB |

The times and calls come from the browser version on a computer, slowed down to be roughly like a
phone on mobile data (processor four times slower, every answer 150 ms late). A real phone will give
other numbers; that test is part of phase 4.

**When the connection or the server fails**

- Without a connection, the app opens with what it saved last and says so. It tries again every 15
  seconds and loads everything again once the connection is back.
- A request without an answer is given up after 15 seconds, or after 2 minutes for photos and parts
  of files.
- When the server has a problem, for example because the project is paused, the app says that the
  server isn't answering. Nobody is signed out by that.
- Signing out works without a connection too.

## 12. Done so far

- [x] Database, security rules, server functions and reminders
- [x] Server function for managing accounts
- [x] Android app: 26 screens, notifications, background checks
- [x] iOS-style design kit, every screen redesigned, light and dark
- [x] Black and gold piggy icons: the Note as the app's icon, and 12 to choose from in Settings
- [x] Tuned for Android phones, and made to cope with lost connections (section 11)
- [x] 33 server tests, 68 app tests, type and lint checks, all passing
- [x] Browser run-through of every flow with two "phones", including lost connections and a paused
  server, in light and dark mode, all passing
- [x] Setup guide (`README.md`) and the GitHub workflow that builds the APK
- [x] Pushed to GitHub
- [ ] Compiled into an APK
- [ ] Your Supabase project set up
- [ ] Tested on real phones

## 13. Steps to launch

The times are rough estimates.

**Phase 1: save the code**

- [x] Commit and push everything to this repository.

**Phase 2: server (30 to 45 minutes, you, following README steps 1 to 5)**

- [ ] Create the Supabase project and turn off public sign-up.
- [ ] Run `supabase link`, `supabase db push` and `supabase functions deploy admin-accounts`.
- [ ] Create your owner account in the dashboard and check that reminders are on.

**Phase 3: first APK (about an hour, mostly waiting)**

- [ ] Let GitHub run builds again. It refused the first one because "recent account payments have
  failed or your spending limit needs to be increased". Your GitHub account's settings, under
  **Billing & plans**, show which. Or build on your own computer (README step 6, option B).
- [ ] Add the GitHub variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, then run the "Android
  APK" workflow. It needs no signing key yet.
- [ ] If the build fails, the run's page says why.

**Phase 4: test on your phone (1 to 2 hours)**

- [ ] Use a second phone for a test member account.
- [ ] Try each function from request to decision to notification.
- [ ] Check what the browser test couldn't cover:
  - the date and time wheels, GPS and the photo picker
  - opening files in other apps
  - notifications while the app is closed
  - the back gesture, dark mode and large text sizes
  - changing the app icon, and what your phone's home screen does with it
  - how quickly it opens and how smoothly it scrolls
  - the one-phone rule

**Phase 5: pilot (about a week)**

- [ ] Make your signing key, keep two copies of it and its password, and build again with it (README,
  "Your signing key"). Phones have to uninstall the test build before installing this one.
- [ ] Give accounts to one or two people you trust, note what confuses them, and adjust the app.

**Phase 6: everyone**

- [ ] Create each account and send each person the APK, their username and password, and the
  install steps (README step 7).

## 14. Running it

- Check the storage meter now and then, and delete old files to stay under 500 MB.
- **Backups:** don't rely on the Free plan for these. A one-command backup script would be worth
  adding before the pilot.
- **Updates:** raise the version in `app/app.json`, run the workflow, and send the new APK. Always
  sign it with the same key.
- If nobody uses the app for about a week, Supabase pauses the project. Restore it from the
  dashboard; phones stay signed in.
- **Forgotten passwords:** you reset members' passwords in the app; the README has the SQL to
  reset yours.

## 15. Risks

| Risk | Plan |
|---|---|
| GitHub keeps refusing to build | Build on your own computer (README step 6, option B) |
| The first Android build fails | Fix it from the build log |
| Shrinking the APK removes something the app needs | The phone test (phase 4) would show it; shrinking can be turned off in `app/app.json` |
| You lose the signing key | Updates can't install over the old app, so keep two copies |
| The database fills up (500 MB) | Storage meter, 25 MB per-file limit, delete old files |
| The project pauses after a week unused | Restore it in the dashboard |
| Background notifications arrive late | They're instant while the app is open; free Firebase push could be added later |
| The iOS look feels unfamiliar to Android users | The Android back gesture still works everywhere; adjust after the pilot |

## 16. Possible later additions (not built)

- Instant notifications while the app is closed, using Firebase Cloud Messaging (free, needs a
  Firebase project)
- A "new version available" notice in the app
- A calendar view of room bookings
- Opening a smart lock automatically during the approved time
- Exporting history to a spreadsheet
- A fifth function; the per-person switches make that straightforward

## 17. Decisions needed from you

1. **Smart lock:** should an approval open a lock, or is a notification enough?
2. **Changes before the pilot:** anything to add or change in the forms, time limits or reminders?
