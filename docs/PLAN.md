# Pizzicato project plan

**Where things stand:** version 1.0.2 is released. It adds meeting times that both sides have to agree on,
reminders and the phone's calendar, ending visits and rentals early or asking for more time, a list of all
downloads, hidden files, nicknames, and updates from inside the app. GitHub builds the APK (**Actions >
Android APK**). What remains (section 13):

- more testing on real phones (phase 4)

## 1. Goal and scope

Pizzicato lets you, the owner, give accounts to a small group and handle their requests from your
phone. You switch on up to five functions per person: room requests, meetings, shared files, your
location, and rentals.

What you decided:

- Android only. The APK is installed directly, with no Play Store.
- Free to run.
- Sign-in with username and password, and one phone per account.
- Location is a place that somebody chooses, on a map or by searching, never live tracking. It goes both
  ways: you share yours with members, and they share theirs with you.
- No separate file host.
- The look follows iOS and iPhone apps.
- Members can book a time to meet you, also from another time zone. If it does not suit one of you, that
  one suggests another, until both agree. Phones remind before a meeting.
- Members can end a visit or a rental early, or ask for more time.
- You see who downloads what, when and on which phone, and can hide files from all but chosen people.
- Everybody can have a nickname.
- New versions are installed from the app's settings, by hand or with an automatic check.
- The phone's own fingerprint, face or screen lock check at every start of the app. You decide for which
  accounts.
- Messages from you, which members have to confirm before they can go on.
- Everything about accounts is done in the app.
- Six languages: English, Spanish, Japanese, Chinese, Korean and Russian.

Not included: iOS, live tracking, a push notification service, or controlling a smart lock: an
approval only sends a notification.

## 2. Technology

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript | One language for the app and the server function |
| App | React Native 0.88, Expo SDK 58, Expo Router | A real Android app, built for free |
| Look | Pizzicato's own components in the iOS style (`app/src/ui`), light and dark | The iPhone look, on Android |
| Server | Supabase Free plan: Postgres database, sign-in, live updates, scheduled jobs, one server function | Everything the app needs for $0 |
| Map | MapLibre with tiles from OpenFreeMap; Photon and the phone itself for the search | Free, without an account or a key, and it also works on phones without Google |
| Builds | GitHub Actions, or your own computer | No paid build service |

## 3. How the parts fit together

```
Android phones (you and members)
  Pizzicato app: screens, phone notifications, reminders, background check every ~15 min
        │  HTTPS: sign-in, data, live updates
        ▼
Supabase Free plan
  ├─ Sign-in ......... usernames, passwords, sessions
  ├─ Database ........ 25 tables, a security rule on each, 106 server functions
  ├─ Live updates .... sends new notifications, request changes and confirmations to open apps
  ├─ Scheduled jobs .. reminders, and deleting shared places whose time is over, every 15 minutes
  └─ admin-accounts .. server function: create and delete accounts, usernames, passwords

OpenFreeMap and Photon (public, free)
  the map and its search; they never learn who asks

GitHub (public, free)
  new versions of the app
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
| Movements | Pages slide in from the right while the page below moves a little to the left, forms slide up, tabs change with a short shift, buttons give way under a finger: with the curve and the times of an iPhone. People who have turned animations off on their phone get none |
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
- **Members:** you create them in the app under Accounts. For each person you set:
  - a username and password (suggested, or your own)
  - a name
  - which functions they can use

  Later you can change all of that, sign them out of their phone, turn the lock off, disable the
  account, or delete it.
- **Your own name, username and password** are changed in the app too. A new password needs the current
  one.
- **Nicknames:** everybody can choose one, and you can change them all. It takes the place of the name in
  requests, notifications and messages. You still see both. Nobody can take somebody else's name.
- **One phone per account:** the newest sign-in wins. The server ends every other session, so the
  old phone loses access at once. It shows "signed in on another phone" at its next check: every
  minute while open, or when reopened.
- **Lock:** the app is locked at every start, and after more than a minute away. Android asks for a
  fingerprint or face, or else the PIN, pattern or password of the phone. A phone without a screen lock
  has to get one first. Signing in with the password opens the app too. You can turn the lock off for
  each account, also for your own.

## 6. The functions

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
  begins.
- **Ending early:** while the visit goes on, the member can complete it, with a note. The room is free at
  once. You can end it as well.
- **More time:** the member asks for a later end. You approve it, also with less time, or decline it. You
  are warned if somebody else has the room then.

**Meetings**

- **You set your hours once:** the days and times at which members can meet you (several parts a day if
  you like, also past midnight), the longest meeting, how long before they must ask, and days off.
- **Members see** the free times of the next 60 days, by length and day. A time that someone has asked
  for or booked is no longer offered.
- **Member fills in:** the time, in person, by phone or by video, a place, number or link if they have
  one, and the topic. A member can have up to 5 meetings waiting for an answer.
- **You decide:** approve, suggest another time or length, or decline with a reason. If it overlaps
  another approved meeting, you're warned and asked to confirm.
- **Agreeing on a time:** the member confirms your suggestion, or suggests another free time, back and
  forth. The meeting is booked once one of you confirms what the other has suggested. A suggested time is
  not offered to anybody else, and can be withdrawn. If the member does not answer before your time has
  passed, the request waits for you again.
- **Afterwards:** both of you can suggest another time for a booked meeting. It stays where it is until the
  other one confirms. You can cancel it with a reason, and members can cancel it too, until it ends.
- **Reminders:** each phone plans them itself: at the start, 5, 10, 15 or 30 minutes, 1 or 2 hours or 1
  day before, as many as you like, usually and for each meeting. They come on the minute, also while the
  app is closed and without a connection.
- **Calendar:** a booked meeting can be put into the phone's calendar with two taps.

**Meetings across time zones**

- A meeting is stored as one moment. Each phone shows it on its own clock, with the other person's
  time next to it when that differs, and the weekday if it is another day there.
- Your hours are times on the clock on which you set them. The server turns them into moments day by
  day, so daylight saving moves nothing. While you set them, you see what they are for members
  elsewhere.
- The server works out every time on somebody else's clock, because an old phone may not know the
  current rules of other countries.
- When a phone travels, the app follows it: all times change to the new clock, also in notifications.
  Your hours stay until you change them, and the app reminds you of that.
- Members see the time zone of your hours, never the one your phone is in. That would be a hint at
  where you are, which only your location page may give.

**Shared files**

- **You:**
  - create folders and upload files of up to 25 MB each
  - share a file or a whole folder with chosen people: with no end, for 1 day, 1 week or 30 days,
    or until a date
  - stop a share at any time
  - hide a file or a folder in a shared folder: only people with whom it is shared itself see it. A new
    file can be hidden from the start
  - see every download: who, which file, when, on which phone, since when that person has been signed in on
    it, and whether it was finished
  - watch a meter of the 500 MB storage
- **Members:** see only what's shared with them, and open it in their phone's apps. They are told that you
  see their downloads.
- **Storage:** files are kept in the database in 512 KB parts. A file counts as uploaded only once
  every part has arrived.

**Locations**

- **A place is chosen** on the map, by searching for a name or an address, from the saved places, or by
  using the phone's position once. It has a name, an address if there is one, and a note.
- **Yours:** you set the place and can clear it at any time. Members ask to see it, for anything from 15
  minutes to 7 days, with an optional reason. You approve (you can change the duration), decline, or
  share with someone who hasn't asked. "Stop" ends access early.
- **What members see:** the place on a map, address, note, "Open in Maps", and how long they can see it.
  They see nothing before approval or after access ends. Each view is logged.
- **Theirs:** a member shares a place with you for up to 7 days and can stop earlier. You see all of them
  in a list or on one map. The server deletes a place when its time is over, or when you turn off
  Location for this member or disable the account.
- **You can ask** members where they are, with a message. They choose a place, or say no with an optional
  reason. Saying no also ends a place that they shared before.
- "Open in Maps" offers Amap and Baidu Maps on phones in China, with the position as those apps expect
  it.

**Messages**

- **You write** to one member, to some, or to all, up to 4,000 characters. Links can be opened.
- **The member** gets a notification. The message then fills the screen, and nothing else can be used
  until it is confirmed. The oldest comes first. Confirming works without a connection, too.
- **You see** who has confirmed, and when. A message that you delete goes away everywhere.

**Rentals**

- **You:** keep a catalog of items, each with a name, category, description, photo, quantity,
  rules, and whether members can see it.
- **Members:**
  - see how many are free now and for their chosen dates
  - apply with a quantity, pickup and return times (up to a year), and a purpose
  - must tick "I agree to the rules"
- **You decide:** approve (with a warning if not enough are free) or decline. Then you mark the
  item picked up, and returned with an optional note on its condition.
- **Ending early and more time:** as for rooms. If a member says that an item is back and it is not, you
  say so, and the rental goes on.
- **Reminders:** the member is told when the return is due within a day. Both of you are told
  when it's overdue.

## 7. Notifications

- Every event (new request, decision, share, reminder) creates a notification, listed under the
  bell button with an unread count.
- While the app is open, updates arrive instantly and also show as phone notifications.
- While it's closed, the app checks about every 15 minutes. Android decides the exact timing: two
  checks can be half an hour apart, and further when the phone saves battery.
- Reminders before a meeting do not wait for that check. The phone has them planned like an alarm clock.
- Tapping a notification opens what it is about. Newer versions of Android bundle several of them, and
  tapping the bundle opens the app.
- Notifications are in the language of the app that shows them, with the times on that phone's clock.
  If your meeting hours are on another clock, the text says which one it is.

## 8. Screens (43)

| Who | Screens |
|---|---|
| You, tabs | Requests (To decide / Approved / All), Rooms, Items, Files, Location (My Location / Members), Accounts |
| You, more | Meetings and Messages, opened from Requests because the tab bar is full; Downloads, opened from Files |
| You, forms | Room, Meeting hours, Item, Share a file or folder, Your location, Share your location, Ask for a location, New message, New account, Account, New password |
| Members, tabs | Home (shortcuts and my requests), Rooms, Meetings, Rent, Files, Location. Tabs for functions they don't have are hidden. |
| Members, forms | Request a room, Book a meeting, Another time for a meeting, Share my location. They apply for an item on the item's own screen. |
| Everyone | Sign in, Request details, Item, Folder, Choose a place on the map, Places on the map, Messages, Message, Notifications, Settings, App icon, Language, Meeting reminders, Software update |

On top of them come the lock and, for members, a message that has to be confirmed.

## 9. Data

| Area | Tables |
|---|---|
| Accounts | profiles, device_sessions |
| Requests | requests (shared fields), plus room_requests, meeting_requests, location_requests, rental_requests, and request_changes (suggested times, and wishes for more time) |
| Rooms | rooms |
| Meetings | meeting_settings (your hours, days off and rules) |
| Locations | owner_location, member_locations, location_asks, saved_places |
| Messages | messages, message_recipients |
| Rentals | items, item_photos |
| Files | folders, files, file_chunks, file_grants, file_views (the downloads) |
| System | notifications, audit_log |

## 10. Security

- A rule on every table decides who sees what, and the app can't get around it. Members see only
  their own requests, files shared with them, messages to them, and your location while they're allowed
  to. Only you see the place that a member shares, until its time is over.
- Members change data only through server functions that check every input.
- Every rule also checks that the phone is the account's current one. A replaced or signed-out
  phone sees nothing, even if its old sign-in token hasn't expired yet.
- Public sign-up is off, so only you create accounts.
- The app contains only the publishable key; the secret key stays inside Supabase. The build on
  GitHub stops if it finds a secret key in the app's settings.
- Each phone keeps the sign-in, the main lists, item photos it has shown and files that were opened,
  in the app's private storage. Signing out deletes all of it, and Google's phone backup leaves it
  out. Shared locations and saved places are never kept there.
- The map and the search are public servers. They learn which part of the world a phone looks at and what
  is typed into the search, but not who asks.
- The lock keeps others out of the app on a phone that is not locked itself. Android checks the
  fingerprint or face and only gives the app its answer.
- A new version comes from this project's releases on GitHub. The app checks that it is Pizzicato and
  complete, and Android only installs it if it is signed with the same key. So whoever can publish releases
  here, or has the key, decides what runs on the phones: protect your GitHub account with a second factor.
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
- **APK:** the fonts are built in, unused code, symbols and libraries are left out, and the native
  code is compressed.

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
- [x] Android app: 43 screens, notifications, reminders, background checks
- [x] iOS-style design kit, every screen redesigned, light and dark
- [x] Black and gold piggy icons: the Note as the app's icon, and 12 to choose from in Settings
- [x] Tuned for Android phones, and made to cope with lost connections (section 11)
- [x] Meetings, with both clocks for people in different time zones
- [x] Fingerprint, face or screen lock at every start, which you can turn off for each account
- [x] Messages from you that have to be confirmed
- [x] Locations in both directions, with a map and a search
- [x] Everything about accounts in the app, also your own name, username and password
- [x] Meeting times that both sides agree on, reminders, and the phone's calendar
- [x] Ending visits and rentals early, and asking for more time
- [x] Downloads that you can follow, and hidden files
- [x] Nicknames
- [x] Updates from inside the app
- [x] The movements of an iPhone, for pages, forms, tabs, buttons and lists
- [x] Six languages, for the app, its notifications and the server's answers
- [x] 86 server tests, 211 app tests, type and lint checks, all passing
- [x] Browser run-through of every flow with two "phones", including lost connections and a paused
  server, in light and dark mode, all passing
- [x] Setup guide (`README.md`) and the GitHub workflow that builds the APK
- [x] Pushed to GitHub
- [x] Compiled into an APK on GitHub, as a test build
- [x] Run-through on every Android version from 7 to 16, in emulators on GitHub (`tests/android`)
- [x] Supabase project set up, and the app connected to it: all server tests and the browser
  run-through also pass there
- [x] Versions 1.0.0, 1.0.1 and 1.0.2 released on GitHub
- [ ] Tested on real phones

## 13. Steps to launch

The times are rough estimates.

**Phase 1: save the code**

- [x] Commit and push everything to this repository.

**Phase 2: server (README, steps 1 to 5)**

- [x] Create the Supabase project and turn off public sign-up.
- [x] Put the database and the server function in place, and check that reminders are on.
- [x] Create your owner account in the dashboard (README, step 4).

**Phase 3: APK (about 20 minutes, mostly waiting)**

- [x] First APK, without a server, to see that it builds, installs and opens.
- [x] Put the server's address and its publishable key into `app/server.json`, and build it again.
- [x] Publish version 1.0.0 on the Releases page. GitHub builds the APK and adds it there. It needs no
  signing key yet. If the build fails, the run's page says why.
- [x] Update the server (section 14), then publish version 1.0.1 in the same way.
- [x] The same for version 1.0.2. Everybody installs this one by hand once more; later ones come from
  Settings > Software Update.

**Phase 4: test on your phone (1 to 2 hours)**

- [ ] Sign in to a member account on a second phone.
- [ ] Try each function from request to decision to notification.
- [ ] Check what emulators can't show:
  - how quickly it opens, how smoothly it scrolls, and how the time wheels feel under a finger
  - whether your phone asks for your finger or your face when the app starts
  - how late notifications come while the app is closed: some phone makers save battery strictly
  - whether a reminder before a meeting comes on time after the phone has been lying around for hours
  - whether GitHub answers where you are, and how quickly the phone loads a new version from it
  - what your phone's home screen does after you change the app icon
  - GPS, indoors and outdoors
  - how quickly the map loads where you are, and whether the search knows your places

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
- **Updates:** update the server first (README, "Update to a new version"). Then raise the version and the
  `versionCode` in `app/app.json`, and publish a release with the new version as its tag. Phones find it
  within half a day. Always sign it with the same key.
- If nobody uses the app for about a week, Supabase pauses the project. Restore it from the
  dashboard; phones stay signed in.
- **Forgotten passwords:** you reset members' passwords in the app; the README has the SQL to
  reset yours if you no longer know it.

## 15. Risks

| Risk | Plan |
|---|---|
| GitHub refuses to build | Build on your own computer (README step 6, option B) |
| Shrinking the APK removes something the app needs | The phone test (phase 4) would show it; shrinking can be turned off in `app/app.json` |
| You lose the signing key | Updates can't install over the old app, so keep two copies |
| The database fills up (500 MB) | Storage meter, 25 MB per-file limit, delete old files |
| The project pauses after a week unused | Restore it in the dashboard |
| Notifications and messages arrive late while the app is closed | They're instant while it is open; a connection that stays open could be added later |
| The map or the search is slow, or stops being free | Both are used through one small file each (`app/src/map/style.ts`, `app/src/lib/place-search.ts`), so another service can take their place. A place can always be typed by hand |
| GitHub is slow or blocked where somebody is | The download goes on where it stopped. The APK can also be sent to the phone as a file |
| Certified Android phones only take apps from developers whom Google knows, also from outside its store: since 30 September 2026 in Brazil, Indonesia, Singapore and Thailand, and in 2027 everywhere | Register with Google before that ([developer.android.com/developer-verification](https://developer.android.com/developer-verification)); there is an account for apps that only a small group gets. Until then, people there need Android's advanced way of installing. Phones without Google's services are not affected |
| The iOS look feels unfamiliar to Android users | The Android back gesture still works everywhere; adjust after the pilot |

## 16. Possible later additions (not built)

- Instant notifications while the app is closed: with a connection that stays open in the background
  (needs a permanent notification and some battery), or with Firebase Cloud Messaging (free, but it only
  reaches phones with Google's services)
- A map service from China, such as Amap or Tianditu, which knows more places there (needs a free key)
- A calendar view of room bookings
- Opening a smart lock automatically during the approved time
- Exporting history to a spreadsheet
- Another function; the per-person switches make that straightforward
- Another language: one more file in `app/src/text`

## 17. Decisions needed from you

1. **Smart lock:** should an approval open a lock, or is a notification enough?
2. **Changes before the pilot:** anything to add or change in the forms, time limits or reminders?
