<h1 align="center">
  <img src="app/assets/images/icon-rounded.png" width="128" alt=""><br>
  Pizzicato
</h1>

Pizzicato is an Android app for a small group that one person, the owner, runs.
The owner gives out accounts. People with an account (members) can:

1. **Ask to enter a room.** They pick the room, the start and end time, the purpose, how many
   visitors come (and who), and any items moved in or out. The owner approves it, can change the
   unlock time, and adds a message, or declines it with a reason. The member is told the result
   and when the room is unlocked. They can complete the visit early, or ask for more time.
2. **See files the owner shares with them.** The owner chooses who sees each file or folder, and
   for how long, can hide single files from everybody but chosen people, and sees who has downloaded
   what, when and on which phone.
3. **Share where they are, both ways.** The owner chooses a place on a map or by searching, and
   decides who sees it and for how long. Members ask to see it, and share places of their own with
   the owner in the same way. Nobody is ever tracked.
4. **Borrow items.** Members browse a list of items, apply for one with dates and a purpose, and
   agree to its rules. The owner approves or declines, then marks it picked up and returned. Members
   can say themselves that it is back, or ask to keep it for longer.
5. **Book a meeting with the owner.** Members see when the owner has time, pick a free time and say
   whether to meet in person, by phone or by video. If a time does not suit one of the two, that one
   suggests another, back and forth, and the meeting is booked once both agree. Their phones remind
   them before it starts, and it can go into the phone's calendar. People in different time zones each
   see their own time, with the other person's next to it.
6. **Get messages from the owner.** A message comes as a notification, and then covers the whole app
   until the member has confirmed it. The owner sees who has.

The owner manages all accounts in the app: names, usernames, passwords and what each person can use.
Everybody can choose a nickname, which the others then see.

Each account can be signed in on **one phone at a time**. Signing in on a new phone signs the old
one out. At every start, the app asks for the phone's **fingerprint, face or screen lock**, unless the
owner has turned that off for the account.

It speaks **English, Spanish, Japanese, Chinese, Korean and Russian**, and follows the phone's language.
New versions are installed **from the app's own settings**.

## How it looks

The app follows the design of iPhone apps (Apple's Human Interface Guidelines) instead of
Android's usual Material look: large titles, rounded grouped lists like the Settings app, a
floating tab bar, round glass buttons at the top, iOS colors, switches and steppers, an inline
calendar and time wheels, and alerts and action sheets in the iOS style. It follows the phone's
light or dark mode. The font is Inter and the symbols are Ionicons, because Apple's own SF Pro
font and SF Symbols may only be used on Apple's platforms. Android still provides the back
gesture, notifications and permission prompts.

## How it is built, and what it costs

| Part | What | Cost |
| --- | --- | --- |
| App | Android, written in TypeScript with React Native and Expo (`app/`) | free |
| Server | [Supabase](https://supabase.com) Free plan: a Postgres database with security rules, sign-in, live updates and one small server function (`supabase/`) | free |
| Maps | [OpenFreeMap](https://openfreemap.org), and [Photon](https://photon.komoot.io) for the search. Both use OpenStreetMap and need no account or key | free |
| APK builds | GitHub Actions free minutes (`.github/workflows/android-apk.yml`), or your own computer | free |
| Installing | The APK file is installed directly; no Play Store account is needed | free |

There is no separate file host: shared files are stored in the database, in parts. A file can be
up to 25 MB, and the free database holds 500 MB in total (the owner's Files tab shows how much is
used). Notifications are made by the app itself, so no push service is needed either (see
[Notifications](#notifications)).

## Set up (once)

You need a computer with [Node.js](https://nodejs.org) 22 or newer, and this repository.

### 1. Create a Supabase project

Sign up at [supabase.com](https://supabase.com), create a new project (the Free plan) and pick a
region near you. Keep the database password somewhere safe. You don't need to change anything under
**Data access**.

### 2. Turn off public sign-up

In the project's **Authentication** settings, turn off **Allow new users to sign up**. Leave the
Email provider turned on.

Do this before step 4. Only you should be able to create accounts, and the first account ever
created becomes the owner.

### 3. Put the database and the server function in place

From the repository folder:

```bash
npm install
```

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <project-ref>
```

```bash
npx supabase db push
```

```bash
npx supabase functions deploy admin-accounts --no-verify-jwt
```

`<project-ref>` is the part before `.supabase.co` in your project's URL. `link` asks for the
database password from step 1. `db push` creates all tables, security rules and server-side
functions from `supabase/migrations/`. The `admin-accounts` function creates and deletes accounts
and resets passwords. It checks for itself that the caller is the owner, which is why it is
deployed with `--no-verify-jwt`.

If `db push` prints `pg_cron is not available, so reminders are off`, turn on the **pg_cron**
extension (Database > Extensions), then run this in the SQL Editor:

```sql
select cron.schedule('pizzicato-reminders', '*/15 * * * *', 'select public.run_reminders()');
select cron.schedule('pizzicato-old-places', '*/15 * * * *', 'delete from public.member_locations where access_until <= now()');
```

The reminders tell members in the hour before an approved visit starts and when a borrowed item
is due back soon. When an item is overdue, they tell both the member and you. Before a meeting, each
phone reminds its person itself. The second line deletes the places that members have shared, once
their time is over.

### 4. Create your owner account

In **Authentication > Users**, choose **Add user > Create new user**:

- Email: `<your-username>@pizzicato.invalid`. For example, `sam@pizzicato.invalid` signs in as `sam`.
  Usernames are 3 to 32 characters: a-z, 0-9, dot, dash or underscore.
- Password: at least 8 characters.
- Tick **Auto Confirm User**. The email address is not real; it only carries the username.

If Supabase answers `Database error creating new user`, the email does not have this form. It has to
end in `@pizzicato.invalid`; your real email address does not work here.

The first account becomes the owner, with every function. Your name in the app starts as your
username. You can change it in the app, under **Settings > Your Account**, and create every other
account there as well.

### 5. Give the app its server

In **Project Settings > API Keys** (and **Data API** for the URL) you find the project URL and the
**publishable** key. Put both into `app/server.json` and commit the file:

```json
{
  "url": "https://<project-ref>.supabase.co",
  "publishableKey": "sb_publishable_..."
}
```

Both are public, also in a public repository: they are inside every copy of the app, and without an
account they open nothing. Never put the **secret** key (`sb_secret_...`) into this file, `app/.env`
or GitHub variables. Everyone could read it in the app, so the build on GitHub stops when it finds
one. The server function gets it from Supabase by itself.

To build the app for another server without changing the file, set two variables instead, always
both of them: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on GitHub (**Settings > Secrets and
variables > Actions > Variables**), or the ones in `app/.env.example` on your own computer.

### 6. Build the APK

#### Option A: on GitHub (free, no Android tools needed)

1. Put this repository on GitHub (a private repository is fine), with your `app/server.json` from
   step 5. The build also works without a server, but that app only opens a page saying it is not
   set up yet.
2. Open **Actions > Android APK > Run workflow**. After about 10 to 15 minutes, the APK is listed
   under the run's **Artifacts**.

To give a version a page and a lasting download link, make a release instead: **Releases > Draft a
new release**, type a new tag with the version from `app/app.json`, such as `v1.0.2`, and publish
it. GitHub builds the APK and adds it to the release about 15 minutes later, as
`pizzicato-1.0.2.apk`. If the tag and the version differ, it stops and says so. Phones that have the
app already find the new version there (see [Update to a new version](#update-to-a-new-version)).

Your own signing key (next section) can wait until you give the app to other people. Android
refuses an APK with no signature at all, so without your key the build uses the test signature
that every React Native project shares. The files under **Artifacts** then end in `-test`. Anyone
can use that signature, so a phone would also accept an update that somebody else made. Phones have
to uninstall such a build before they can install one signed with your key.

Builds are free. In a public repository there is no limit, and anyone can see the code and download
what is on the Releases page (nobody gets in without an account from you). A private repository gets
a monthly allowance of free minutes, which is plenty for occasional builds. If GitHub says that the
job was not started because of payments or the spending limit, look at **Billing & plans** in your
GitHub account's settings, or use option B.

#### Your signing key

Android only installs a new version over an old one if both were signed with the same key. Make
one key once, with `keytool` (it comes with Java):

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore pizzicato.keystore -alias pizzicato -keyalg RSA -keysize 2048 -validity 10000
```

Keep `pizzicato.keystore` and its password safe, and do not commit them: if they are lost, every
phone must uninstall the app before it can install a new version. For GitHub, add these
**Secrets** (not variables):

- `ANDROID_KEYSTORE_BASE64`: the file as text. On Linux run `base64 -w0 pizzicato.keystore`. On a
  Mac run `base64 -i pizzicato.keystore`. In Windows PowerShell run
  `[Convert]::ToBase64String([IO.File]::ReadAllBytes("pizzicato.keystore"))`.
- `ANDROID_KEYSTORE_PASSWORD`: its password.
- Only if you chose differently above: `ANDROID_KEY_ALIAS` (default `pizzicato`) and
  `ANDROID_KEY_PASSWORD` (default: the keystore password).

#### Option B: on your own computer

You need the Android SDK (installed with [Android Studio](https://developer.android.com/studio))
and Java 17. With your server in `app/server.json` (step 5), run:

```bash
cd app
```

```bash
npm ci
```

```bash
npx expo prebuild --platform android
```

```bash
cd android && ./gradlew assembleRelease
```

The APK is `app/android/app/build/outputs/apk/release/app-release.apk`. To sign it with your own
key, put the `PIZZICATO_KEYSTORE` (absolute path), `PIZZICATO_KEYSTORE_PASSWORD`,
`PIZZICATO_KEY_ALIAS` and `PIZZICATO_KEY_PASSWORD` properties in `~/.gradle/gradle.properties`
(see `app/plugins/withReleaseSigning.js`).

### 7. Install it on phones

The app runs on Android 7 and newer. On the phone, open the page of the
[newest release](https://github.com/ZodiaCALs/Pizzicato/releases/latest) and tap the APK under
**Assets**. Or send the APK file to the phone, for example with a chat app, and open it there. Android
asks once to allow installing apps from that source. It may also warn that the app is from an unknown
developer; choose to install anyway.

## Update to a new version

Update the server first: a new app may need something that the old server does not have, and then says
that the server is older than the app.

From the repository folder, get the newest code and put it on the server. Both `supabase` commands
do nothing if the server is up to date already:

```bash
git pull
```

```bash
npm install
```

```bash
npx supabase db push
```

```bash
npx supabase functions deploy admin-accounts --no-verify-jwt
```

Then make a release on GitHub (step 6, option A), with what is new in its text. After changes of your
own, first make `version` and `versionCode` in `app/app.json` higher. From version 1.0.2 on,
phones find it by themselves: a mark on the settings button and one notification say that there is a new
version, and **Settings > Software Update** shows what is new, downloads it and hands it to Android,
which asks before it installs it. The first time, Android also wants to know whether Pizzicato may
install apps. A download that stops goes on later where it was. The app keeps its data and stays signed
in.

Everybody decides for their own phone whether the app looks for new versions by itself (**Check
Automatically**, twice a day), or only after a tap on **Check Now**. Under **Accounts** you see which
version each person uses.

Phones with an older version, or without a connection to GitHub, get the new APK as described in step 7.
It is installed over the old one. Version 1.0.1 goes on working with the new server, but it cannot answer when
somebody suggests another meeting time or asks for more time. An APK that is signed with another key cannot replace the old one: the
app then says that it has to be uninstalled first.

A copy of this project looks for its own releases once `RELEASES_URL` and `RELEASES_PAGE` in
`app/src/lib/config.ts` name it. They have to be public: phones ask without an account.

## Using Pizzicato

### First steps as the owner

1. Sign in with your owner username and password.
2. **Accounts**, then the person button at the top: choose a username, keep or change the suggested
   password, and switch on what the person may use (Rooms, Meetings, Rentals, Files, Location). The
   app shows the username and password once, ready to copy and send.
3. **Rooms** and **Items**: the **+** button at the top adds a room, or an item with an optional
   photo, quantity and rules. In **Files**, **+** adds folders and uploads files, and the **•••**
   button next to a file or folder shares it (see [Files](#files)).
4. **Location > Set Location**: choose a place on the map, search for it, or use where you are at
   that moment. Members only see it after you approve their request, or after you share it with them
   yourself (**Share**), and only for the time you choose. **Stop**, next to each person under **Who
   Can See It**, ends it early.
5. **Requests > Meetings > Set Meeting Hours**: the days and times at which members can meet you, the
   longest meeting, how long before they must ask, and days off.
6. **Requests > Messages**: the **+** button writes to one member, to some, or to all of them.

New requests appear under **Requests > To decide**. Open one to approve it, with a message, or to
decline it, with a reason. Pizzicato warns you if a room is already booked for that time, if you
already have a meeting then, or if not enough items are free, and asks before approving anyway.

### Meetings

Members see your free times for the next 60 days. A time that someone has asked for, or that is
booked, is no longer offered, without saying who has it.

A meeting is booked once both of you agree on its time:

- You approve the time that the member has asked for, or suggest another one (**Other Time**).
- The member confirms it (**Confirm This Time**), or suggests another one of your free times. That can
  go back and forth. Whoever has suggested something can also withdraw it.
- A booked meeting is moved in the same way (**Change Time**). It stays where it is until the other one
  has confirmed the new time.
- Both of you can call it off (**Cancel Meeting**).

**Remind Me**, on the page of a meeting, says when your phone reminds you: at the start, or 5, 10, 15 or
30 minutes, 1 or 2 hours or 1 day before. Several can be on. **Settings > Meeting Reminders** has what
is usual for you. The phone plans the reminders itself, so they come on the minute, also while the app is
closed and without a connection. In the last three hours before one, Android may show an alarm clock at
the top of the screen. **Add to Calendar** opens the phone's calendar with everything filled in. A
meeting that is moved later has to be moved there as well.

### Time zones

Nobody has to work out the time difference:

- Everyone sees all times on their own phone's clock, in the app and in notifications. A meeting also
  shows the other person's time if their clock says something else, such as "23:00 in Tokyo", with the
  weekday if it is another day there.
- Your meeting hours stay on the clock on which you set them. 9:00 stays 9:00 when daylight saving
  starts or ends. While you set the hours, the app shows what they are for members elsewhere.
- When you travel, the app follows your phone to the new time zone, but your meeting hours stay as they
  were at home. The Meetings page tells you so, and **Change Hours** can move them to where you are.
- When a phone changes its time zone while the app is open, the app starts again by itself, so that no
  time on the screen is out of date.

### Ending early, and more time

While a visit goes on, or while a member has an item, the page of the request has two buttons:

- **Complete Visit** or **Complete Rental** ends it before its time. The room or the item is free for
  others at once, and you get a notification. If an item is not back although a member says so, tap **It
  Is Not Back Yet** on the page of the request, and the rental goes on.
- **Ask for More Time** asks you for a later end. You approve it, also with less time, or decline it. You
  are warned if somebody else has the room or the item then.

You can end a visit yourself as well (**End Visit Now**).

### Files

Share a file or a folder with the people who should see it, for as long as you like. A folder shares
everything in it, also what you add later. For something in a shared folder that not everybody should
see, tap the **•••** button next to it and **Hide**. Then only people with whom you share the file or
folder itself can see it, and the page that opens lets you choose them. **Upload a file for chosen
people only** hides a new file from the start.

**Files > Downloads** lists what members have downloaded: who, which file, when, on which phone, since
when they have been signed in on that phone, and whether the download was finished. You can also look at
one person, or at one file (on its sharing page). Opening a file again that is still on the phone is not
a new download. Members are told on their Files page that you see this.

### Places

A place is chosen in one of four ways: on the map, by moving it under the pin; by searching for a name
or an address; from the saved places; or with **Use Where I Am Now**, which reads the phone's position
once. The name and the address can be changed before it is shared.

The **Location** page has two halves:

- For the owner, **My Location** is the place to share, and **Members** shows what members share now,
  one by one or all on one map. **Ask for a Location** asks some of them for a place. They can also say
  no, and then a place that they shared before is gone too.
- For members, the first half is the owner's place, and **My Location** is their own. They choose how
  long the owner sees it, and can stop earlier.

A tap on the small map opens a large one, and **Open in Maps** goes on to a map app of the phone. On a
phone in China, you can choose between Amap, Baidu Maps and others there.

The map and the search come from free public servers (see [Security notes](#security-notes) for what
they learn). They may be slow in some countries, and small shops can be missing. A place that the search
does not find can still be chosen on the map.

### Messages

A message from the owner arrives as a notification. When the member opens the app, the message fills the
screen, and nothing else can be used until they tap **I Have Read This**. That also works without a
connection. If the app is open already, the message appears at once.

**Requests > Messages** shows how many have confirmed each message. Open one to see who has, and when.
**Delete Message** takes it back from everybody, also from phones where it still waits. Members find
their old messages on their **Home** page.

### Accounts

Everything about accounts is under **Accounts**. Tap a person to change their name, their username or
what they may use, to send them a message, to set a new password, to sign them out of their phone, to
turn the lock off (see [below](#fingerprint-face-or-pin)), to disable the account, or to delete it.

Your own account is at the top of that page, and under **Settings > Your Account**. You can change your
name, your username and your password there. Members cannot change theirs, so if they forget a password,
set a new one for them.

Everybody can choose a nickname under **Settings > Nickname**. Requests, notifications and messages then
show it instead of the name. You still see the name behind it under **Accounts**, and can change or
remove a nickname there. Nobody can take a name that somebody else has.

If you forget the owner password yourself, set a new one in the Supabase SQL Editor (put in your own
username and password):

```sql
update auth.users set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf'))
where email = '<your-username>@pizzicato.invalid';
```

### One phone per account

The newest sign-in wins. When an account signs in on another phone, the old phone loses access at
once, and shows that it was signed out the next time it checks: within a minute while it is open,
or when it is opened again. **Sign Out** in Settings (the gear button) ends the sign-in on that phone.

### Fingerprint, face or PIN

Pizzicato is locked every time it starts, and again when you have been away from it for more than a
minute. Android then asks for your fingerprint or face, or else for the PIN, pattern or password of
the phone's screen lock. A phone without a screen lock has to get one first, and the app opens the
phone's settings for that.

After you have signed in with your password, the app is open. If the phone cannot tell that it is you,
sign out on the locked page and sign in again with the password.

The owner can turn this off for each account, also for the own one: **Accounts**, then the person, then
**Ask for Fingerprint, Face or PIN**. It is on for every new account. Their phone follows within a minute,
or at its next start.

### Languages

The app is in the phone's language: English, Spanish, Japanese, Chinese (Simplified), Korean or
Russian, and English for every other one. **Settings > Language** chooses another one for the app
alone. On Android 13 and newer, Pizzicato's page in the phone's settings can do that as well. The app
then starts again by itself.

Notifications come in the same language. Names, messages and whatever else people have written are not
translated.

### App icon

**Settings > App Icon** changes the app's icon on that phone's home screen. There are six designs,
each in gold on black or black on gold. Everyone starts with the Note in gold on black.

| Face | One Line | Snout |
| :-: | :-: | :-: |
| <img src="app/assets/app-icons/face_gold_on_black.webp" width="72" alt="Face, gold on black"> | <img src="app/assets/app-icons/line_gold_on_black.webp" width="72" alt="One Line, gold on black"> | <img src="app/assets/app-icons/snout_gold_on_black.webp" width="72" alt="Snout, gold on black"> |
| <img src="app/assets/app-icons/face_black_on_gold.webp" width="72" alt="Face, black on gold"> | <img src="app/assets/app-icons/line_black_on_gold.webp" width="72" alt="One Line, black on gold"> | <img src="app/assets/app-icons/snout_black_on_gold.webp" width="72" alt="Snout, black on gold"> |
| **Note** | **String** | **Pattern** |
| <img src="app/assets/app-icons/note_gold_on_black.webp" width="72" alt="Note, gold on black"> | <img src="app/assets/app-icons/string_gold_on_black.webp" width="72" alt="String, gold on black"> | <img src="app/assets/app-icons/pattern_gold_on_black.webp" width="72" alt="Pattern, gold on black"> |
| <img src="app/assets/app-icons/note_black_on_gold.webp" width="72" alt="Note, black on gold"> | <img src="app/assets/app-icons/string_black_on_gold.webp" width="72" alt="String, black on gold"> | <img src="app/assets/app-icons/pattern_black_on_gold.webp" width="72" alt="Pattern, black on gold"> |

The home screen shows the new icon a few seconds after you leave the app. On some phones the app then
disappears from there. It is still in the list of all apps, and you can drag it back. While the app
opens, and in Android's own settings, you always see the Note.

### Notifications

While the app is open, news shows at once. While it is closed, the app looks for news about every 15
minutes. Android decides the exact timing: two checks can be half an hour apart, and further when
the phone saves battery, for example while it lies unused for hours. Some phone makers stop apps in
the background altogether. If news never comes on such a phone while the app is closed, or reminders
before a meeting do not come, open Pizzicato's page in the phone's app settings and set its battery use to
**Unrestricted**. Phones of OnePlus, OPPO, Xiaomi and some others also have a switch for apps that start by
themselves, **Auto launch** or **Autostart**: turn it on for Pizzicato.

So a message or a question from the owner can take a quarter of an hour, and sometimes longer, to reach a
phone on which the app is closed.

A tap on a notification opens what it is about. Newer versions of Android put several of them
into one bundle, and a tap on the bundle only opens the app. Open the bundle with its arrow first to
tap one of them.

Notifications are created on the phone itself, so no push service or extra account is involved. Every
notification is also listed under the bell button at the top of each tab.

## Limits of the free setup

- **Storage**: 500 MB for the whole database, shared files included. Each file can be up to 25 MB.
  Good for documents and photos, not for video.
- **Inactivity**: Supabase pauses free projects that go unused for about a week. If that happens,
  open the project in the dashboard and restore it; nothing is lost. Until then the app says that
  the server is not answering, and phones stay signed in.
- **Updates**: there is no app store. You
  [update the server and publish new versions yourself](#update-to-a-new-version), and phones get them
  from GitHub.

Check [supabase.com/pricing](https://supabase.com/pricing) for the current Free plan limits.

## Development

| Folder | What is in it |
| --- | --- |
| `app/src/app` | The screens (Expo Router: every file is a screen; `_layout.tsx` files hold the navigation) |
| `app/src/lib` | Sign-in and the one-phone rule (`session.tsx`), server calls (`api.ts`), what is kept on the phone (`last-visit.ts`, `photo-cache.ts`), the lock (`lock.ts`, `phone-check.ts`), time zones and languages (`zones.ts`, `language.ts`, `phone-watch.ts`), files, notifications, reminders (`reminders.ts`), new versions of the app (`update.ts`) |
| `app/src/text` | Every text of the app, one file for each language |
| `app/src/ui` | The iOS-style design kit: colors and type, lists, buttons, switches, date and time pickers, alerts, sheets, the tab bar, and how things move (`motion.tsx`) |
| `app/src/map` | The map: its look (`style.ts`), and views for the phone and for a browser |
| `app/src/components` | Shared pieces of the screens |
| `app/modules` | The app's own Android code: `app-icon` changes the icon on the home screen (the images are there too), `app-update` looks into a downloaded version of the app and opens Android's installer, `background-check` has Android start the app every 15 minutes or so to look for news while it is closed, `calendar` opens the phone's calendar with a meeting filled in, `dark-mode` keeps the colors right after a change of Android's text size, `language` keeps the language chosen for the app, `map-picture` draws the small maps, `open-file` opens a shared file in another app even when Android has lost track of which apps there are, `phone-check` has Android ask for the fingerprint, the face or the screen lock, `place-lookup` asks the phone for places and addresses, `splash-end` keeps the app in its place after a slow start, `time-zone` says where the phone is without slowing the start down |
| `app/plugins` | Changes to the Android project that Expo makes, such as how pages slide in (`withTransitions.js`) |
| `design/icons` | The paintings of the icons, as Python scripts. `python3 design/icons/make.py` makes every image again; it needs numpy and Pillow |
| `supabase/migrations` | The whole database: tables, security rules and functions |
| `supabase/functions/admin-accounts` | The server function for creating and removing accounts |
| `tests/e2e` | Backend tests: the security rules and every function, against a local database |
| `tests/web` | A browser test that clicks through the main flows with two "phones" |
| `tests/android` | A test that goes through the app on real Android systems, in emulators on GitHub |

A local copy of the whole backend runs in Docker:

```bash
npm run db:start
```

```bash
npm test
```

`npm test` resets the local database and runs the backend tests. In `app/`, `npm run typecheck`,
`npm test` (unit tests) and `npm run lint` check the app.

A text that you add to `app/src/text/en.ts` has to be in the other languages as well; the type check
says where it is missing. The server writes its errors and notifications in English, and the app
translates them, so they are in these files too (at the end). For another language, add its file, then
its name in `app/src/text/index.ts` and in `app/plugins/withLanguages.js`.

The app also runs in a web browser, for trying changes on a computer. Point it at the local
backend (the publishable key is shown by `npx supabase status`) and start it:

```bash
cd app && EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 EXPO_PUBLIC_SUPABASE_KEY=<publishable key> npx expo start --web
```

With that running on a freshly reset database (`npm run db:reset`), `npm run test:web` from the
repository folder runs the browser test. It needs [Playwright](https://playwright.dev) with
Chromium installed.

What a browser cannot show is tested on Android 7, 8, 10, 13 and 16: the phone's own question for a
fingerprint or PIN, its file and photo pickers, GPS, the map, notifications and reminders while the app is
closed, a phone that moves to another time zone or gets another language, the icon on the home screen, an
update from inside the app, and more. On
GitHub, open **Actions > Android test > Run workflow**. Most of it takes about half an hour, and its
pictures are under the run's **Artifacts**. Two of the phones only wait for the background check that
Android starts by itself, which can take an hour.

### Security notes

- The database's security rules decide who can see and do what. The app only shows it. Members see
  only their own requests, the files shared with them, the messages to them, the owner's name and free
  times for meetings, and the owner's location while they are allowed to. Nobody but the owner sees the
  place that a member shares, and it is deleted when its time is over.
- Each phone tells the server its time zone and the version of the app. The owner sees both on the
  person's page. Members see only the time zone of the owner's meeting hours, so they cannot tell from it
  that the owner travels.
- The owner sees each download of a shared file, with the phone and the time. Only the owner can read that
  list.
- For a new version, the app asks GitHub which release is the newest one. GitHub learns the phone's
  internet address from that, as from every visit to a website, but nothing about the account. Before
  Android gets the new version, the app checks that it is Pizzicato and that every byte is as GitHub says.
  Android itself only takes it if it is signed with the same key.
- Members change data only through server-side functions that check every input. The owner edits
  rooms, items and folders directly, under the same security rules.
- The map and the search are public servers. They learn which part of the world a phone looks at and what
  is typed into the search, but not who asks. Nothing about accounts goes there. The phone's own address
  lookup is asked too; it belongs to the maker of the phone's system.
- Decisions and sensitive actions are written to an audit log (the `audit_log` table): approvals,
  suggested, moved and cancelled meetings, sharing and hiding, messages, each time someone views your
  location, sign-ins, nicknames and other account changes.
- A signed-out or replaced phone keeps no access, even while its old sign-in token has not
  expired.
- The lock at every start is for a phone that lies around unlocked or is lent to someone. It comes on top
  of the sign-in, which is what protects the data on the server. Android checks the fingerprint or face
  and only tells the app whether it was right, so neither the app nor the server ever has them.
- Each phone keeps the sign-in, the main lists, item photos it has shown and files that were opened,
  in the app's private storage, so that it opens quickly. Signing out deletes all of it. Shared
  locations are never kept there.
- The secret key is only used inside Supabase (by the `admin-accounts` function). The app carries
  only the publishable key.
