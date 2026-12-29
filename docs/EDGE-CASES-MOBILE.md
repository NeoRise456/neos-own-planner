# Edge cases — using the phone (phase 8)

Collected 2026-12-27. [EDGE-CASES.md](EDGE-CASES.md) has the cases of logic (accounts, sync, data). This list is about
**how a person uses a phone**: thumbs, pockets, showers, buses, calls, other people. The **Code** rows are
approved (user, 2026-12-27) except P60, P61, P111 and P112, which come after the first version: they also touch the
server or the desktop. What was tried is under "Results", at the end. The day still ends at midnight (P52) until the user says otherwise. The other rows aren't approved yet.

**How to approve:** each case has a number and a proposal. "All yes, except P12 and P40" is enough. Once
decided, the answer goes into the doc it belongs to (MOBILE.md, TASK.md, DESIGN.md).

| Kind | Meaning |
|---|---|
| **Code** | Read in the code on 2026-12-27 (`phase-8-mobile` and the four round 2 branches, unfinished work included). Not tried on the phone yet |
| **Test** | Could go either way: try it on the phone |
| **Decide** | Not a bug: a choice about the product |
| **OK** | Already covered: only check that it holds |
| **Accept** | Can't be fixed or not worth it: just know it |

## The ten to look at first

They're likely to happen in the first week, or they lose something.

| # | In one line |
|---|---|
| P1 | A fast second tap marks **another** task done |
| P2 | Tapping a done task's check erases when it was done, with no Undo |
| P3 | A swipe changes the day without you noticing, and you tick tomorrow's Gym |
| P19 | You typed the title, now you want a time: the way to the full form is gone |
| P36 | Android closes the app and a half-written task is lost |
| P52 | It's 00:40, you're still awake, and today's tasks are all missed |
| P64 | Signing in on a bad connection locks you out of your own tasks |
| P98 | Saving a form on the phone undoes what the PC changed meanwhile |
| P111 | A stolen phone keeps showing your tasks after you end its session |
| P129 | The Dev app and the real one have the same icon: tasks go into the wrong one |

## 1. Fingers

| # | Case | Kind | Proposal |
|---|---|---|---|
| P1 | **Two quick taps, two tasks.** You tick a task, it moves to Done, the next one slides up under your finger, and the second tap ticks that one. | Code | Keep a ticked row in place for about half a second, and ignore taps on rows that just moved |
| P2 | **Unticking by accident.** While scrolling Done, or a past day, you touch a check: it unticks at once and the real done time is erased. Ticking again writes "now". | Code | Message "Not done any more" with Undo, which brings the same done time back |
| P3 | **The wrong day.** A swipe changes the day with no animation. With routines, tomorrow looks the same as today, so you tick tomorrow's Gym. | Code | Slide the list sideways, make "Tomorrow" stand out, and say "Done, for tomorrow" with Undo when ticking a future day |
| P4 | **Double tap on Add.** The first tap adds, the button turns into "+" in the same place, and the second tap opens the full form. | Code | "+" ignores taps for a moment after adding |
| P5 | **Double tap on a task.** Nothing stops the same panel from opening twice; you'd have to press Back twice. Same with Settings, "+" and the month. | Code | `nav` ignores a second opening of the same screen |
| P6 | **Double tap on "Move".** Nothing disables the button while it saves, so it may move twice and go back twice. | Code | Disable it while saving, as the task form does |
| P7 | **Swiping a row.** From other apps, you expect a swipe on a task to complete or delete it. Here it changes the day. | Decide | Keep it: one meaning for the swipe, over the whole list |
| P8 | **Long press on a task** does nothing. You expect a menu, or to select several. | Decide | Later. The panel is one tap away |
| P9 | **Pull down to refresh.** You pull because the PC's change isn't there yet. Nothing happens. | Decide | Yes with an account: it reconnects and says "Up to date" or "Not connected" |
| P10 | **Day swipe or Android's Back.** A swipe that starts at the edge is Back, and on Todo Back leaves the app. | Test | Accept. The arrows ‹ › are there for it |
| P11 | **The check is near the edge.** Its touch area starts 7 dp from the left edge, inside Back's zone: a tap that slides a little may leave the app. | Test | Try 20 taps in a hurry; if one fails, move the check in |
| P12 | **Scrolling the tag chips sideways** could also change the day. | Test | The chips win |
| P13 | **Diagonal scroll.** A fast thumb scrolls down in a curve, and the day changes. | Test | Ask for more sideways movement if it happens |
| P14 | **Dragging the panel down from its middle.** Only the 32 dp strip at its top closes it. | Code | When its content is at the top, dragging down closes it too |
| P15 | **Set while the wheel is still turning.** It saves the number passing at that moment, not the one it stops on. | Code | "Set" waits for the wheel to stop |
| P16 | **One hand, on a bus.** Settings, the date and ‹ › are at the top, out of the thumb's reach. | Decide | The swipe covers the day. Accept the rest until the bottom tab bar |
| P17 | **A thumb resting on the edge** while you tap with the other hand: does the tap still count? | Test | It should |
| P18 | **Three fingers.** ColorOS takes screenshots with a three-finger swipe: could it also move the day or drag a panel? | Test | Only one-finger gestures count |

## 2. Keyboard and writing

| # | Case | Kind | Proposal |
|---|---|---|---|
| P19 | **From quick to full.** You typed "Dentist" and then want a time. With text in the box, "+" becomes "Add", so you must erase it or add it and edit. | Code | Keep "+" beside "Add"; it opens the form with the title already in |
| P20 | **"Dentist tomorrow 3pm"** typed in quick-add becomes the title, word for word. | Decide | Later, as its own feature. Not now |
| P21 | **Did it get added?** On a long day the new task lands under the keyboard or far down. You don't see it, so you add it again. | Code | Scroll to the new row and light it up for a moment |
| P22 | **The last word comes back.** With suggestions on, some keyboards put the last word back after the box is emptied. | Test | With Gboard and the phone's own keyboard, adding five in a row |
| P23 | **Dictating.** The voice key writes "buy milk." with a full stop, or several tasks in one breath. | Test | Accept the full stop. One dictation is one task |
| P24 | **Pasting a list** of ten lines from a chat into quick-add. One task with everything? | Decide | Ask: "Add 10 tasks?" or one |
| P25 | **Pasting a whole message as the title.** No limit: at 28 px it fills the panel and pushes Done off the screen. | Code | Limit titles to 200 characters (what a push carries); the rest goes to the notes |
| P26 | **Only an emoji** as a title: 🏋️. Also flags, families and accents in tag names: cut at the top? | Test | They should show whole |
| P27 | **Autocorrect changes a name** ("Neomatic" → "Neumático") as you press Enter. | Accept | Same as every app |
| P28 | **Emoji panel, floating or one-handed keyboard.** Does the add bar follow, and do messages stay in sight? | Test | Never hidden behind it |
| P29 | **Closing the keyboard.** Back closes it, but tapping the list keeps it open. | Decide | Dragging the list closes it |
| P30 | **The secure keyboard.** ColorOS may switch to its own for passwords, and "Show" could switch it again while you type. | Test | Nothing typed is lost |
| P31 | **Password manager.** It fills both boxes at once, or adds a space after the username. | Test | "Sign in" turns on, and the space is trimmed |
| P32 | **AM and PM.** Your phone is on 12 h, you type "6" for the evening, and it's 06:00. Number keys have no "pm". | Decide | Keep 24 h. The big "Set 06:00" is the check |
| P33 | **"Now" for a deadline** gives 18:37; people think in 18:30 or 19:00. | Decide | An empty time starts at the next half hour. "Now" stays |
| P34 | **A link, phone number or address in the notes** can be selected but not tapped. | Code | Make links and phone numbers tappable: on a phone they're half the reason for a note |
| P35 | **Sharing into the app.** From a chat or the browser, NeoPlanner isn't in Android's share menu. | Decide | Later, but first in line: it's how things reach a phone |

## 3. Interrupted halfway

| # | Case | Kind | Proposal |
|---|---|---|---|
| P36 | **The app is closed under you.** You're writing a task, go to a chat to copy the address, and come back: ColorOS closed the app and everything written is gone. | Code | Save the draft as you type. On opening: "Continue writing “Dentist”?" |
| P37 | **Same in quick-add**: half a title, then a call. | Code | The same draft |
| P38 | **Closed after ten minutes, same place?** You were on Friday with a tag filter; it opens on today with none. | Decide | Good as it is: starting on today is what you want |
| P39 | **An incoming call** while a time wheel turns, or while a panel is closing. | Test | Nothing stuck half open |
| P40 | **Screen off with the panel open.** An hour later you unlock and tap Done. | Test | It ticks with the time of the tap, not of the opening |
| P41 | **Swiping the app away right after a tick.** Saved, but maybe not uploaded. | OK | In MOBILE.md: it uploads on the next opening |
| P42 | **Battery dies at 1%** right after adding a task. | Test | Cut the power on the emulator: the last task is there, or at least the database opens |
| P43 | **Changing the text size, display size or language with the app open.** The app doesn't say it handles these, so Android rebuilds its screen: an open form is lost and the database may be opened twice. | Code | Open the database once per process; the draft of P36 covers the form |
| P44 | **"Don't keep activities"** or little memory: the same as P43, but every time you leave. | Test | Same fix |
| P45 | **Split screen or ColorOS's floating window**, with a video on top: header + keyboard + add bar leave no room for the list. | Test | Short height: hide the summary and the progress bar |
| P46 | **Unlocking onto a sheet** that was opened yesterday (task, move, late tick). | Test | It works, or closes by itself. "Done now" must mean now |
| P47 | **Undo runs out.** You delete a task, a call comes in, and 6 seconds later Undo is gone for good. | Decide | The time only counts while the app is on screen |
| P48 | **Two deletes in a row.** One message at a time: the second one takes away the first's Undo. | Code | "2 tasks deleted" with one Undo for both |
| P49 | **Undo across screens.** You delete, open another task and tap Undo there. | Test | It brings back the right one |
| P50 | **Very long message.** Cancelling a task with a huge title makes a message that covers the screen. | Code | Two lines at most |
| P51 | **Back, Back, Back.** You leave a form with changes by pressing Back quickly three times. | Test | "Unsaved changes" isn't skipped, and Back there means "Keep editing" |

## 4. Midnight, clocks and trips

| # | Case | Kind | Proposal |
|---|---|---|---|
| P52 | **Still awake at 00:40.** For you it's still today. The app has moved on: today's list became missed, routines count against you, and ticking takes two taps. | Decide | A setting "My day ends at 03:00"? It touches the rules in `core`. If not now, "Done on time" stays the way out |
| P53 | **Midnight while you look at tomorrow.** The app keeps "1 day from today", so at 00:00 the list jumps a day by itself. | Code | Keep the date, not the distance |
| P54 | **Opening in the morning on an old day.** Last night you looked at Friday (+3). If the app stayed alive, it opens on Saturday. | Code | Back after more than an hour, or on another day: go to today |
| P55 | **The forgotten filter.** You filtered by "uni" yesterday. Today half your tasks are missing, and the chip has scrolled out of sight. | Code | Same as P54, clear it; and while it's on, say "Only uni · 9 hidden" at the top |
| P56 | **Ticking at 23:59**, saved at 00:00. | Test | It counts for the day it was tapped |
| P57 | **Quick-add at 23:59 for tomorrow**, sent at 00:01. | Code | It goes to the date the box showed |
| P58 | **Changing the phone's date by hand** (people do it for games). Everything turns missed, and a tick made then wins over real ones for days. | Accept | Same as EDGE-CASES H15. With an account, say it if the clock is off by more than 5 min |
| P59 | **Landing in another country.** The 10:00 Gym is at 10:00 there, and "today" may repeat or skip hours. | OK | That's the rule. Check that Todo changes without restarting |
| P60 | **Phone travels, PC stays home.** Reminders use the zone of the device that connected last: the PC reconnects and they all move by hours. | Code | Only when no zone is set by hand: use the phone's, since it's the one you carry |
| P61 | **Daylight saving with a zone set by hand.** It's a fixed offset ("−05:00"), so everything is an hour off after the change. | Code | Offer it: "Your phone says −04:00. Use it?" |
| P62 | **Flight mode for ten hours**, ticking tasks over the ocean. | OK | They upload on landing, with the time of each tick |
| P63 | **A task longer than the day**: party 22:00 to 02:00. | Accept | Already decided: no crossing midnight. The end stops at 23:59 |

## 5. Connection in real life

| # | Case | Kind | Proposal |
|---|---|---|---|
| P64 | **Locked out while signing in.** You sign in at a bus stop. "Getting your account" covers everything until it finishes, with no way to cancel: you can't see your own tasks. | Code | A "Not now" that goes back to how it was, while nothing has been uploaded |
| P65 | **The screen turns off during the first download** and Android cuts it. | Code | Keep the screen on while it lasts, and carry on after unlocking |
| P66 | **Café or university Wi-Fi** that asks you to accept a page first. The phone says "connected", but nothing passes. | Test | It says "Not connected", never "Wrong password" |
| P67 | **No data left on a prepaid plan**: chat apps still work, the rest doesn't. You think the app is broken. | Test | "Can't reach the server", and tasks keep working |
| P68 | **One bar in the lift.** Requests that neither work nor fail. | Test | Give up after some seconds and try again |
| P69 | **Wi-Fi to mobile data** while leaving home, in the middle of an upload. | Test | Nothing twice, nothing lost |
| P70 | **Data saver or "no background data"** for this app. | Test | It syncs when opened |
| P71 | **VPN, ad blocker or private DNS** that blocks the sync address but not the sign-in one. | Test | It says it's not connected instead of loading forever |
| P72 | **Works on mobile data, not on the home Wi-Fi** (the server or the provider blocks that address). | Accept | The message suggests trying another network |
| P73 | **How much data does it use?** On mobile data all day, every day. | Test | Measure one day; under 5 MB is fine |
| P74 | **A week offline**, then everything goes up at once. | Test | 200 changes, with the PC used in between |
| P75 | **Editing a routine on the bus.** It's locked offline, and the phone is offline more often than the PC. | OK | The rule holds. The line that explains it must be readable on the phone |

## 6. Reminders on a phone (step 8.6)

| # | Case | Kind | Proposal |
|---|---|---|---|
| P76 | **Two dings.** The PC and the phone in your hand ring at the same second. | Decide | Accept for now: one of them may be in another room |
| P77 | **"Don't allow" by reflex.** After two refusals Android never asks again, and reminders are off without a sign. | Decide | Settings says "Notifications are off" with a button to Android's settings |
| P78 | **Only one kind turned off** (a long press on the notification → off) and forgotten. | Decide | Settings shows that too |
| P79 | **Swiped away by mistake**, along with twelve others. Nothing in the app says it rang. | Decide | Accept: Todo has the task |
| P80 | **Already done.** You did it on the PC, but the reminder stays on the phone all day. | Decide | On opening, remove the reminders of tasks that are done or past |
| P81 | **Tapping yesterday's reminder.** | Test | It opens that task on its own day, not today's copy |
| P82 | **Tapping the reminder of a deleted task.** | Test | "This task no longer exists", with Todo behind |
| P83 | **Tapping a reminder while writing another task.** | Test | It opens on top; Back returns to the form with everything in it |
| P84 | **Tapping it with the app fully closed.** | Test | Task on top, Todo under it, and Back doesn't leave the app |
| P85 | **On the lock screen, in front of people.** "Therapy 17:00" or "Buy her present" shows without unlocking. | Decide | Follow Android's setting, plus a switch: "Hide titles on the lock screen" |
| P86 | **While sharing the screen or casting** to a TV. | Accept | Same as every app |
| P87 | **On silent in class, or Do Not Disturb.** | Accept | It respects the phone. Never an alarm |
| P88 | **The 08:00 summary on a Sunday**, or after going to bed at 5. | Decide | A different hour for weekends, later |
| P89 | **Five reminders for 09:00.** Five sounds in a row, or Android groups them as "5 notifications". | Test | One sound; the group still says which tasks |
| P90 | **Phone off during an exam, back on two hours later.** | Test | Only what's still ahead arrives |
| P91 | **Phone restarted and not unlocked yet.** | Test | See whether they arrive before the first unlock; accept if not |
| P92 | **Battery saver or "super power saving".** | Test | Measure it. If they don't arrive, say so in Settings |
| P93 | **Months without opening it.** Android takes away the permissions of apps you don't use. | Accept | On returning, the notice of P77 |
| P94 | **"10 min before" when you're 40 minutes away.** | Decide | The lead per task is enough. No location |
| P95 | **"Remind me later".** No snooze: you see it, you're driving, you forget it. | Decide | After "Done" on the notification |
| P96 | **Smartwatch or car.** The title is read aloud or cut at 20 letters. | Test | The title goes first, the time after it |

## 7. Phone and PC at the same time

| # | Case | Kind | Proposal |
|---|---|---|---|
| P97 | **Deleted on the PC while you edit it on the phone.** The form turns into "This task no longer exists" and what you wrote is gone. | Code | Keep the form open; Save asks "It was deleted. Add it as a new task?" |
| P98 | **Edited on both.** The PC changes the time while the phone's form is open; you only touch the notes and save. The form sends every field, so the old time comes back. It breaks TASK.md "On two devices" (both changes are kept), and the desktop's form does the same. | Code | Save only the fields you changed, in both apps |
| P99 | **The list moves under your finger.** Changes from the PC arrive just as you tap, and you hit another task. | Test | Same fix as P1 |
| P100 | **Phone beside the PC.** You tick here and look there: how long until it's gone? | Test | Under 2 seconds with a good connection |
| P101 | **The panel is open on the phone and the task gets ticked on the PC.** You tap Done just then. | Test | No error message: it's already done |
| P102 | **"Did I do this on the phone or not?"** You don't trust it, and open both to compare. | Decide | "Synced 10:42" in Settings, as on the PC |

## 8. Seeing it

| # | Case | Kind | Proposal |
|---|---|---|---|
| P103 | **Out in the sun.** Grey 11 px labels on black can't be read. | Test | Outdoors, at noon. If it fails, a lighter grey for the phone |
| P104 | **Bedtime mode turns the screen grey.** Tag colors can't be told apart; the same if you're color-blind. | Test | Color is never the only sign: the state must be clear without it |
| P105 | **Text at 200%.** "Move / Edit / Cancel" are cut, and the header eats half the screen. | Test | At 130% it looks fine; at 200% everything can be reached |
| P106 | **TalkBack reads what's behind the panel**: the property used to hide it is only for iPhone. | Code | Hide the screen behind while a sheet is open |
| P107 | **A message that lasts 4 seconds** when you read slowly or use TalkBack. | Decide | Use the time set in Android's accessibility settings |
| P108 | **Animations turned off** in Android. | Test | Panels still open and close |
| P109 | **Tablet, foldable or Android's desktop mode.** From Android 16, big screens ignore "portrait only". | Accept | It only has to stay usable; it wasn't designed for them |
| P110 | **Cutouts and rounded corners**, gesture bar or the three buttons. | Test | Both ways of navigating, nothing covered |

## 9. Other people

| # | Case | Kind | Proposal |
|---|---|---|---|
| P111 | **Stolen phone.** Ending its session from the server stops the sync, but the tasks stay readable on it, and it can't be told to delete them. | Code | When the server says that session was closed on purpose, wipe the phone. An expired one keeps its data, as now |
| P112 | **Ending only the phone's session.** Today it's a command that signs out every device, and it needs the PC. | Code | Settings → Devices on the desktop: "Sign out this phone" |
| P113 | **You lend the phone** to show a photo, and they open the planner. | Decide | A fingerprint lock, later. The phone's own lock covers most of it |
| P114 | **A child taps everything**: 14 ticks, 3 deletes, one cancelled. | Decide | P2 and P48 help. No "undo all" |
| P115 | **The recent apps view** shows your tasks to whoever looks. | Decide | Leave it, or hide it with the switch of P85 |
| P116 | **You sell the phone** and only uninstall the app. The server still thinks it exists. | Accept | The local data goes with the app; the session ends after 90 days or from P112 |
| P117 | **Someone signs in with their account on your phone.** | OK | EDGE-CASES C1 and C4: one confirmation, with the counts |

## 10. Wet, moving, busy

| # | Case | Kind | Proposal |
|---|---|---|---|
| P118 | **The shower protocol, in the shower.** 16 steps to read, and the screen turns off at 30 seconds with your hands wet. | Code | Keep the screen on while a task with a protocol is open |
| P119 | **Water drops tap by themselves.** The panel has Done and Cancel in view while you read the steps. | Test | Wet the screen. Cancel has Undo; Done needs it too (P2) |
| P120 | **Which step was I on?** You look away and lose the place. | Decide | Tapping a step dims it, only on screen, nothing saved. Keeps "protocols aren't ticked" |
| P121 | **In your pocket, unlocked.** The leg ticks things. | Accept | Undo and the phone's own protection |
| P122 | **At the gym, sweaty fingers and gloves**, between sets. | Test | The check works at the first try |
| P123 | **Walking**, glancing for two seconds: what's next? | Decide | The next timed task should stand out in the list |
| P124 | **At the supermarket**: 25 "buy…" tasks without a date, with the basket in one hand. | Decide | A "shopping" tag and its filter are enough. No subtasks |
| P125 | **In bed, screen at the minimum.** Ticking makes a big white button flash. | Test | Nothing bright appears by surprise |

## 11. The phone itself

| # | Case | Kind | Proposal |
|---|---|---|---|
| P126 | **Storage full** of videos. Saving a task fails. | Test | It says why, and the words stay in the box |
| P127 | **"Clear data"** from Android's settings or a cleaner app. Without an account, everything is gone. | Accept | Settings already warns about uninstalling; add "or clear its data" |
| P128 | **New phone, copied with the maker's app.** With an account, does it arrive with the data but no session? With the same device id as the old one? | Test | The backup rules leave the database out, but the maker's copy may ignore them. Expected: it starts empty |
| P129 | **Two equal icons.** "NeoPlanner" and "NeoPlanner Dev" share the icon, and the launcher cuts the name. You write real tasks in Dev. | Code | Another icon color for Dev, and a small "DEV" next to the day |
| P130 | **The app cloned** with ColorOS's app cloner, or in a second space. | Test | Two separate devices. Nothing shared |
| P131 | **Updating while it's open**, or with changes not yet uploaded. | Test | Nothing lost |
| P132 | **Installing an older version over a newer one.** | Accept | Android refuses. Never uninstall to get round it: that deletes the data |
| P133 | **Play Protect warns or blocks** an app that isn't from the store. | Test | Installing by cable; write down what it says |
| P134 | **An Android update** in the middle of the week. | Test | Session, data and notifications are still there |
| P135 | **The encrypted store can't be read any more** (it happens after some updates or copies). | Test | It asks for the password again and deletes nothing |
| P136 | **Screen at 120 Hz, phone hot, battery at 5%.** | Test | The wheels and panels may be slower, never stuck |

## 12. After months of use

| # | Case | Kind | Proposal |
|---|---|---|---|
| P137 | **100 tasks on the screen.** Missed ones pile up, and the list draws every row at once. | Code | Try it with 150 rows. If it's slow, draw only what's in view |
| P138 | **60 missed tasks after a bad month.** You open the app, feel bad and close it. | Decide | Show 5 and "+55 more", with "Let them all go" |
| P139 | **A two-week holiday.** Every routine is missed, and there's no pause. | Decide | Cancelling a range of days at once ("I'm away 1–14"). Useful on the PC too |
| P140 | **Two years of history.** Does it still open in a second? | Test | A test database with 10,000 tasks: under 2 s |
| P141 | **50 tags.** Finding yours in a line of chips. | Test | Most used first, or the ones of the day, as now |
| P142 | **"Water ×12"**: twelve little squares, and ticking takes twelve trips to Todo. | Test | One tap each from the list is enough |
| P143 | **Eight months later you forgot the password**, with changes not uploaded. | Accept | It's reset on the server. The phone deletes nothing meanwhile |

## 13. Completely random

| # | Case | Kind | Proposal |
|---|---|---|---|
| P144 | **"Hey Google, add milk to my planner."** | Accept | No |
| P145 | **A task called "Undo"**, "Cancel" or "Done". The message reads: Cancelled “Cancel”. | Accept | The quotes do their job |
| P146 | **A title in Arabic**, or letters with 40 marks on top. | Test | It stays inside its row |
| P147 | **A Bluetooth keyboard or a mouse** on the phone. Enter, Tab and Esc. | Test | Enter adds. The rest is a bonus |
| P148 | **Two fingers on two checks** at the same time. | Test | Both are ticked |
| P149 | **Ticking and unticking 20 times** because it feels nice. | Test | It ends as the last tap said, on the PC too |
| P150 | **Jumping to the year 2090** with the arrows. | Test | An empty day, no crash |
| P151 | **A clock pet, bubble or floating chat** over the add bar. | Accept | They can be moved |
| P152 | **A cracked screen** with a dead strip right over the check. | Accept | The panel's Done button is somewhere else |
| P153 | **Upside down in bed.** It stays in portrait. | Accept | Better than turning by itself |
| P154 | **Using it as a flashlight.** The app is black. | Accept | It's a very bad flashlight |

## What to do with it

1. Decide the **Code** and **Decide** rows.
2. The accepted **Code** rows become tasks for the branch that owns that screen.
3. The **Test** rows are the checklist for step 8.5, with the phone in hand.

## Results

Tried on the user's phone (OPPO CPH2699, Android 16, development build) on 2026-12-27, unless it says otherwise.
A case that isn't here hasn't been tried.

| # | Result |
|---|---|
| P1 | **Fixed.** Two quick taps tick one task. A tap 0.6 s later, on the row that took its place, ticks that one |
| P2 | **Fixed.** Undo brought back the same time |
| P3 | **Fixed.** Slide, white "Tomorrow", "Done, for tomorrow" with Undo. Open: a task with only a deadline, ticked from tomorrow's list, leaves it with no message |
| P4 | **Fixed.** A double tap on Add adds one and opens nothing |
| P5 | **Fixed** for a task, the month, "+" and Settings. Not tried on the panel's Edit since the fix |
| P6 | **Fixed.** Three taps move once |
| P11 | Never left the app. A tap that starts within 3 mm of the edge and slides inwards is lost: Android takes it for its Back. On the circle itself it always counts |
| P12, P13 | Hold: sliding on the chips and diagonal scrolls don't change the day. Only two chips were there |
| P14 | **Fixed.** Every sheet closes that way; the wheels and the tag list don't close it |
| P15 | **Fixed.** Set waits and keeps the number it stops on |
| P19 | **Fixed.** The title goes along, and leaving the form asks before losing it |
| P21 | **Fixed.** The list moves to the new row with the keyboard open. The glow wasn't caught in a picture |
| P25 | **Fixed.** 200 characters, the rest goes to the notes. Routines' titles aren't limited |
| P26 | Holds in titles. Not tried in a tag's name |
| P31 | A space around the username is ignored. No password manager tried |
| P32 | As described: "6" is 06:00 |
| P34 | **Fixed.** The right addresses are asked for; no other app was really opened |
| P36 | **Fixed**, also for an edit and for a task deleted meanwhile. Signing out deletes the drafts too |
| P37 | **Fixed.** Half a title was there after killing the app |
| P39 | Holds going to the background and back. No real call |
| P40, P46 | Hold after 45 s in the background: the late tick saved the new time. Not with the screen locked, nor a day later |
| P43 | **Fixed.** One database per process. 40 of 40 cold starts opened it, the slowest in 0.53 s |
| P47 | As described (read only) |
| P48 | **Fixed** for deletes. Cancels share one Undo too, not tried |
| P49, P50, P51 | Hold; P50 **fixed** |
| P53, P57 | **Fixed**, across a real midnight: the list stayed on Monday, and a task half typed at 23:56 went to Monday |
| P54, P55 | **Fixed.** Tried with the hour shortened to 5 s |
| P63 | Holds: 22:00 to 02:00 is refused |
| P64 | **Fixed.** "Getting your account" can be left while nothing has been uploaded |
| P65 | Half: the screen is kept on while it lasts. Not tried with the screen locked |
| P66, P67, P71, P72 | Hold with made-up answers and a blocked sync address; P66 **fixed**. No real café, plan or VPN |
| P62, P68, P69, P74, P135 | Hold in the automated tests; P74 **fixed**. Not with a real network change |
| P75 | The line that explains it is there. Reading it on a bus wasn't tried |
| P82 | Holds with a link to a task that doesn't exist. From a real reminder, below |
| P97, P98 | **Fixed.** The other device was simulated |
| P100 | 0.7 s from a tap to the server, 1.1-1.7 s from the server to the other screen (local server, over the cable) |
| P101 | Holds with a real server: the open panel changes to "done" by itself |
| P102 | "Synced 23:45" is in Settings |
| P118 | **Fixed.** The flag that keeps the screen on was read; nobody waited for it |
| P129 | "Dev" beside the day: **fixed**. The icon needs a new build |
| P137 | **Fixed.** With more than 100 rows, 4 of 226 frames were late while scrolling |
| P140 | Holds: 10,000 tasks open as fast as none |
| P142 | Holds: one tap per copy |
| P146 | Holds in the list. Not tried in the panel |
| P147 | A physical Enter adds, and closes the on-screen keyboard. Tab and Esc not tried |
| P149 | Holds on the phone. Now a second tap within 0.6 s doesn't count |

**On the emulator** (Android 17, development build without its error banner, no server), 2026-12-28:

| # | Result |
|---|---|
| P17 | Doesn't hold: while a finger rests on the list's edge, a tap with another isn't counted. Nothing wrong is ticked; tap again. It's React Native's `Pressable`, which follows only the first finger. Accepted |
| P18 | **Fixed.** Two fingers turned the day; now only one does. ColorOS's own three-finger screenshot not tried |
| P22 | Holds with Gboard, three in a row by tapping its keys. Not tried with the phone's own keyboard |
| P28 | The add bar follows the emoji panel. Floating and one-handed keyboards not tried |
| P42 | The emulator killed 1-2 s after adding: the database opens, and only what was done in the last seconds is gone (that task and a tick). What was 30 s old is there |
| P44 | Holds: the half-written form is there on coming back |
| P45 | **Fixed.** With the keyboard open in half a screen, the add bar was behind it and you typed blind. The summary and the progress bar leave below 400 dp, and the day below 300. Tried by shortening the screen, not in ColorOS's floating window |
| P56 | Holds: ticked at 23:59:58, it's in Monday's Done at 23:59 |
| P59 | **Fixed.** `Date` in Hermes keeps the time zone the app started with, so Todo stayed on the old day until a restart. Now it changes within a minute |
| P90 | Without signal, not off: of three sent in airplane mode, only the last arrived. **Fixed**, now all three do. After 4 minutes, the three whose time had passed didn't arrive, and one still ahead did |
| P105 | At 200% everything can be reached. **Fixed:** "Canc…" in the task panel, and "Show" against the edge of the password box |
| P108 | Holds: panels open and close with animations off |
| P110 | Holds with gestures, with the three buttons and with a tall cutout |
| P126 | The words stay in the box. **Fixed:** it said SQLite's own words, cut; now "Not saved: there's no storage left. Free up some space and try again." It opens and reads with the storage full |
| P148 | Doesn't hold: only the first finger's check is ticked. Same cause as P17. Accepted |
| P150 | Holds: 15 April 2090, reached with 760 taps on the arrow, and a task added there |

**Reminders** (step 8.6), same emulator with a local server and real messages through Google, 2026-12-28:

| # | Result |
|---|---|
| On time | Four sent by the scheduler with the app closed and the screen locked: on screen 2-3 s after the minute. One more waited two minutes for the emulator's dead connection (below) |
| Changed to a later time | It arrives again, sounds again, and there's still one notification. The first one stays until then |
| P77 | Holds. "Not now" or Back isn't asked again, and Settings offers "Turn on". After two refusals, "Notifications are off" and the button opens Android's page; allowed there, the phone registers by itself. Closing Android's question with Back counts as a refusal for the app |
| P78 | Holds for each kind and for both; the notice goes on coming back. With both off, Android's page keeps them under "Other" |
| P80 | Holds. Done, cancelled, moved or deleted here: it goes, the others stay. Changed on another device: about 3 s with the app open, else on opening it. Yesterday's summary goes, today's stays. Signing out takes them all |
| P81 | Holds for a routine's task. Yesterday's summary opens Todo on that day. Not tried after an hour away |
| P82 | Holds: "This task no longer exists", and Back to Todo |
| P83 | Holds with the keyboard open and with the day picker open: Back returns to each, in order, with everything in it. The summary too |
| P84 | Holds, also from the lock screen. Back goes to Todo, and only then leaves. Opening the app again, from recents or after a change of text size doesn't open the task again |
| P89 | Holds for five at once with the app open: one sound, and Android's group names the tasks |
| With the app in front | Shown once, on its channel. The same one sent twice is one notification |
| Without an account | A tap only opens the app. Over "You're signed in" it waits, and opens the task afterwards |
| After updating | Someone already signed in is asked once; without an account, never. At 200% the question can be read and answered |
| Half-written task and the question at once | **Fixed.** "Not saved yet" opened under the question: the first Back closed it unseen, and it wasn't offered until the next start. Now it waits for the answer |

A reminder Google delivers after signing out, with the app at the back, is still drawn; it goes on opening the app.
Not tried: TalkBack, and a tap during the first download (same rule as "You're signed in").

**The real app on the user's OPPO** (ColorOS 16, mobile data, the production server, a test account, the desktop app
signed in to the same one), 2026-12-28. Battery saver was on, and nothing was changed in the phone's battery settings:

| # | Result |
|---|---|
| Signing in | Under 3 s to "You're signed in". The password was typed with Gboard: ColorOS didn't switch keyboards (P30) |
| Between the two devices | A task made on the phone was on the PC in under a second; a tick on the PC was on the phone in about 3 s |
| P84 | The app swiped away from the recent ones, screen off: on screen at 13:57:00, the second it was due, and on the PC at the same time. A tap opened its task over Todo. Swiping it away closes the process, but isn't a "Force stop" |
| P92 | Holds with the normal battery saver. "Super power saving" not tried |
| Deep sleep (Doze, forced with `dumpsys`), "rare" app standby, app closed | On screen at 14:03:00, the second it was due |
| Changed to later after it went out ("10 min before" to "5 min before", on the PC) | Out again at 14:08:00 on both devices. On the phone it takes the first one's place: one notification |
| Ticked on the PC with its reminder still on the phone | It stays until the app is opened, and goes on opening it |
| P69 | Back from Wi-Fi to mobile data, it synced again by itself. The Wi-Fi couldn't reach the server, but Android kept using mobile data for a while: a change made with no way out wasn't caught |
| "Late or missing?" | Opens ColorOS's "App info", with "Battery usage" in it. Its default is "Smart mode", and everything above was measured with it |
| Signing out | About 3 s. The phone's copy and its notifications are gone |
| P133 | Installing by cable shows no warning. ColorOS's App Market then opens its own "Security test" page, with ads: Back leaves it |

**0.2.0 on the same phone** against production, mobile data only, battery saver on (8 %), 2026-12-29, with the test account:

| What | Result |
|---|---|
| 0.2.0 over 0.1.0 | Data and session kept |
| Four reminders, app closed (once swiped away from the recent ones) | On screen at :00 to :02 of their minute, all with "Done" |
| "Done", app closed | The notification left in 1 s, the task was ticked and reached the server, and the app didn't open |
| "Done" on a routine's task that wasn't stored yet | Ticked, and the routine counted "1 of 1 done" |
| "Done" with mobile data off | Ticked at once; it uploaded by itself when the data came back |
| Locked, deep sleep forced with `dumpsys` | On screen at 00:48:00. "Done" worked on the lock screen without unlocking |
| ColorOS shows the button only on an expanded notification | The small arrow opens it. Android's rule, not the app's |
| Routine, entry, publish, protocol and steps, tag and rename, delete all | Fine, and the same after signing out and in |
| First download, 45 rows | **22 s at 0 %**, twice. The server had sent it all in 0.4 s: see "The sync stream asks for gzip" in MOBILE.md. Fixed in 0.2.1 (emulator, local server): 386 tasks in under 1.5 s, and 40 changes at once in 2.4 s, not 18 |

Not tried: after a restart, and "Super power saving".

**A trap when testing reminders on the emulator:** its idle connection to Google dies without a word, and a reminder can
take 10 minutes. Turn the Wi-Fi off and on just before. `dumpsys activity service com.google.android.gms/.gcm.GcmService`
says when each one was received.

**Phone, API, Postgres and PowerSync for real** (all local, a test account, the PC played by a script on the same
upload address), same phone:

| What | Result |
|---|---|
| First upload | 433 changes in a few seconds. Six were refused, rightly: a test had written half a state by hand |
| Offline: three ticks, three new titles, then the app killed | "Not connected" at once, all there on reopening, uploaded 9 s after the connection came back |
| Cancelled on the PC after the tick / before it | Cancelled / done: the latest action wins |
| Title here, notes there | Both stay |
| The same title on both | The one that arrives last |
| Edited here, deleted there | Deleted, and nothing shown as refused |
| Session ended on the server | "Session ended", nothing deleted, "1 change waiting"; it goes up after signing in again. Wrong password says so |
| Sign out with a change waiting, connected | It uploads first, then the phone is empty and the session gone |
| The same, offline | "Can't upload right now", with "Not now". It deletes only with "Sign out and lose 1 change" |
| Sign in with a task on the phone | It asks. Cancel: nothing uploaded, no session left. Upload: it joins the account |
| PowerSync stopped 15 s | "Not connected" in 3 s; back by itself 15 s after it started |
| At the end | All 41 rows the same on the phone and in Postgres |

**The desktop app and the phone, both real**, on one account of a local server:

| What | Result |
|---|---|
| Added on the phone / ticked on the PC | On the other screen in 1.2 s / 1 s |
| Ticked offline on the phone, deleted on the PC | Deleted on both, nothing refused |
| No server for either: ticked here at 00:10, cancelled there at 00:11 | Cancelled on both, though it arrived last |
| Both sessions ended, both with changes waiting | Each kept its own and uploaded it after signing in |

Found and fixed there: after signing out and in again, the "Sign out" question was open by itself.

**A trap when developing:** after editing shared code (`packages/*`, `src/data`) with the app open, restart it. Fast Refresh
builds a second database that the screens don't watch, so what sync brings isn't shown. The error banner at the bottom also swallows taps. The installed app has neither; to try
things without them: `expo start --dev-client --no-dev --minify`.

Also found and fixed: in the development build a tick took 0.8-1 s to show, because the list waited for the database,
and a second tap in that time failed with "It's already done.". The check now changes at once.

**The installed app** (release build with a throwaway key, removed afterwards), same phone, mobile data: opens in 1.2-3 s,
a tick is saved and counted within 0.25 s, asks for no permission that the phone shows, and production answers "Wrong
username or password." to an invented account. An uncaught error closes it; five tasks being saved at that moment were there
on reopening. ColorOS puts its own keyboard on the password field and makes screenshots black: that's the phone, not the app.
