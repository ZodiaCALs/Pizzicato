// Every text of the app, in English. The other languages have the same texts under the same names, so
// the type check finds one that is missing. A text with something in it is a function.

/** A day on some clock. The months count from 0, and the days of the week from Sunday, which is 0. */
export interface Day {
  year: number;
  month: number;
  day: number;
  weekday: number;
}

const count = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const en = {
  // --- Used all over the app -------------------------------------------------------------------

  kit: {
    ok: 'OK',
    cancel: 'Cancel', // closes a form or a question
    back: 'Back',
    closeMenu: 'Close menu',
    loading: 'Loading',
    couldNotLoad: 'Could not load this',
    tryAgain: 'Try Again',
    outdated: (reason: string) => `This may be out of date. ${reason}`,
    // For screen readers: the buttons next to a number, a date and a time. `what` is the name of the row.
    fewer: (what: string) => `Fewer ${what.toLowerCase()}`,
    more: (what: string) => `More ${what.toLowerCase()}`,
    dateOf: (what: string) => `${what} date`,
    timeOf: (what: string) => `${what} time`,
    hourOf: (what: string) => `${what} hour`,
    minuteOf: (what: string) => `${what} minute`,
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    newOnTab: (tab: string, n: number) => `${tab}, ${n} new`,
    list: (names: string[]) => names.join(', '),
    clearSearch: 'Clear search',
  },

  dates: {
    // "Sat 26 Dec", in another year "Sat 2 Jan 2027".
    day: (d: Day, withYear: boolean) => `${DAYS[d.weekday]} ${d.day} ${MONTHS[d.month]}${withYear ? ` ${d.year}` : ''}`,
    dayAndTime: (day: string, time: string) => `${day}, ${time}`,
    toTime: '–', // from one time to another on the same day: "14:00–16:30"
    toDay: ' – ', // from one day to another: "Sat 26 Dec, 22:00 – Sun 27 Dec, 01:00"
    withLength: (range: string, length: string) => `${range} (${length})`,
    list: (ranges: string[]) => ranges.join('; '),
    weekdayAndTime: (weekday: number, time: string) => `${DAYS[weekday]} ${time}`,
    today: (d: Day) => `${LONG_DAYS[d.weekday]} ${d.day} ${LONG_MONTHS[d.month]}`, // over the start page
    month: (month: number, year: number) => `${LONG_MONTHS[month]} ${year}`, // over a calendar
    calendarDay: (d: Day) => `${d.day} ${LONG_MONTHS[d.month]} ${d.year}`, // for screen readers
    // These four begin with Monday.
    calendarWeek: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    weekdayLetters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'], // on round buttons
    weekdayRange: (first: string, last: string) => `${first}–${last}`,
    everyDay: 'Every day',
    allDay: 'All day',
    nextDay: (hours: string) => `${hours} the next day`, // "22:00–02:00 the next day"
    dayBefore: (hours: string) => `${hours} the day before`,

    minutes: (n: number) => `${n} min`,
    hours: (n: number) => `${n} h`,
    hoursAndMinutes: (hours: string, minutes: string) => `${hours} ${minutes}`,
    days: (n: number) => count(n, 'day', 'days'),

    justNow: 'just now',
    ago: (duration: string) => `${duration} ago`,
    yesterday: 'yesterday',
    ended: 'ended',
    left: (duration: string, _minutes: number) => `${duration} left`,

    meters: (n: number) => `${n} m`,
    kilometers: (n: string) => `${n} km`,

    decimalPoint: '.',
    sizes: ['B', 'KB', 'MB', 'GB', 'TB'],
  },

  zones: {
    time: (city: string) => `${city} time`, // "Tokyo time"
    timeIn: (time: string, city: string) => `${time} in ${city}`, // "23:00 in Tokyo"
    named: (time: string, zone: string) => `${time}, ${zone}`, // "Fri 25 Dec, 23:30, Tokyo time"
    withOther: (time: string, there: string) => `${time} (${there})`, // "Fri 25 Dec, 09:30 (23:30 in Tokyo)"
    ahead: (duration: string) => `${duration} ahead of you`,
    behind: (duration: string) => `${duration} behind you`,
    changed: (zone: string) => `All times are now in ${zone}.`,
  },

  errors: {
    network: 'No connection. Check your internet and try again.',
    server: 'The server is not answering right now. Please try again in a moment.',
    unknown: 'Something went wrong.',
    unknownTryAgain: 'Something went wrong. Please try again.',
    wrongSignIn: 'Wrong username or password.',
    tooManyAttempts: 'Too many attempts. Wait a minute and try again.',
    disabled: 'This account has been disabled.',
    sessionExpired: 'Your session ended. Please sign in again.',
    oldServer: 'The server is older than this app. The README tells the owner how to update it.',
    notFound: 'This was not found. It may have been deleted.',
    notAllowed: 'You are not allowed to do this.',
    nameTaken: 'This name is already used.',
    invalid: 'Some values are not allowed. Please check the form.',
    inUse: 'This is still in use.',
  },

  // The functions that can be turned on for an account. The descriptions are for the owner.
  features: {
    rooms: { label: 'Rooms', description: 'Ask to enter rooms' },
    meetings: { label: 'Meetings', description: 'Book a time to meet you' },
    rentals: { label: 'Rentals', description: 'Borrow items from the catalog' },
    files: { label: 'Files', description: 'See files shared with them' },
    location: { label: 'Location', description: 'See your location, and share theirs with you' },
  },

  // Under the symbols at the bottom of the screen, so they have to be short.
  tabs: {
    widest: 4.8, // how wide the widest of them is, in times the size of its letters (the tests measure it)
    home: 'Home',
    rooms: 'Rooms',
    meetings: 'Meetings',
    rent: 'Rent',
    files: 'Files',
    location: 'Location',
    requests: 'Requests',
    items: 'Items',
    accounts: 'Accounts',
  },

  // --- Opening the app and signing in ------------------------------------------------------------

  start: {
    notSetUp: 'Pizzicato Is Not Set Up Yet',
    notSetUpText:
      'This copy of the app is not connected to a server. Steps 1 to 6 in the README show how to set one up and build the app again.',
    cannotConnect: 'Cannot Connect',
    stillWaiting: 'Still waiting for the server. This is what was saved on this phone.',
  },

  signIn: {
    title: 'Sign In',
    intro: 'Sign in with the account you were given.',
    username: 'Username',
    password: 'Password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    onePhone: 'An account can be signed in on one phone at a time. Signing in here signs it out everywhere else.',
    enterUsername: 'Enter your username: 3-32 letters, digits, dots, dashes or underscores.',
    enterPassword: 'Enter your password.',
    // Why somebody is signed out.
    replaced: 'Your account was signed in on another phone, so you were signed out here.',
    replacedBy: (phone: string) =>
      `Your account was signed in on another phone (${phone}), so you were signed out here.`,
    byOwner: 'The owner signed you out. Please sign in again.',
    disabled: 'This account has been disabled. Please contact the owner.',
    ended: 'You were signed out. This happens when your account signs in on another phone or the owner signs you out.',
    noProfile: 'This account is not set up for Pizzicato.',
    expired: 'Your session ended. Please sign in again.',
  },

  // In front of everything, until it is sure that the right person holds the phone.
  lock: {
    title: 'Pizzicato Is Locked',
    text: "Confirm that it is you with your fingerprint, your face or this phone's screen lock.",
    question: 'Unlock Pizzicato', // over Android's own question
    unlock: 'Unlock',
    tooManyAttempts: 'Too many attempts. Wait a moment and try again.',
    failed: 'This phone could not check that it is you. Please try again.',
    noScreenLock: 'This Phone Has No Screen Lock',
    noScreenLockText:
      'Pizzicato asks for your fingerprint, your face or your PIN each time you open it. Set one of them up in the phone settings, then come back.',
    openSettings: 'Open Settings',
  },

  // --- Settings and notifications ------------------------------------------------------------------

  settings: {
    title: 'Settings',
    owner: 'Owner',
    member: 'Member',
    ownerCan: 'You manage everything',
    ownerCanText: 'Accounts, messages, rooms, meetings, items, files and locations.',
    yourAccount: 'Your Account',
    memberCan: 'You can use',
    noFunctions: 'No functions',
    thisPhone: 'This Phone',
    thisPhoneText: 'Your account is signed in on this phone only. Signing in on another phone signs you out here.',
    device: 'Device',
    lock: 'Fingerprint, Face or PIN',
    lockOn: 'At every start',
    lockOff: 'Off', // the lock
    checkNotifications: 'Check Notifications',
    notificationsOn: 'Notifications are on.',
    notificationsOff: 'Notifications are off. Turn them on in the phone settings for Pizzicato.',
    timeZone: 'Time Zone',
    timeZoneText:
      "All times you see, also in notifications, are on this phone's clock. Meetings show the other person's time too.",
    about: 'About',
    version: 'Version',
    server: 'Server',
    signOut: 'Sign Out',
    signingOut: 'Signing Out…',
    signOutQuestion: 'Sign Out?',
    signOutText: 'You can sign in again with your username and password.',
  },

  // What somebody wants to be called, instead of the name that the owner has given the account.
  nickname: {
    title: 'Nickname',
    none: 'None',
    text: 'Requests, notifications and messages show it instead of your name. Leave it empty to use your name again.',
    save: 'Save',
    saved: 'Nickname saved',
    removed: 'Your name is used again.',
    optional: 'Optional', // in the empty field of the owner
  },

  // New versions of the app.
  update: {
    title: 'Software Update',
    app: (version: string) => `Pizzicato ${version}`,
    available: (version: string) => `${version} available`, // in the settings
    isThere: (version: string) => `Version ${version} is available.`,
    isNewest: 'This is the newest version.',
    isComing: (version: string) => `Version ${version} is almost ready. Check again in a few minutes.`, // it is published, without its file
    notChecked: 'Not checked yet.',
    load: (size: string) => `Download and Install (${size})`,
    loading: (version: string) => `Downloading ${version}…`,
    stop: 'Stop',
    goOn: 'Continue Download',
    install: 'Install',
    installText:
      'Android asks before it installs the new version. The first time, you also have to allow Pizzicato to install apps. You stay signed in, and nothing is lost.',
    installElsewhere: 'The new version can be downloaded from the release page.',
    whatIsNew: 'What Is New',
    auto: 'Check Automatically',
    autoText: 'Pizzicato then looks for a new version twice a day, and tells you when there is one. It is only installed if you want it.',
    check: 'Check Now',
    checked: (ago: string) => `Last checked ${ago}.`, // "Last checked 5 min ago."
    openPage: 'Open the Release Page',
    noAnswer: 'GitHub did not answer. Check your connection, or try again later.',
    damaged: 'The download was damaged. Please try again.',
    unsuitable: 'The file of this version cannot be installed on this phone.',
    otherKey:
      'This version is signed with another key, so Android does not install it over this one. Uninstall Pizzicato, then install the new version from the release page. Your account and everything in it stay.',
    noSpace: 'There is not enough free space on this phone.',
    cannotInstall: 'This phone did not open the installer. Try the release page instead.',
    newsTitle: (version: string) => `Pizzicato ${version} is available`, // the notification
    newsText: 'Tap to see what is new, and to install it.',
    newsLoaded: 'It is downloaded. Tap to install it.', // it was loaded while the app was not in front
    inSettings: 'Settings, update available', // for screen readers: the button with a mark
  },

  language: {
    title: 'Language',
    likePhone: 'Same as This Phone',
    text: 'The app starts again in the new language. What people write themselves, such as names and messages, is not translated.',
  },

  appIcon: {
    title: 'App Icon',
    design: 'Design',
    text: 'The home screen shows the new icon a few seconds after you leave the app. On some phones the app then disappears from there. It is still in the list of all apps, and you can drag it back.',
    failed: 'The icon could not be changed.',
    designs: { face: 'Face', line: 'One Line', snout: 'Snout', note: 'Note', string: 'String', pattern: 'Pattern' },
    colors: { gold_on_black: 'Gold on Black', black_on_gold: 'Black on Gold' },
  },

  notifications: {
    title: 'Notifications',
    unread: (n: number) => `Notifications, ${n} unread`,
    readAll: 'Read All',
    markAllRead: 'Mark all read',
    none: 'No Notifications',
    noneText: 'Answers to your requests and other news appear here.',
    channel: 'Requests and updates', // in Android's settings
  },

  // --- Requests of every kind ------------------------------------------------------------------------

  status: {
    waiting: 'Waiting for approval',
    yourAnswer: 'Waiting for your answer', // the owner has suggested another time for the meeting
    theirAnswer: 'Waiting for the member',
    notAnswered: 'Not answered in time', // a meeting whose time has come without an answer
    approved: 'Approved',
    declined: 'Declined',
    cancelled: 'Cancelled',
    upcoming: 'Approved · upcoming', // a visit or a meeting
    unlocked: 'Unlocked now', // the room
    newTime: 'Another time suggested', // for a meeting that is booked already
    moreTime: 'More time requested', // for a visit or a rental
    completed: 'Completed', // a visit that ended before its time
    visitOver: 'Visit over',
    happening: 'Happening now', // the meeting
    meetingOver: 'Meeting over',
    toPickUp: 'Approved · to pick up', // the borrowed item
    borrowed: 'Borrowed',
    overdue: 'Overdue',
    returned: 'Returned',
    sharing: 'Sharing now', // the location
    sharingStopped: 'Sharing stopped',
    sharingEnded: 'Sharing ended',
  },

  // How a member takes a request back, or ends early what was approved.
  cancel: {
    request: { label: 'Withdraw Request', question: 'Withdraw Request?' },
    visit: { label: 'Cancel Visit', question: 'Cancel Visit?' },
    meeting: { label: 'Cancel Meeting', question: 'Cancel Meeting?' },
    rental: { label: 'Cancel Rental', question: 'Cancel Rental?' },
    location: { label: 'Stop Viewing Location', question: 'Stop Viewing Location?' },
    text: 'The owner will see that you cancelled.',
    goBack: 'Go Back', // closes the question without cancelling
  },

  request: {
    title: 'Request',
    titles: { room: 'Room Request', meeting: 'Meeting Request', rental: 'Rental Request', location: 'Location Request' },
    kinds: { room: 'Room', meeting: 'Meeting', rental: 'Rental', location: 'Location' },
    locationFor: (duration: string) => `Location for ${duration}`,
    until: (time: string) => `Until ${time}`,
    notFound: 'Request Not Found',
    from: (name: string, username: string) => `From ${name} (@${username})`,
    with: (name: string) => `With ${name}`,
    reasonIs: (text: string) => `Reason: ${text}`, // why it was declined
    messageIs: (text: string) => `Message: ${text}`,
    send: 'Send Request',
    sent: 'Request sent. You will be notified when the owner answers.',

    details: 'Details',
    purposes: { room: 'Purpose', meeting: 'Topic', rental: 'What it is for', location: 'Reason' },
    askedFor: 'Asked for',
    askedForYourTime: 'Asked for (your time)',
    when: 'When',
    yourTime: 'Your time',
    // On whose clock a time is. Without a name it is the other person's.
    timeOf: (name: string | null, city: string) => `${name ? `${name}'s` : 'Their'} time (${city})`,
    unlockedFor: 'Unlocked', // for the time that follows
    bookedUntil: 'Booked until', // a visit that ended before that
    visitors: 'Visitors',
    visitorNames: (n: number, names: string | null) => (names ? `${n}: ${names}` : `${n}`),
    itemsMoved: 'Items moved',
    quantity: (n: number, item: string) => `${n} × ${item}`,
    movedIn: (item: string) => `${item} (bringing in)`,
    movedOut: (item: string) => `${item} (taking out)`,
    couldSee: 'Could see the location (stopped early)',
    canSee: 'Can see the location',
    item: 'Item',
    pickUp: 'Pick up',
    returnBy: 'Return by',
    rules: 'Rental rules',
    rulesAgreed: 'Agreed',
    rulesNone: 'None',
    pickedUp: 'Picked up',
    returned: 'Returned',

    history: 'History',
    sentAt: 'Sent',
    declinedAt: 'Declined',
    approvedAt: 'Approved',
    cancelledAt: 'Cancelled',
    completedAt: 'Completed',

    openLink: 'Open Link',
    call: (number: string) => `Call ${number}`,
    cannotOpen: 'No app on this phone can open this.',
    isUnlocked: (room: string, time: string) => `${room} is unlocked ${time}.`,
    cancelledDone: 'Cancelled',
  },

  // What the owner does with a request.
  decision: {
    title: 'Your Decision',
    approve: 'Approve',
    decline: 'Decline',
    approved: 'Approved. The member has been notified.',
    declined: 'Declined. The member has been notified.',
    approveAnyway: 'Approve Anyway',
    approveAnywayQuestion: 'Approve Anyway?',
    meetingOverlaps: 'This meeting overlaps other approved meetings.',
    visitOverlaps: 'This visit overlaps other approved visits.',
    notEnough: 'Not enough of this item is free for those dates.',

    unlockRoom: 'Unlock the Room',
    unlockRoomText: 'The room is unlocked for this time. You can change it.',
    from: 'From',
    until: 'Until',
    endAfterStart: 'The end must be after the start.',
    overlaps: (others: string) => `Overlaps: ${others}`,
    seeLocation: 'They Can See Your Location',
    seeFor: 'For', // this long
    seeLocationText: (time: string) => `Starting now, until about ${time}.`,
    itemRemoved: 'This item was removed from the catalog.',
    itemsFree: (free: number, asked: number) => `${free} free for those dates (${asked} asked).`,

    message: 'Message',
    messageToMember: 'Message to the member (optional)',
    roomMessageExample: 'e.g. The key is in the box by the door.',
    reason: 'Reason',
    reasonText: 'The member sees this.',
    reasonQuestion: 'Why is it declined?',
    reasonLabel: 'Reason (the member sees this)',

    rental: 'Rental',
    markPickedUp: 'Mark as Picked Up',
    markedPickedUp: 'Marked as picked up',
    markReturned: 'Mark as Returned',
    markReturnedText: 'You can add a note, e.g. its condition.',
    note: 'Note (optional)',
    returned: 'Returned', // the button under the note
    markedReturned: 'Marked as returned',

    stopSharing: 'Stop Sharing Now',
    stopSharingQuestion: 'Stop Sharing Now?',
    stopSharingText: 'This member will no longer see your location.',
    stop: 'Stop',
    stoppedSharing: 'Stopped sharing',

    otherTime: 'Other Time', // on a button next to Approve and Decline
    changeTime: 'Change Time',
    declineRequest: 'Decline Request',
    declineQuestion: 'Decline This Request?',
    cancelMeeting: 'Cancel Meeting',
    cancelMeetingQuestion: 'Cancel This Meeting?',
    cancelMeetingText: 'The member gets your reason as a notification.',
    cancelMeetingConfirm: 'Cancel It',
    cancelled: 'Cancelled. The member has been notified.',

    meetingTime: 'Meeting Time',
    starts: 'Starts',
    length: 'Length',
    timePassed: 'This time has already passed. Choose another one.',
    memberTime: (name: string | null, city: string, time: string) => `${name ?? 'The member'}'s time (${city}): ${time}`,
    booking: (name: string | null, time: string) => `${name ?? 'A member'} ${time}`, // one of those that overlap
  },

  // The two people of a meeting agree on its time. `name` is what the other one is called.
  meetingTime: {
    title: 'Another Time',
    soFar: 'Time So Far',
    text: (name: string | null) => `${name ?? 'The other person'} has to confirm the new time. Until then, nothing changes.`,
    message: 'Message',
    messageField: 'Message (optional)',
    send: 'Suggest This Time',
    sendAnyway: 'Suggest Anyway',
    sent: (name: string | null) => `Sent. ${name ?? 'The other person'} has to confirm it.`,
    suggestAnother: 'Suggest Another Time',
    yourSuggestion: 'Your Suggestion',
    suggestionOf: (name: string | null) => (name ? `${name} Suggests` : 'Suggested Time'),
    waiting: (name: string | null) => `Waiting for ${name ?? 'the other person'} to confirm this time.`,
    waitingToMove: (name: string | null, time: string) =>
      `Waiting for ${name ?? 'the other person'} to confirm this time. Until then, the meeting stays at ${time}.`,
    insteadOf: 'Instead of',
    takeBack: 'Withdraw Suggestion',
    tookBack: 'Withdrawn', // the suggestion, or the wish for more time
    confirm: 'Confirm This Time',
    confirmed: 'Confirmed. The meeting is booked.',
    keep: 'Keep the Time So Far',
    keepQuestion: 'Keep the Time So Far?',
    keepText: (time: string) => `The meeting stays at ${time}.`,
    keepConfirm: 'Keep It',
    kept: 'The meeting stays as it was.',
    // In the history of a request, above a time and below it.
    youSuggested: 'You suggested',
    theySuggested: (name: string | null) => `${name ?? 'They'} suggested`,
    answers: {
      agreed: 'agreed',
      declined: 'declined',
      replaced: 'replaced',
      taken_back: 'withdrawn',
      closed: 'not answered',
    },
  },

  // Before a meeting. `duration` is how long before.
  reminders: {
    title: 'Remind Me',
    whenBooked: 'This phone reminds you once the meeting is confirmed.',
    text: 'This phone reminds you, also while the app is closed.',
    before: (duration: string) => `${duration} before`,
    atStart: 'At the start',
    none: 'None',
    startsIn: (duration: string) => `Meeting in ${duration}`, // over the notification
    startsNow: 'Meeting now',
    channel: 'Meeting reminders', // in Android's settings
    usual: 'Meeting Reminders',
    usualText:
      'This phone reminds you of every confirmed meeting, also while the app is closed. You can choose other times for a single meeting on its page.',
  },

  calendar: {
    add: 'Add to Calendar',
    text: 'This opens your calendar with everything filled in. If the meeting is moved later, change it there as well.',
    none: 'There is no calendar app on this phone.',
    event: (name: string | null) => (name ? `Meeting with ${name}` : 'Meeting'),
  },

  // A visit or a rental goes on for longer, if the owner approves.
  moreTime: {
    ask: 'Ask for More Time',
    soFar: (time: string) => `So far until ${time}.`,
    until: 'New end',
    reason: 'Reason (optional)',
    mustBeLater: 'The new end must be later than the one so far, and still to come.',
    requested: 'More Time Requested',
    waiting: 'You will be notified when the owner answers.',
    takeBack: 'Withdraw',
    more: (duration: string) => `${duration} more`,
    untilText: 'You can also give less time than was asked for.',
  },

  // A visit or a rental is over before its time.
  complete: {
    visit: {
      label: 'Complete Visit',
      question: 'Complete This Visit?',
      text: 'The owner is notified, and others can have the room from now on.',
    },
    rental: {
      label: 'Complete Rental',
      question: 'Complete This Rental?',
      text: 'Only when you have given everything back. The owner is notified.',
    },
    confirm: 'Complete',
    done: 'Completed. The owner has been notified.',
    // The owner ends a visit.
    end: {
      label: 'End Visit Now',
      question: 'End This Visit?',
      text: 'The member is notified, and others can have the room from now on.',
      confirm: 'End It',
      done: 'Ended. The member has been notified.',
    },
    // The owner has not got the item back.
    saidByMember: 'The member says that it is back.',
    notBack: {
      label: 'It Is Not Back Yet',
      question: 'Not Back Yet?',
      text: 'The rental goes on, and the member is notified.',
      confirm: 'Not Back',
      done: 'The rental goes on. The member has been notified.',
    },
  },

  // --- The start pages -------------------------------------------------------------------------------

  // A member's.
  home: {
    hello: (name: string) => `Hi, ${name}`,
    shortcuts: {
      rooms: { label: 'Request a Room', detail: 'Ask to get in' },
      meetings: { label: 'Book a Meeting', detail: 'Find a time' },
      rentals: { label: 'Rent an Item', detail: 'Borrow things' },
      files: { label: 'Shared Files', detail: 'Open documents' },
      location: { label: 'Location', detail: 'See and share places' },
    },
    noFunctions: 'Your account has no functions turned on yet. Ask the owner to turn them on.',
    myRequests: 'My Requests',
    open: 'Open', // requests that still wait or are in effect
    past: 'Past',
    nothingOpen: 'Nothing Open',
    nothingOpenText: 'Requests you send appear here until they are over.',
    noPast: 'No Past Requests',
  },

  // The owner's.
  inbox: {
    nextMeeting: (time: string, name: string | null) => `${time} with ${name ?? 'a member'}`,
    noHours: 'Set your hours, and members can book a time',
    noMeetings: 'No upcoming meetings',
    toDecide: 'To decide',
    approved: 'Approved',
    all: 'All',
    nothingToDecide: 'Nothing to Decide',
    nothingToDecideText: 'New requests from your members appear here.',
    noRequests: 'No Requests',
  },

  // --- Rooms ----------------------------------------------------------------------------------------

  rooms: {
    upTo: (n: number) => `Up to ${count(n, 'person', 'people')}`,
    none: 'No Rooms Yet',
    // For members.
    enter: 'Request to Enter',
    noneText: 'The owner has not added any rooms.',
    // For the owner.
    add: 'Add room',
    visits: 'Approved Visits',
    noVisits: 'No upcoming visits.',
    all: 'All Rooms',
    allText: 'Tap a room to edit it, or to stop members from asking for it.',
    hidden: 'Hidden', // also for items
    noneOwnerText: 'Add the rooms members can ask to enter with the + button.',

    edit: 'Edit Room',
    new: 'New Room',
    notFound: 'Room Not Found',
    room: 'Room',
    name: 'Name',
    description: 'Description (optional)',
    capacity: 'Capacity',
    capacityUnit: 'People', // in the empty field
    capacityLabel: 'Capacity, people (optional)',
    capacityText: 'Leave the capacity empty if there is no limit.',
    canRequest: 'Members can request it',
    save: 'Save', // in every form of the owner
    saved: 'Room saved',
    added: 'Room added',
    nameRequired: 'Give the room a name.',
    capacityInvalid: 'Capacity is a number of people, or empty.',
    delete: 'Delete Room',
    deleteQuestion: 'Delete Room?',
    deleteText: 'Past requests keep the room name. To keep the room but stop new requests, turn it off instead.',
    deleted: 'Room deleted',
    noUndo: 'This cannot be undone.', // also for items
    deleteConfirm: 'Delete', // the button of every such question
  },

  // A member asks to enter a room.
  visit: {
    title: 'Request a Room',
    send: 'Send',
    sendLabel: 'Send request',
    noRooms: 'No Rooms Available',
    room: 'Room',
    when: 'When',
    starts: 'Starts',
    ends: 'Ends',
    duration: (duration: string) => `Duration: ${duration}`,
    invalidTime: 'The end must be after the start, and a visit can last 30 days at most.',
    booked: (times: string) => `Already booked: ${times}. You can still ask.`,
    bookedNearby: (times: string) => `Booked on these days: ${times}`,
    visitors: 'Visitors',
    holds: (room: string, n: number) => `${room} holds up to ${n}.`,
    visitorCount: 'Number of visitors',
    visitorNames: 'Names of visitors (optional)',
    items: 'Items Moved In or Out',
    itemsText: 'Add the things you will bring in or take out.',
    addItem: 'Add Item',
    removeItem: 'Remove item',
    item: 'Item',
    quantity: 'Quantity',
    bringingIn: 'Bringing in',
    takingOut: 'Taking out',
    purpose: 'Purpose',
    purposeQuestion: 'What is the visit for?',
    roomRequired: 'Choose a room.',
    timeRequired: 'The end must be after the start (30 days at most).',
    purposeRequired: 'Please give the purpose of the visit.',
    itemNameRequired: 'Give each moved item a name, or remove it.',
  },

  // --- Meetings -------------------------------------------------------------------------------------

  // How two people meet.
  meetBy: {
    in_person: { label: 'In Person', title: 'Meeting in Person', details: 'Place', question: 'Where? (optional)' },
    phone: { label: 'Phone', title: 'Phone Call', details: 'Phone number', question: 'Number to call (optional)' },
    video: { label: 'Video', title: 'Video Call', details: 'Link', question: 'Link to the call (optional)' },
  },

  meetings: {
    // For members. `owner` is the owner's name.
    noFreeTimes: 'No Free Times',
    noTime: (owner: string | null) => `${owner ?? 'The owner'} has no time for meetings in the next 60 days.`,
    noTimeThisLong: (owner: string | null) =>
      `${owner ?? 'The owner'} has no time for a meeting this long in the next 60 days.`,
    noTimesSet: (owner: string | null) => `${owner ?? 'The owner'} has not set any times for meetings yet.`,
    meetWith: (owner: string | null) => `Meet with ${owner ?? 'the owner'}`,
    nextFree: (time: string) => `Next free time: ${time}`,
    nextFreeThere: (there: string, difference: string) => `${there}, ${difference}`, // "23:00 in Tokyo, 14 h ahead of you"
    book: 'Book a Meeting',
    yours: 'Your Meetings',

    howLong: 'How Long',
    day: 'Day',
    // Which of the two times on a button is whose.
    legend: (here: string | null, owner: string | null, there: string, difference: string) =>
      `Large: your time${here ? ` (${here})` : ''}. Small: ${owner ?? 'the owner'}'s time (${there}), ${difference}.`,
    howToMeet: 'How to Meet',
    topic: 'Topic',
    topicQuestion: 'What is the meeting about?',
    timeFor: (time: string, owner: string | null, zone: string) => `${time} for ${owner ?? 'the owner'} (${zone})`,
    taken: (time: string, duration: string) => `${time} is not free for ${duration}. Choose another time.`,
    notLoaded: 'The free times for this length are not loaded yet. Please try again.',
    timeRequired: 'Choose a time.',
    topicRequired: 'Please say what the meeting is about.',

    // For the owner.
    title: 'Meetings',
    approved: 'Approved Meetings',
    noUpcoming: 'No upcoming meetings.',
    noHours: 'No Meeting Hours Yet',
    noHoursText:
      'Say when you have time. Members then book a free time, shown on their own clock, and you approve it.',
    setHours: 'Set Meeting Hours',
    travelling: (here: string, hours: string) =>
      `This phone is now on ${here}. Your meeting hours are still in ${hours}.`,
    yourHours: 'Your Meeting Hours',
    yourHoursText: (zone: string) => `These are in ${zone}. Members see them on their own clock.`,
    off: 'Off', // on these days
    timeZone: 'Time Zone',
    longest: 'Longest Meeting',
    notice: 'Shortest Notice', // how long before a meeting members have to ask
    noNotice: 'None',
    changeHours: 'Change Hours',
  },

  meetingHours: {
    title: 'Meeting Hours',
    saved: 'Meeting hours saved',
    canMeet: 'When Members Can Meet You',
    from: 'From',
    until: 'Until',
    addHours: 'Add Hours',
    removeHours: 'Remove These Hours',
    noHoursText: 'Without hours, members cannot book a meeting.',
    daysRequired: 'Choose the days for each part of your hours, or remove it.',
    allDay: 'All day.',
    endsNextDay: 'Ends on the next day.',
    // What the hours are for members elsewhere: "23:00–07:00 for Mei and Ken (Tokyo)".
    hoursFor: (hours: string, people: string, city: string) => `${hours} for ${people} (${city})`,
    people: (names: string[], more: number) => `${names.join(', ')}${more ? ` and ${more} more` : ''}`, // "Mei, Ken and 3 more"
    timeZoneText: 'Your hours stay on this clock when you travel, and when daylight saving starts or ends.',
    zoneHere: 'Where this phone is now',
    zoneSoFar: 'Your hours so far',
    zoneIs: 'Your hours are in',
    rules: 'Rules',
    longest: 'Longest meeting',
    notice: 'Shortest notice',
    rulesText: 'Members must ask at least this long before, so that you have time to answer.',
    daysOff: 'Days Off',
    daysOffText: 'No meetings can be booked on these days. Meetings that are approved already stay.',
    firstDay: 'First day',
    lastDay: 'Last day',
    addDaysOff: 'Add Days Off',
    removeDaysOff: 'Remove These Days',
  },

  // --- Items to borrow --------------------------------------------------------------------------------

  items: {
    available: (free: number, all: number) => `${free} of ${all} available now`,
    allLent: 'All lent out right now',
    // For members.
    search: 'Search items',
    noResults: 'No Results',
    noResultsText: (search: string) => `Nothing matches “${search}”.`,
    nothingToRent: 'Nothing to Rent Yet',
    nothingToRentText: 'The owner has not listed any items.',
    // For the owner.
    add: 'Add item',
    lentOut: 'Lent Out and to Pick Up',
    nothingLent: 'Nothing is lent out.',
    noneNow: 'None right now.',
    catalog: 'Catalog',
    freeNow: (free: number, all: number) => `${free} of ${all} free now`,
    none: 'No Items Yet',
    noneText: 'Add the things members can borrow with the + button.',

    item: 'Item',
    gone: 'Item No Longer Available',
    editButton: 'Edit',
    editLabel: 'Edit item',
    about: 'About',
    rules: 'Rules',

    // A member applies for one.
    apply: 'Apply to Borrow',
    availableThen: (n: number, duration: string) => `${n} available for these dates (${duration}).`,
    howMany: 'How many',
    pickUp: 'Pick up',
    returnBy: 'Return by',
    notEnough: 'Not enough are free for these dates. You can still apply.',
    unavailable: 'This item cannot be borrowed right now.',
    purpose: 'Purpose',
    purposeQuestion: 'What do you need it for?',
    agree: 'I agree to the rules above',
    send: 'Send Application',
    sent: 'Application sent. You will be notified when the owner answers.',
    returnAfterPickup: 'The return time must be after pickup.',
    purposeRequired: 'Please say what you need it for.',
    agreeRequired: 'Please agree to the rental rules.',

    // The owner's form.
    edit: 'Edit Item',
    new: 'New Item',
    notFound: 'Item Not Found',
    addPhoto: 'Add Photo',
    changePhoto: 'Change Photo',
    removePhoto: 'Remove Photo',
    photoTooLarge: 'This photo is too large.',
    photoFailed: 'The photo could not be read.',
    details: 'Details',
    name: 'Name',
    category: 'Category (optional)',
    description: 'Description (optional)',
    youHave: 'How many you have',
    show: 'Show to members',
    showText: 'Members see how many are free for the dates they choose.',
    rulesField: 'Rules members must agree to (optional)',
    rulesText: 'Members must agree to these before they apply.',
    saved: 'Item saved',
    added: 'Item added',
    nameRequired: 'Give the item a name.',
    delete: 'Delete Item',
    deleteQuestion: 'Delete Item?',
    deleteText: 'Past rentals keep the item name. To keep the item but hide it, turn off “Show to members”.',
    deleted: 'Item deleted',
  },

  // --- Shared files -------------------------------------------------------------------------------------

  files: {
    folder: 'Folder',
    // For members.
    nothingShared: 'Nothing Shared Yet',
    nothingSharedText: 'Files and folders the owner shares with you appear here.',
    sharedWithYou: 'Shared with You',
    sharedWithYouText: 'Tap a file to open it. The owner sees when you download a file, and on which phone.',
    folderSharedUntil: (time: string) => `Shared until ${time}`,
    sharedUntil: (time: string) => `shared until ${time}`, // after the size and the date of a file

    opening: (name: string) => `Opening ${name}…`,
    preparing: (name: string) => `Preparing ${name}…`, // to send it to another app
    uploading: (name: string) => `Uploading ${name}…`,
    unfinished: 'Upload not finished',
    noApp: 'No App Can Open This File',
    noAppText: 'No app on this phone can show this type of file. Send it to another app instead?',
    noAppSend: 'Send to…',
    cannotShare: 'Sharing is not available on this phone.',
    empty: 'This file is empty.',
    tooLarge: 'Files can be up to 25 MB.',

    // For the owner.
    moreFor: (name: string) => `More for ${name}`,
    add: 'Add',
    newFolder: 'New folder',
    upload: 'Upload a file (up to 25 MB)',
    uploaded: (name: string) => `${name} uploaded. Share it to let members see it.`,
    uploadHidden: 'Upload a file for chosen people only',
    uploadedHidden: (name: string) => `${name} uploaded. Now choose who can see it.`,
    newFolderTitle: 'New Folder',
    folderName: 'Folder name',
    create: 'Create',
    folderCreated: 'Folder created',
    open: 'Open',
    share: 'Share with members',
    send: 'Send to another app',
    // A file in a shared folder that only some of the people can see.
    hidden: 'Hidden',
    hide: 'Hide',
    nowHidden: 'Hidden. Now choose who can still see it.',
    stopHiding: 'Stop hiding',
    noLongerHidden: 'Everybody who can see the folder can see it again.',
    rename: 'Rename',
    renameFolder: 'Rename Folder',
    renameFile: 'Rename File',
    name: 'Name',
    folderRenamed: 'Folder renamed',
    fileRenamed: 'File renamed',
    delete: 'Delete',
    deleteUnfinished: 'Delete unfinished upload',
    deleteFolderQuestion: 'Delete Folder?',
    deleteFolderText: (name: string) => `"${name}" and everything in it will be deleted.`,
    folderDeleted: 'Folder deleted',
    deleteFileQuestion: 'Delete File?',
    deleteFileText: (name: string) => `"${name}" will be deleted.`,
    fileDeleted: 'File deleted',
    storage: (files: number, size: string, database: string) =>
      `${count(files, 'file', 'files')}, ${size}. Database: ${database} of the free 500 MB.`,
    emptyFolder: 'This Folder Is Empty',
    emptyFolderText: 'Add a folder or upload a file with the + button.',
    shareFolder: 'Share this folder',
  },

  // The owner shares a file or a folder.
  share: {
    title: (name: string) => `Share ${name}`.trim(),
    sharedWith: 'Shared With',
    folderText:
      'Sharing a folder shares everything in it, including what you add later and its subfolders, but not what is hidden.',
    onlyThese: 'Only these people can see it.',
    hiddenText: 'When it is hidden, only people you share it with directly can see it, not everybody who can see the folder.',
    // People who see it because the folder around it is shared with them.
    throughFolder: 'Seen Through a Folder',
    hiddenFrom: 'Hidden From',
    folder: (name: string) => `Folder: ${name}`,
    member: 'Member', // whose name is not known
    until: (time: string) => `Until ${time}`,
    ended: (time: string) => `Ended ${time}`,
    noEndDate: 'No end date',
    stop: 'Stop',
    stopWith: (name: string) => `Stop sharing with ${name}`,
    notShared: 'Not shared with anyone.',
    stopQuestion: 'Stop Sharing?',
    stopText: (name: string) => `${name} will no longer see it.`,
    stopped: 'Stopped sharing',
    addPeople: 'Add People',
    everyoneHasIt: 'Everyone already has it.',
    noAccounts: 'No accounts yet.',
    accessEnds: 'Access Ends',
    ends: 'Ends',
    never: 'No end',
    oneDay: '1 day',
    oneWeek: '1 week',
    thirtyDays: '30 days',
    onDate: 'On a date…',
    on: 'On', // this date
    share: 'Share',
    shareWith: (n: number) => `Share with ${n} People`, // two or more
    shared: (n: number) => `Shared with ${count(n, 'person', 'people')}. They have been notified.`,
    someone: 'Someone', // whose account is deleted
  },

  // Who has downloaded which file: only the owner sees this.
  downloads: {
    title: 'Downloads',
    text: 'Who has downloaded what, when and on which phone',
    footer: 'A file that is still on a phone opens there without another download.',
    none: 'No Downloads Yet',
    noneText: 'When a member opens a shared file, it is listed here.',
    person: 'Person',
    everybody: 'Everybody',
    phone: (phone: string | null) => phone ?? 'Unknown phone',
    session: (time: string) => `Signed in on it since ${time}`,
    broken: 'Not finished', // the download
  },

  // --- Messages from the owner -----------------------------------------------------------------------------

  messages: {
    title: 'Messages',
    message: 'Message',
    from: (owner: string | null) => `Message from ${owner ?? 'the Owner'}`,
    notFound: 'Message Not Found',

    // It covers the app of a member until it is confirmed.
    confirm: 'I Have Read This',
    confirmFirst: 'Confirm this message to go on.',
    more: (n: number) => `${count(n, 'more message', 'more messages')} after this one`,
    youConfirmed: 'You confirmed it',
    none: 'No Messages',
    noneText: 'Messages from the owner appear here.',

    // For the owner.
    new: 'New message',
    newTitle: 'New Message',
    noneShort: 'Send a text that members have to confirm',
    noneOwnerText: 'A message covers the whole app of a member until they confirm it. Write the first one with the + button.',
    listText: 'A message covers the app of each member until they confirm it.',
    confirmedBy: (n: number, all: number) => `${n} of ${all} confirmed`,
    write: 'Write a message',
    sendText: 'They get a notification. The next time they open Pizzicato, they have to confirm the message before they can go on.',
    to: 'To',
    everybody: 'Choose All',
    nobody: 'Choose None',
    send: 'Send',
    sent: 'Message sent',
    notYet: (n: number) => `Not Confirmed Yet (${n})`,
    confirmed: (n: number) => `Confirmed (${n})`,
    delete: 'Delete Message',
    deleteFooter: 'It also goes away on the phones where it still waits.',
    deleteQuestion: 'Delete This Message?',
    deleteText: 'Nobody can read it any more, also those who have confirmed it.',
    deleted: 'Message deleted',
  },

  // --- Locations: the owner's and those of members ---------------------------------------------------------

  location: {
    place: 'Location',
    map: 'Map',
    showMap: 'Show the large map',
    updated: (ago: string) => `Updated ${ago}`, // "Updated 5 min ago"
    openInMaps: 'Open in Maps',
    amap: 'Amap',
    baidu: 'Baidu Maps',
    otherMaps: 'Another Map App',
    copyAddress: 'Copy Address',
    copy: 'Copy',
    copied: 'Copied',
    noMaps: 'This map app is not on this phone.',
    me: 'Me',
    mine: 'My Location', // the half of the page with the own one
    over: 'Not Shared Any More',
    overText: 'The time for this location is over, or somebody has stopped sharing it.',

    // For members.
    off: 'Location Is Off',
    offText: 'Location is not turned on for your account.',
    waiting: 'Your request is waiting for the owner. You will get a notification when it is answered.',
    ask: "Ask to See the Owner's Location",
    askText: 'The owner chooses which place to share. You can see it for the time they allow.',
    forHowLong: 'For how long',
    reason: 'Reason (optional)',
    youCanSee: (until: string, left: string) => `You can see this until ${until} (${left}).`,
    ownerIsAt: 'The Owner Is At',
    notShared: 'No Location Shared',
    notSharedText: 'You have access, but the owner has not set a location. Pull down to check again.',
    yourRequests: 'Your Location Requests',
    // The place that a member shares with the owner.
    sendMine: 'Share My Location',
    sendAnother: 'Share Another Place',
    notSharingMineText: (owner: string | null) => `${owner ?? 'The owner'} does not see where you are.`,
    canSeeUntil: (owner: string | null, until: string, left: string) =>
      `${owner ?? 'The owner'} can see this until ${until} (${left}).`,
    stopMine: 'Stop Sharing',
    stopMineText: (owner: string | null) => `${owner ?? 'The owner'} will no longer see your location.`,
    savedPlacesMineText: 'Tap a place to share it.',
    asksYou: (owner: string | null) => `${owner ?? 'The owner'} asks where you are`,
    asksYouText: 'You choose which place to share, and for how long.',
    decline: 'Do Not Share',
    declineQuestion: 'Do Not Share?',
    declineText: 'You can add a reason.',
    declineConfirm: 'Do Not Share',
    declined: 'The owner has been told.',

    // For the owner.
    sharing: 'You Are Sharing',
    notSharingText: 'Members who have access see nothing until you set a location.',
    none: 'No location',
    set: 'Set Location',
    clear: 'Stop Sharing This Place',
    clearQuestion: 'Stop Sharing a Location?',
    clearText: 'Members with access will see no location.',
    clearConfirm: 'Clear',
    cleared: 'Location cleared',
    nowSharing: (place: string) => `Now sharing: ${place}`,
    whoCanSee: 'Who Can See It',
    whoCanSeeText: 'Members can also ask for access. You approve each request.',
    share: 'Share',
    shareLabel: 'Share with members',
    member: 'Member', // whose name is not known
    accessUntil: (time: string, left: string) => `Until ${time} · ${left}`,
    stop: 'Stop',
    stopQuestion: 'Stop Sharing?',
    stopText: (name: string | null) => `${name ?? 'This member'} will no longer see your location.`,
    stopped: 'Stopped sharing',
    nobody: 'Nobody can see your location.',
    // What members share with the owner. `n` of them do so now.
    members: (n: number) => (n ? `Members (${n})` : 'Members'),
    noMembers: 'Nobody Shares a Location',
    noMembersText: 'Members can share a place with you on their Location page.',
    sharedWithYou: 'Shared with You',
    showAll: 'Show All on the Map',
    askMembers: 'Ask for a Location',
    askMembersText: 'They get a notification and choose which place to share.',
    waitingFor: 'Waiting for an Answer',
    askedAgo: (ago: string) => `Asked ${ago}`,
    takeBack: 'Withdraw', // the question
    takenBack: 'Withdrawn',
    savedPlaces: 'Saved Places',
    savedPlacesText: 'Tap a place to share it now.',
    noSavedPlaces: 'No saved places',
    noSavedPlacesText: 'When you set a location, turn on “Save to My Places” to pick it with one tap next time.',
    deletePlace: (place: string) => `Delete ${place}`,
    deletePlaceQuestion: 'Delete Saved Place?',
    placeDeleted: 'Place deleted',
  },

  // The form for a place to share.
  setLocation: {
    title: 'Your Location',
    share: 'Share',
    shareLabel: 'Share this location',
    choosePlace: 'Choose on the Map or Search',
    changePlace: 'Choose Another Place',
    whereIAm: 'Use Where I Am Now',
    whereIAmText: 'Your position is read only when you tap “Use Where I Am Now”. It is never tracked.',
    place: 'Place',
    placeName: 'Name, e.g. Home or Studio',
    address: 'Address (optional)',
    note: 'Note',
    noteField: 'Note (optional)',
    save: 'Save to My Places',
    updated: 'Location updated. Members with access see it now.',
    placeRequired: 'Choose a place first.',
    nameRequired: 'Give the place a name.',
    currentPosition: 'Current position', // the name of a place without an address
    turnedOff: 'Location is turned off on this phone. Turn it on, then try again.',
    positionNotFound: 'Your position could not be found. Try again near a window, or type the place.',
    notPermitted: 'Allow location access for Pizzicato to use your current position.',
  },

  // The map on which a place is chosen.
  pickPlace: {
    title: 'Choose a Place',
    search: 'Search for a place or an address',
    searchText: 'For example the name of a station, a shop or a street.',
    found: 'Places',
    foundText: 'From OpenStreetMap and this phone. A place that is missing can be chosen on the map.',
    nothing: (text: string) => `Nothing was found for “${text}”. You can also choose the place on the map.`,
    noSearch: 'The search is not answering right now. You can also choose the place on the map.',
    unnamed: 'Place on the map', // one without a name or an address
    noAddress: 'No address known',
    tooFar: 'Move closer to choose a place, or search for it.',
    finding: 'Finding the address…',
    choose: 'Choose This Place',
  },

  // A member shares a place with the owner.
  sendLocation: {
    title: 'Share My Location',
    send: 'Share',
    sendLabel: 'Share this location',
    text: (owner: string | null) => `${owner ?? 'The owner'} sees the place until the time is up. You can stop it earlier.`,
    sent: 'Location shared',
  },

  // The owner asks members for a place.
  askLocation: {
    title: 'Ask for a Location',
    ask: 'Ask',
    who: 'Who',
    whoText: 'They get a notification and choose which place to share with you. They can also say no.',
    asked: 'They have been asked',
  },

  // The owner lets members see the location without being asked.
  shareLocation: {
    title: 'Share Location',
    share: 'Share',
    with: 'With',
    withText: 'They are notified and can see the place you share until the time is up.',
    howLong: 'For How Long',
    duration: 'Duration',
    message: 'Message',
    messageField: 'Message (optional)',
    shared: 'Location shared',
  },

  // --- Accounts ---------------------------------------------------------------------------------------------

  accounts: {
    yours: 'You',
    members: 'Members',
    search: 'Search accounts',
    new: 'New account',
    none: 'No Accounts Yet',
    noneText: 'Create an account for each person with the + button, then give them the username and password.',
    listText: 'Each account can be signed in on one phone at a time.',
    disabledPill: 'Disabled',
    notSignedIn: 'Not signed in',
    onPhone: (phone: string | null, seen: string) => `On ${phone ?? 'a phone'} · seen ${seen}`, // "seen 5 min ago"
    appVersion: (version: string) => `version ${version}`, // of the app on that phone

    // Members to choose from.
    noMembers: 'No member accounts yet.',
    functionOff: (name: string) => `${name}: off for this account`, // `name` is one of the functions
    accountDisabled: 'Account disabled',

    account: 'Account',
    notFound: 'Account Not Found',
    cannotSignIn: 'Disabled: cannot sign in',
    profile: 'Profile',
    name: 'Name',
    nameHint: 'Shown in the app',
    nameLabel: 'Name shown in the app',
    timeZone: 'Time zone',
    canUse: 'What They Can Use',
    saveChanges: 'Save Changes',
    saved: 'Saved. Their app updates within a minute.',
    savedOwn: 'Saved',
    usernameText: 'They sign in with this name from now on. Tell them when you change it.',
    ownUsernameText: 'You sign in with this name from now on.',
    usernameChanged: (username: string) => `Saved. The username is now ${username}.`,

    contact: 'Contact',
    sendMessage: 'Send a Message',
    askLocation: 'Ask for a Location',

    signIn: 'Sign-In',
    lock: 'Ask for Fingerprint, Face or PIN',
    lockText: 'The app then asks at every start, and after more than a minute away. The phone needs a screen lock for that.',
    ownLockText: 'The app then asks at every start on your phone, and after more than a minute away.',
    lockOn: 'The app asks from now on.',
    lockOff: 'The app no longer asks.',
    signOut: 'Sign Out of Their Phone',
    signOutQuestion: 'Sign Out of Their Phone?',
    signOutText: (name: string) => `${name} must sign in again.`,
    signOutConfirm: 'Sign Out',
    signedOut: 'Signed out',
    newPassword: 'Set a New Password',
    changePassword: 'Change Password', // the owner's own
    enabled: 'Account enabled', // the switch
    nowEnabled: 'Account enabled',
    nowDisabled: 'Account disabled',
    disableQuestion: 'Disable This Account?',
    disableText: 'They are signed out and cannot sign in until you enable it again.',
    disable: 'Disable',
    recentRequests: 'Recent Requests',
    noRequests: 'No requests yet.',
    delete: 'Delete Account',
    deleteText: 'Deletes the account and all its requests. This cannot be undone.',
    deleteQuestion: 'Delete This Account?',
    deleteQuestionText: (name: string) => `${name}'s account and all its requests are deleted. This cannot be undone.`,
    deleteConfirm: 'Delete',
    deleted: 'Account deleted',

    // A new one.
    newTitle: 'New Account',
    create: 'Create',
    createLabel: 'Create account',
    signInDetails: 'Sign-In Details',
    usernameRule: 'Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore.',
    passwordRule: (min: number, max: number) => `Passwords are ${min}-${max} characters.`,
    randomPassword: 'New random password',
    canUseText: 'You can change this later.',

    // What the owner gives to the person.
    giveThese: 'Give These to the Person',
    giveTheseText: 'The password is not shown again. You can always set a new one.',
    toCopy: (username: string, password: string) => `Pizzicato\nUsername: ${username}\nPassword: ${password}`,
    copy: 'Copy',
    copied: 'Copied',
    done: 'Done',
  },

  password: {
    title: 'New Password',
    set: 'Set',
    next: 'New password',
    memberText: 'They are signed out and need the new password.',
    current: 'Current password',
    ownText: 'You stay signed in on this phone.',
    changed: 'Password changed',
    wrongCurrent: 'The current password is wrong.',
  },

  // --- Texts from the server ---------------------------------------------------------------------------------

  // The server writes in English, as it does not know the language of a phone. The app finds what it has
  // written among the texts below and says it in its own language (see server.ts). So here the English
  // has to be word for word what is in supabase/, and the tests compare the two.
  //
  // A word in braces is what the server fills in. {number}, {duration} and {time} are what they say, also
  // with a digit behind them where there are two. {message} is what somebody has written, and can be
  // missing. Anything else is a name. A translation can have them in another order.

  // Why the server did not do something.
  refusals: {
    signIn: 'Please sign in.',
    signInAgain: 'Please sign in again.',
    signedOut: 'You were signed out. Please sign in again.',
    replaced: 'Your account was signed in on another device.',
    disabled: 'This account has been disabled by the owner.',
    noProfile: 'This account has no Pizzicato profile.',
    noDevice: 'This device could not be identified.',
    onlyOwner: 'Only the owner can do this.',
    functionOff: 'Your account cannot use this function.',
    name: 'Names are 1-80 characters.',
    nickname: 'Nicknames are up to 40 characters.',
    nameUsed: 'Somebody else already has this name.',
    noAccount: 'This account does not exist.',
    noMember: 'No member account with this id.',
    ownDevice: 'You cannot sign yourself out from here.',

    reason: 'Please give a reason.',
    longMessage: 'Please shorten the message.',
    longNote: 'Please shorten the note.',
    longPurpose: 'Please shorten the purpose.',
    longReason: 'Please shorten the reason.',
    longText: 'Please shorten the text.',
    longTexts: 'Please shorten the text (2000 characters max).',
    noRequest: 'This request does not exist.',
    decided: 'This request was already decided or cancelled.',
    requestOver: 'This request can no longer be cancelled.',
    timeChanged: 'Another time has been suggested meanwhile.',
    sameTime: 'This is the time that you already have. Please choose another one.',
    otherSide: 'Only the other side can answer this.',
    needsTime: 'Suggest another time, or end the request.',
    notUpToDate: 'This is no longer up to date. Please look at it again.',
    visitOver: 'This visit is already over. Please send a new request.',
    rentalOver: 'This rental is already over. Please send a new request.',
    laterEnd: 'The new end must be later than the old one.',
    over: 'This is already over.',
    notStarted: 'This has not started yet.',
    notReturnedByMember: 'This item was not returned by the member.',

    noRoom: 'This room is not available.',
    visitPurpose: 'Please give the purpose of the visit.',
    visitEnd: 'The end time must be after the start time.',
    visitStartPassed: 'The start time has already passed.',
    visitTooFar: 'Requests can be at most one year ahead.',
    visitTooLong: 'A visit can last at most 30 days.',
    visitors: 'The number of visitors must be at least 1.',
    roomFull: '{room} holds at most {number} people.',
    movedItems: 'Check the names and quantities of moved items.',
    movedItemsNumber: 'List up to 50 items.',
    movedItemName: 'Each item needs a name.',
    movedItemQuantity: 'Quantities are whole numbers.',
    unlockEnd: 'The unlock end must be after its start.',
    unlockPassed: 'This unlock window has already ended.',
    visitsOverlap: '{number} approved visit(s) overlap this time.',
    bookingsRange: 'Ask for at most three months at a time.',

    timeZone: 'This time zone is not known.',
    longestMeeting: 'Meetings can last between 15 minutes and 8 hours.',
    notice: 'Members can be asked to book at most two weeks before.',
    meetingHours: 'Give each part of your hours its days, a start and an end.',
    daysOff: 'The last day off must not be before the first.',
    meetingLength: 'Meetings can last between 15 min and {duration}.',
    meetBy: 'Choose how you want to meet.',
    meetingTopic: 'Please say what the meeting is about.',
    meetingsWaiting: 'You already have 5 meetings waiting for an answer.',
    changedTooOften: 'This was changed very often already. Please start again with a new request.',
    timeTaken: 'This time is no longer free. Please choose another one.',
    timePassed: 'This time has already passed. Choose another one.',
    meetingTooFar: 'Meetings can be at most one year ahead.',
    meetingLengthOwner: 'Meetings can last between 5 minutes and 8 hours.',
    meetingOverlaps: 'Another approved meeting overlaps this time.',
    meetingsOverlap: '{number} approved meetings overlap this time.',
    meetingOver: 'This meeting can no longer be cancelled.',

    noItem: 'This item is not available.',
    rentalPurpose: 'Please say what you need it for.',
    rentalEnd: 'The return time must be after pickup.',
    pickupPassed: 'The pickup time has already passed.',
    returnPassed: 'The return date has already passed.',
    rentalTooLong: 'Rentals can be at most one year ahead and one year long.',
    noneLeft: 'None of this item can be borrowed right now.',
    quantity: 'Choose between 1 and {number}.',
    onlyAvailable: 'Only {number} available for those dates.',
    onlyFree: 'Only {number} free for those dates.',
    rules: 'Please agree to the rental rules.',
    notToPickUp: 'Only approved rentals that are not picked up yet.',
    notToReturn: 'Only approved rentals that are not returned yet.',

    locationWaiting: 'You already have a location request waiting.',
    locationTime: 'Choose between 5 minutes and 7 days.',
    locationOff: 'Turn on Location for this member first.',
    accessEnded: 'This access has already ended.',
    placeName: 'Give the place a name.',
    coordinates: 'Give both latitude and longitude, or neither.',
    tooManyPlaces: 'You can save up to 100 places. Delete one first.',

    messageEmpty: 'Please write a message.',
    messageAccounts: 'One of these accounts is disabled or deleted.',
    noMessage: 'This message does not exist.',

    noFile: 'This file does not exist.',
    noFolder: 'This folder does not exist.',
    noParentFolder: 'The parent folder does not exist.',
    noFileOrFolder: 'This file or folder does not exist.',
    fileName: 'File names are 1-200 characters.',
    folderName: 'Folder names are 1-120 characters, without / or \\.',
    folderExists: 'A folder with this name already exists here.',
    fileTooLarge: 'Files can be up to 25 MB.',
    fileUploaded: 'This file has already been uploaded.',
    fileNotShared: 'This file is not shared with you.',
    fileDamaged: 'The file data was damaged in transfer.',
    fileParts: 'The upload was split incorrectly.',
    filePart: 'Unexpected part of the file.',
    filePartTooLarge: 'Each part can be up to 512 KB.',
    filePartMissing: 'This part of the file is missing.',
    uploadIncomplete: 'Received {number} of {number2} parts ({number3} of {number4} bytes).',
    shareOne: 'Share either one file or one folder.',
    shareEnd: 'The end date must be in the future.',
    shareWithNobody: 'Choose at least one member.',
    filesOff: 'Turn on Files for: {names}',
    noShare: 'This share does not exist.',

    // Of the function that makes and changes accounts.
    onlyOwnerAccounts: 'Only the owner can manage accounts.',
    ownerAccount: 'The owner account cannot be changed here.',
    chooseAccount: 'Choose an account.',
    enterUsername: 'Enter a username.',
    username: 'Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore, starting with a letter or digit.',
    usernameTaken: 'This username is already used.',
    enterPassword: 'Enter a password.',
    password: 'Passwords are 8-72 characters.',
    notCreated: 'The account could not be created.',
    usernameNotChanged: 'The username could not be changed.',
    passwordNotChanged: 'The password could not be changed.',
    notDeleted: 'The account could not be deleted.',
    failed: 'The request failed.',
    wentWrong: 'Something went wrong.',
  },

  // Notifications: a title, and what is below it.
  news: {
    roomRequest: 'New room request',
    roomApproved: 'Room request approved',
    roomDeclined: 'Room request declined',
    roomSoon: 'Room visit soon',
    meetingRequest: 'Meeting request',
    meetingApproved: 'Meeting approved',
    meetingApprovedOther: 'Meeting approved for another time',
    meetingMoved: 'Meeting moved',
    meetingDeclined: 'Meeting request declined',
    meetingCancelled: 'Meeting cancelled',
    meetingSoon: 'Meeting soon',
    meetingToMove: 'New time for a meeting',
    meetingSuggestion: 'Another meeting time',
    meetingConfirmed: 'Meeting confirmed',
    meetingStays: 'Meeting time stays',
    moreTime: 'More time requested',
    extended: 'More time approved',
    notExtended: 'Not extended',
    visitCompleted: 'Visit completed',
    visitEnded: 'Visit ended',
    itemReturned: 'Item returned',
    itemNotBack: 'Item not back yet',
    rentalRequest: 'Rental application',
    rentalApproved: 'Rental approved',
    rentalDeclined: 'Rental application declined',
    returnSoon: 'Return due soon',
    overdue: 'Rental overdue',
    locationRequest: 'Location request',
    locationShared: 'Location shared with you',
    locationDeclined: 'Location request declined',
    locationAsked: 'Where are you?',
    locationNotShared: 'Location not shared',
    message: 'New message',
    shared: 'Shared with you',
    cancelled: 'Approved request cancelled',
  },
  newsText: {
    roomRequest: '{name} · {room} · {time} · {number} visitor(s)',
    unlocked: '{room} is unlocked {time}. {message}',
    meetInPerson: '{name} · {time} · in person',
    meetByPhone: '{name} · {time} · phone call',
    meetByVideo: '{name} · {time} · video call',
    meeting: 'With {name}: {time}. {message}',
    meetingMoved: 'With {name}: {time}. It was {time2}. {message}',
    meetingOtherTime: 'With {name}: {time}. You asked for {time2}. {message}',
    meetingCancelled: '{name} cancelled the meeting on {time}. {message}',
    meetingToMove: '{name} would like to move the meeting from {time} to {time2}. {message}',
    meetingSuggestion: '{name} suggests {time} instead of {time2}. {message}',
    meetingStays: '{name} cannot move the meeting. It stays at {time}. {message}',
    moreTime: '{name} · {what} · until {time} instead of {time2}. {message}',
    extended: '{what}: until {time}. {message}',
    notExtended: '{what}: it stays until {time}. {message}',
    visitCompleted: '{name} has finished. {room} is free again. {message}',
    visitEnded: '{name} has ended your visit: {room} is closed now. {message}',
    itemReturned: '{name} says that {number} × {item} is back. {message}',
    itemNotBack: '{name} says that {number} × {item} is not back yet. {message}',
    rentalRequest: '{name} · {number} × {item} · {time}',
    rentalApproved: '{number} × {item} · pick up {time}, return by {time2}. {message}',
    returnSoon: 'Please return {number} × {item} by {time}.',
    overdue: '{number} × {item} was due {time}. Please return it.',
    overdueOwner: '{name} has {number} × {item}, due {time}.',
    locationRequest: '{name} asks to see your location for {duration}.',
    locationRequestReason: '{name} asks to see your location for {duration}. Reason: {reason}',
    location: "You can see {name}'s location until {time}. {message}",
    memberLocation: '{name} shares a location with you. You can see it until {time}.',
    locationAsked: '{name} asks for your location. {message}',
    locationNotShared: '{name} does not share a location with you now. {message}',
    folder: 'Folder: {name}',
    folderUntil: 'Folder: {name} (until {time})',
    file: 'File: {name}',
    fileUntil: 'File: {name} (until {time})',
    roomCancelled: '{name} cancelled their approved room request.',
    rentalCancelled: '{name} cancelled their approved rental request.',
    locationCancelled: '{name} cancelled their approved location request.',
  },
};

export type Texts = typeof en;
