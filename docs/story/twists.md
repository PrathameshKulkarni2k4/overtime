# Overtime — the story and the twist plan

`docs/story/twists.md` · narrative design · owner: narrative-designer
Reader: the gameplay engineer and the UI engineer who will build it.

This file is the plan; nothing in it is built yet. Every line of text below is final and
ready to paste into `src/ui/strings.js`. Every key is new, so no existing string has to
change — including the two ending lines, which are asserted word for word in
`tests/ui-strings.test.js` and must stay that way.

Voice, unchanged from the five emails: flat, polite, no exclamation marks, one wrong
detail per piece of text and never explained. Nothing in the building is ever described
as alive. Nobody says the words *ghost*, *dead*, *loop* or *it is you*.

---

## 0. The facts this builds on

Nothing below contradicts the shipped text. Each fact is a load-bearing wall, and the
plan builds the floor on it rather than around it.

| The fact, as it stands today | Where it lives | What this plan makes of it |
|---|---|---|
| The lights cut out and the doors lock at 8:14 pm on a Friday | `CONFIG.clock.startMinutes`, DESIGN §2 | 8:14 pm is the building's closing time. It is a schedule, not an attack. |
| A record has been created in your name, dated Monday | `email.file.body` | A record carries the date it will be **read**, not the date it was written. The night is the interval between the two. |
| The fifth email's From line is empty | `email.signature.from = ''` | The sender is the record, and the record is you. The blank From line is the last beat of the story, not a placeholder. |
| He is already there — in the corner office, at 8:14 | `email.signature.body`, DESIGN §8 | He holds the position the record is written for. He is not hunting you. He is the part of the procedure that checks. |
| The building rearranges when nobody is looking | `src/world/Rearrange.js` | It is putting the rooms back the way they will be on Monday. The rooms you have used are being tidied. |
| The report is due at 9:00 am | `CONFIG.clock.endMinutes` | 9:00 am is Monday. The record is read then; the night is the wait for the reader. |
| The caught lines are session lines | `caught.1`–`caught.4` | The building's own words already say what you are: a session, not an employee. Nothing new needs saying. |

---

## 1. The truth of the night

At 8:14 pm on Friday the office closes, and the building starts the one thing it does
after closing: it completes a record. The record is in your name and it is dated Monday,
because a record carries the date it will be read, not the date it was written. The five
jobs are the five fields of it — a page printed, a file pulled, a sheet stamped, a copy
sent, a signature — and none of them is about the quarterly report. The building
rearranges because the layout it is checking you against is Monday's; the rooms you have
used are put back the way they will be when the record is read. The Manager holds the
position the record is written for, which is why he was in the corner office at 8:14,
before you got in, and why he walks the floors: he is the part of the procedure that
checks. At 9:00 am the record is read. With all five fields in, you are filed — a line in
the archive, dated Monday, complete, and the seat at the end of the record is filled.
Leave before then and the record stays pending, and the building closes again at 8:14 pm
next Friday. That is why the fifth email has no From line: the only person who could send
it is the one being filed.

### What is never said, in any string, ever

- No ghost, no violence, no body. The building is never described as alive or hungry.
- Nobody says *you are dead*, *you are a ghost*, *it is a loop*, *the Manager is you*.
- No line explains the rearrangement. It is only ever observed.
- No line explains the 41 previous claims (beat 3). They are a number on a form.

---

## 2. Five beats, one per floor

Each beat is a reveal that re-reads the one before it. The order is fixed; the note for
each floor may only be shown once that floor's task is done, so the order cannot be
broken by a player who wanders.

| Beat | Floor | The reveal, in one line |
|---|---|---|
| 1 | 1 · Reception | The building is closed, and something still in it will be actioned on Monday. |
| 2 | 2 · HR | The thing actioned on Monday is a record, and the record is you — created at 8:14 pm. |
| 3 | 3 · Finance | The record is claim 42 of a budgeted, repeating cost, and you are the one approving it. |
| 4 | 4 · IT | The record is a copy job with an owner, and the owner's status is *walking*. |
| 5 | 5 · Executive | The last field is a signature, the seat is held by whoever signs it, and the blank From line was you. |

### How a note is shown (one card, five uses)

A new DOM element `#note` in `index.html`, styled like `#email-panel .email-body` — 13 px,
line-height 1.6, `white-space: pre-wrap`, `width: min(560px, 82vw)`, so on a 360 px phone
it is a 295 px panel and a line of 40 characters fits. Every note string is **40
characters per line or fewer and 5 lines or fewer**; the counts are in each table below.
`Hud.showNote(text)` shows it, `Hud.hideNote()` clears it, and it does not pause the
game, the clock or the Manager. It is a thing you read with a man walking the floor.

Floor 1 is the only floor whose note is not a task object. It is a laminated notice on
the inside of the glass doors — the one room that keeps its lights, so it reads without
the torch.

---

### Beat 1 — Floor 1 · Reception · the notice on the glass doors

**What the player learns.** The night is the building's own procedure. It closed at
20:14, and anything still inside it is actioned on Monday. *Anything* is a word for
objects. The player is inside it.

**Where.** A `note` interactable on floor 1, at the glass doors, inside `interact.range`.
Prompt `hud.note.read`; hold 0.6 s. Sets `flags.seenNotice = true`.

```js
  'note.reception':
    'OUT OF HOURS\nThis building closes at 20:14.\nAnything left inside will be\nactioned on Monday.',
  'hud.note.read':
    'Hold E — read the notice',
```

| key | text | chars | words | lines |
|---|---|---|---|---|
| `note.reception` | OUT OF HOURS / This building closes at 20:14. / Anything left inside will be / actioned on Monday. | 92 | 16 | 4 |
| `hud.note.read` | Hold E — read the notice | 24 | 6 | 1 |

**It re-reads.** Nothing. It is the floor everything else is read against, and it pays off
the Facilities email's last line: there are no stairs, because the building is closed and
you are not on the way out.

**It must not reveal yet.** The record, Monday, the five fields, the Manager, the number 41.

---

### Beat 2 — Floor 2 · HR · your record, in the archive cabinet

**What the player learns.** There is a record in your name, dated Monday, created at
8:14 pm on Friday — the minute the lights went out. One field of five is complete. The
signature field is blank. The five fields are the five jobs.

**Where.** The task object itself. When the `file` task completes, the record sheet lies
on the cabinet and is readable: prompt `hud.record.read`, hold 0.6 s, `note.record`.
A second hold **turns the record over** to its back page, `note.record.back`, and sets
`flags.readRecord = true`. That second hold is optional, and it is the knowledge
Ending D depends on (see §4) — nothing else in the game offers it.

```js
  'note.record':
    'RECORD\nCreated: Friday 20:14\nDated: Monday\nFields complete: 1 of 5\nSigned by: (blank)',
  'note.record.back':
    'RECORD (continued)\nPosition: held\nHolder: see field 5\nField 5 is a signature.',
  'hud.record.read':
    'Hold E — turn the record over',
```

| key | text | chars | words | lines |
|---|---|---|---|---|
| `note.record` | RECORD / Created: Friday 20:14 / Dated: Monday / Fields complete: 1 of 5 / Signed by: (blank) | 85 | 14 | 5 |
| `note.record.back` | RECORD (continued) / Position: held / Holder: see field 5 / Field 5 is a signature. | 77 | 13 | 4 |
| `hud.record.read` | Hold E — turn the record over | 29 | 7 | 1 |

**It re-reads beat 1.** "Actioned on Monday" now has an object: a record, dated Monday,
and the record is you. It also re-reads the HR email — "created in your name" was not a
bureaucratic flourish; it was a timestamp.

**It must not reveal yet.** Whose signature field 5 wants, that the record is not the
first (beat 3), that the Manager is the owner of the job (beat 4).

**What the back page does.** It says the position is held and that field 5 is a
signature. It does not say *yours*, and it never says *the Manager's*. A player who reads
it and then meets the Manager in the corner office joins the two themselves.

---

### Beat 3 — Floor 3 · Finance · the expense sheet on the desk

**What the player learns.** The record is a cost, the cost is budgeted, and the sheet
has been used 41 times before. The approver field is blank because the stamp is the job.
You are claim 42 and you are approving your own overtime.

**Where.** The task object: after the `stamp` task completes, the sheet is readable —
`note.sheet`, hold 0.6 s. Sound, no new string: the desk lamp's hum drops one tone while
the card is open (`cue.lamp.dip` is the audio-designer's; the subtitle is theirs too).

```js
  'note.sheet':
    'EXPENSE SHEET\nOvertime: 1 night, 12 h 46 m\nPrevious claims: 41\nApproved by: (blank)',
```

| key | text | chars | words | lines |
|---|---|---|---|---|
| `note.sheet` | EXPENSE SHEET / Overtime: 1 night, 12 h 46 m / Previous claims: 41 / Approved by: (blank) | 83 | 15 | 4 |

**It re-reads beat 2.** The record is not new and it is not free. The night has been
actioned 41 times, and somebody approved the cost of each one — in the same field, with
the same stamp.

**It re-reads the Finance email.** "The floor is running a little loud tonight" is a
floor that is counting.

**It must not reveal yet.** Who the 41 were, what became of them (beat 4 answers it with
*copies on file*), the Manager, the blank From line.

---

### Beat 4 — Floor 4 · IT · the copy job, and a sound in an empty room

**What the player learns.** The record is a copy job — job 4417, the number on the IT
ticket — whose destination is Monday, with 41 copies on file, and whose owner is the
Manager, status: walking. The thing walking the floors is a line in a job.

**Where — two channels, and the second one is the point.**

1. The server terminal, after the `server` task completes: `note.server`, hold 0.6 s.
2. **A sound.** After the copy completes, the terminal keeps ticking one line into its
   log every 1.2 s, in an empty room, for the rest of the night. 1.2 s is
   `CONFIG.manager.stepSeconds.patrol`. Subtitle `cue.terminal.tick`. A player who has
   been listening to footsteps all night hears his cadence coming out of a machine, and
   can put the two together without a word of text. This is the beat's real delivery;
   the card is the confirmation.

```js
  'note.server':
    'COPY JOB 4417\nFrom: pending  To: Monday\nCopies on file: 41\nOwner: Manager\nStatus: walking',
  'cue.terminal.tick':
    '[near] a terminal ticks, slowly',
```

| key | text | chars | words | lines |
|---|---|---|---|---|
| `note.server` | COPY JOB 4417 / From: pending  To: Monday / Copies on file: 41 / Owner: Manager / Status: walking | 89 | 15 | 5 |
| `cue.terminal.tick` | [near] a terminal ticks, slowly | 31 | 5 | 1 |

**It re-reads beat 3.** The 41 claims are 41 copies. The cost was paid 41 times because
the job ran 41 times, and the job has an owner field.

**It must not reveal yet.** That the last field is a signature, the corner office, the
blank From line. *Status: walking* is the whole of the hint and it is deliberately the
only verb on the card.

**It also re-reads the IT email.** "The lift on that floor is being serviced" — floor 4
is the one floor where the lift will not answer, and under Twist 2 that means it is the
one floor where you cannot move him with it.

---

### Beat 5 — Floor 5 · Executive · the pad on the desk, and the Manager's route

**What the player learns.** Field 5 is a signature; signing confirms the record is
complete; the record has a position and the holder is whoever signs. And the fifth email
— the one with nothing in the From line — was sent by the record. You have been filing
yourself, and the last field is the one you sign.

**Where — behaviour first, then the pad.**

1. **The Manager's behaviour.** On floor 5 he walks his loop up to the corner-office
   door and stops. He never crosses the threshold: the office is off his route. The
   player reads it as *he is already there* — and then reads it again as *he is keeping
   the seat, not the room*. Nothing is said. It is the one room on the floor you can
   stand in while he is on the floor, and it is the room Ending D needs.
2. **The pad**, which is the task object: `note.pad`, hold 0.6 s, on approach.
3. **On completion of the signature**, `note.pad.signed`, and the email panel re-renders
   the fifth email with its From line filled from `email.signature.from.signed` —
   `From: You`. The blank From line in `STRINGS` is never edited; a second key fills it.

```js
  'note.pad':
    'Please sign below.\nBy signing, you confirm\nthe record is complete.',
  'note.pad.signed':
    'Signed.\nThe record has been sent.',
  'email.signature.from.signed':
    'You',
```

| key | text | chars | words | lines |
|---|---|---|---|---|
| `note.pad` | Please sign below. / By signing, you confirm / the record is complete. | 66 | 11 | 3 |
| `note.pad.signed` | Signed. / The record has been sent. | 33 | 6 | 2 |
| `email.signature.from.signed` | You | 3 | 1 | 1 |

**It re-reads beat 4.** The owner who walks is not the one being filed. The one being
filed sent the mail. *Status: walking* was the job's status; the job is finished by a
signature, and the signature is in your hand.

**It re-reads beat 2.** The blank signature field on the record in the archive is the
field this pad completes. The record was waiting for you to sign it in the corner office
of the building that closed at 8:14.

**It must not reveal.** Nothing. This is the last beat.

---

## 3. Three twists that change how the night is played

Each names the mechanic it touches, what changes, and why a player who is being careful
cannot call it unfair. Twist 1 is the one that is only fully discoverable on a second
playthrough; Twist 3 is optional and a player can finish the night without ever knowing
it exists.

### Twist 1 — He walks the floor the work is on

**Mechanic:** the Manager's patrol, and the rearrange rule as its tell.

**What changes.** `manager.floor` is set from the **objective**, not from the player.

- On every task change: `this.manager.floor = OBJECTIVE_FLOORS[taskId]`. That map already
  exists in `src/ui/strings.js` and already covers all six states
  (`printer → 1, file → 2, stamp → 3, server → 4, signature → 5, filed → 1`).
- While the record is `COMPLETE` and not yet filed, his floor stays on the job's floor —
  he is looking at what you did. So the ride down to floor 1 and the filing itself are
  quiet, and the moment you file, he is already on the next floor.
- When the player is on a floor that is not his, he is not simulated there and the HUD
  state line reads `hud.state.absent` instead of patrol/investigate/chase.
- **The tell, in the rearrange rule:** no swap is ever applied on the floor the Manager
  stands on. The building only moves when nobody is looking, and he is always looking.
  This is one extra check in `src/world/RearrangeGuard.js`, which already wraps the pure
  rule and already protects the Manager's own cell — `Rearrange.js` stays pure and
  unchanged. When a floor stops swapping for 40 s, `cue.rearrange.stop` is shown once as
  a subtitle.

**What the player does with it.** The objective line is now his address. "Floor 4 · Hold E
at the server terminal" is a fact about *him*. A floor that is rearranging is a floor he
is not on; a floor that has gone still is his. The work is exactly as dangerous as it was
— you are never safe while you work, because he is always on the work floor — and the
travel between jobs becomes the part you plan.

**Why it is fair.** He is only ever on one floor and the game already tells you which
one: the objective line names the floor, the HUD state line names his state or says
`not on this floor`, and his footsteps are the loudest cue in the mix. Nothing about his
speed, sight range, hearing or catch distance changes. He is never hidden, never
doubled, and never teleported: he is on the floor the record is at, because that is
where the record is.

**Why a second playthrough.** The tell is an absence — a wall that does not move. Nobody
notices the first time that a wall did not move; on night 1 you learn the cadence
(20 s cooldown, floors 2 to 5, never floor 1), and only a player who has heard it once
can hear it stop. That is the twist a second night pays out.

### Twist 2 — The shaft is one room

**Mechanic:** the lift.

**What changes.** The lift's ding stops being a local event. Every call and every arrival
emits a 10 m noise at **the shaft on all five floors at once** — one event per floor, at
that floor's lift cell. The Manager hears a ding made on any floor, at the shaft on his
own floor. If it reaches him he goes to the shaft and looks at it for
`CONFIG.manager.lookInsideSeconds` (3 s). The car is not there: it went where the call
came from. So the shaft is the only place sound crosses floors, and calling the lift is
the only way to move him.

**What the player does with it.**

1. **Don't call the car while he is near the shaft on the work floor.** He will be
   standing in the lobby when the doors open on your ride.
2. **Pull him.** Call the car while he is in the shaft lobby on the work floor and he
   leaves the room you need for the 3 s look plus the walk back. The car cannot be
   cancelled (`Lift` ignores presses while travelling), so the bait costs you exactly
   the 4 s per floor it costs him.

**Why it is fair.** The ding was already the loudest cue in the mix and already
subtitled; the far ding gets its own subtitle (`cue.lift.ding.elsewhere`) and the car
takes `CONFIG.lift.secondsPerFloor` × floors to arrive, so the player gets the same
warning he gets. He has to be within 10 m of the shaft to hear it, and the shaft lobby is
open floor — if he is in range, you can see him. The car's current floor is on the panel,
so the player can always tell where it went. Floor 4 keeps its `failChance` and its
*being serviced* line: it is the one floor where this twist is not available to you.

**Discovery:** night 1, from the first ride that pulls him.

### Twist 3 — Reply to the blank sender (optional; a player can miss it)

**Mechanic:** the terminal, and the task system behind it.

**What changes.** From the moment the fifth email arrives (four jobs filed) until the
fifth job is filed, the terminal on floor 1 offers a second action. While the player is
in range and no job is waiting to be filed, the prompt shows `hud.terminal.reply`. Hold E
for `CONFIG.task.replyHoldSeconds` (1.5 s) and the reply is sent: `flags.replied = true`,
the clock advances `CONFIG.clock.replyPenalty` (20 minutes), an 18 m noise is emitted at
the terminal, the fifth email's From line becomes `email.signature.from.signed`, and the
prompt reads `hud.terminal.replied`.

**What the player does with it.** It is a straight trade: 20 minutes and one loud event,
for a line on the record that was not there before. It is the only way to reach Ending C,
and the night is still completable with all five fields in afterwards.

**Why it is fair.** Nothing is hidden and nothing is required: the prompt is a second
line under the terminal prompt the player already reads, and the 20 minutes is the same
price the game already charges for being caught (`CONFIG.clock.caughtPenalty`). A player
who does not want it never presses it.

**Why it is the optional one.** The reply only exists because the From line is empty. A
player who never opens the fifth email's header never sees that there is a sender to
reply to, and the prompt's wording — *the blank sender* — means nothing to them. The
whole twist is missable and the night is complete without it.

---

## 4. Endings — four

Evaluated once, at 9:00 am, inside `Game.endNight()` (`clock.done`), **in this order.
First match wins.** The existing two keep their exact strings.

| # | key | The condition, exactly |
|---|---|---|
| 1 | `left` | `filedTasks.length < 5` |
| 2 | `appointed` | `filedTasks.length === 5 && flags.readRecord && floorNumber === 5 && inCornerOffice` |
| 3 | `disputed` | `filedTasks.length === 5 && flags.replied` |
| 4 | `filed` | `filedTasks.length === 5` — everything else |

- `flags.readRecord` — the player turned the record over on floor 2 (`note.record.back`
  was shown). Set in one place, by that interact only.
- `flags.replied` — Twist 3. Set in one place, by the terminal only.
- `inCornerOffice` — the player is inside the corner-office rect on floor 5: within 3 m
  of `FLOOR_5_META.task` cell centre. The room the Manager never enters.

`ENDING_KEYS` becomes `['filed', 'left', 'disputed', 'appointed']`. `end.filed` and
`end.left` are **not touched** — `tests/ui-strings.test.js` asserts them word for word.

The ending screen gains one element, `#ending-para`, between `#ending-line` and the task
label, filled from `STRINGS['end.para.' + kind]`. Same treatment as the email body:
13 px, line-height 1.6, `white-space: pre-wrap`, so the line breaks are the paragraph.

### Ending A — `filed` · the night as it is today

- **Title** `end.title.filed`: *Ending A - the night is over* (existing)
- **One line** `end.filed`: *The report is filed. Nobody is in yet.* (existing, unchanged)
- **Closing paragraph** `end.para.filed` — **93 chars, 3 lines**:
  *The report is on the desk. / Nobody is in to read it. / It will be read on Monday, by whoever is.*
- **Condition:** row 4 — five fields filed, and neither of the two knowledge endings applies.
- **Knowledge needed:** none.

### Ending B — `left` · the night as it is today

- **Title** `end.title.left`: *Ending B - the night is over* (existing)
- **One line** `end.left`: *You can leave. It will still be due on Monday.* (existing, unchanged)
- **Closing paragraph** `end.para.left` — **92 chars, 3 lines**:
  *You are outside at 9:00 am. / The record is still pending. / The building closes again at 20:14.*
- **Condition:** row 1 — fewer than five fields filed when the clock reaches 9:00 am.
- **Knowledge needed:** none. The paragraph is the hook: the last line is beat 1 read a
  second time, and it is the second-night line.

### Ending C — `disputed` · needs knowledge (Twist 3)

- **Title** `end.title.disputed` — 28 chars: *Ending C - the record stands*
- **One line** `end.disputed` — 44 chars: *The objection is noted. The record is filed.*
- **Closing paragraph** `end.para.disputed` — **115 chars, 4 lines**:
  *You replied to a message with no sender. / The reply was received. / It is attached to the record. / The record is filed.*
- **Condition:** row 3 — five fields filed and `flags.replied`, and the player is not in
  the corner office with the record read.
- **Knowledge needed:** yes. You have to have seen that the fifth email's From line is
  empty, worked out that a message with no sender still has a recipient, and found the
  reply prompt at the terminal. Nothing in the game points at it.
- **The wrong detail:** the reply was received.

### Ending D — `appointed` · needs knowledge (beat 2's back page, and beat 5's route)

- **Title** `end.title.appointed` — 29 chars: *Ending D - the seat is filled*
- **One line** `end.appointed` — 42 chars: *You did not leave. The position is filled.*
- **Closing paragraph** `end.para.appointed` — **105 chars, 3 lines**:
  *The record is signed and the desk is taken. / You will read Monday yourself. / The building did not keep you.*
- **Condition:** row 2 — five fields filed, `flags.readRecord` (the record turned over on
  floor 2), and the player standing in the corner office on floor 5 at 9:00 am.
- **Knowledge needed:** yes, two pieces. The back page on floor 2 (the position is held,
  and field 5 is a signature), and the observation on floor 5 that the Manager never
  crosses the corner-office threshold — so it is the one room you can wait in. A player
  who has not read the back page gets `filed` from the same position.
- **The wrong detail:** the building did not keep you.

---

## 5. A second playthrough hook — the building remembers

One line of state, written once, read once:

```js
// Game.endNight(), just before the ending screen
localStorage.setItem('overtime.remember', JSON.stringify({
  nights, ending: kind, floor: floorNumber, filed: filedTasks,
}));
```

`nights` counts up. `ending` is the key that was shown. `floor` is the floor the player
was on at 9:00 am. `filed` is the order the five tasks were filed in.

What it alters, and nothing else:

| # | Where | What it changes |
|---|---|---|
| 1 | Title screen | `fill(STRINGS['title.night'], { n: nights + 1 })` shows under the heading when `nights >= 1`: *Night 2 - the building remembers* |
| 2 | `Lift` constructor | the car starts on the remembered `floor`, not on floor 1 — so the first call of night 2 costs 4 s per floor of difference, and the ding is heard for that long before the car arrives |
| 3 | floor 2 note, and the signature hold | `note.record` is replaced by `note.record.again` (*Signed by: you / Filed: last night*), and field 5 is already signed, so the signature hold drops from 3 s to 1 s |
| 4 | `Rearrange` | the previous night's last swap is replayed as floor 2's first swap, at t = 0 instead of after the 20 s cooldown |

```js
  'title.night':
    'Night {n} - the building remembers',
  'note.record.again':
    'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
```

| key | text | chars | words | lines |
|---|---|---|---|---|
| `title.night` | Night {n} - the building remembers | 34 | 6 | 1 |
| `note.record.again` | RECORD / Signed by: you / Dated: Monday / Filed: last night | 53 | 9 | 4 |

**Not altered:** the Manager's floor rule, the clock, the five emails and their order, the
ending conditions, the difficulty multipliers, the caught lines.

**Night 1 is unchanged by this.** With no `overtime.remember` key, `nights` is 0 and every
branch above is skipped — the car is on floor 1, the note is `note.record`, the title has
no second line. The hook only ever reads.

---

## 6. What it costs

Rough line counts, no new dependency, no change to any existing string.

| Twist | Files touched | ~ lines | The test that proves it |
|---|---|---|---|
| Beat 1–5 notes (the card, the five reveals, `flags.seenNotice`, `flags.readRecord`) | `src/ui/strings.js` (8 keys), `src/core/Game.js` (~22: the `note` interactable per floor, `showNote`, the two flags), `src/ui/Hud.js` (~10: the card + `showNote`/`hideNote`), `index.html` (1 element `#note`) | ~45 | `tests/notes.test.js` — each note opens once, in floor order; `flags.readRecord` is set only by the floor-2 back page and `flags.replied` only by the terminal; no note key's text appears anywhere under `src/ui/` |
| **Twist 1** — he walks the objective floor; the rearrange as the tell | `src/core/Game.js` (~12: `manager.floor = OBJECTIVE_FLOORS[taskId]` on task change; skip his update when `manager.floor !== floorNumber`), `src/entities/Manager.js` (~4: `absent` — no catch, no chase off-floor), `src/world/RearrangeGuard.js` (~3: refuse every swap on his floor; `Rearrange.js` untouched), `src/ui/strings.js` (2 keys) | ~21 | `tests/manager-floor.test.js` — after task 1 is filed he is on floor 3 while the player is on floor 1; `manager.update` returns no catch off-floor; a rearrange scan on his floor returns `changed: false` and on a floor he is not on returns `changed: true` |
| **Twist 2** — the shaft is one room | `src/systems/Lift.js` (~14: emit the ding at the shaft on all five floors), `src/core/Game.js` (~8: route the far ding into the NoiseField and the subtitle), `src/entities/Manager.js` (~6: walk to the shaft waypoint on a shaft noise), `src/ui/strings.js` (1 key) | ~29 | `tests/lift-shaft.test.js` — a call from floor 3 produces one noise event at the floor-5 shaft; with him within 10 m of it he enters `investigate` targeting the shaft; at 12 m nothing changes; the bait costs the same 4 s per floor |
| **Twist 3** — reply to the blank sender (optional) | `src/systems/TaskSystem.js` (~18: the reply branch and its own hold timer, the `replied` event), `src/core/Game.js` (~10: the flag, the 20-minute advance, the 18 m noise, the email re-render), `src/ui/Hud.js` (~6: the second prompt line), `src/ui/strings.js` (2 keys) | ~36 | `tests/terminal-reply.test.js` — the reply is offered only while `index === 4 && state === ANNOUNCED`; a 1.5 s hold emits `replied` once; the clock moves exactly 20 minutes; a night with no reply never sets the flag and still reaches 5 filed |
| Four endings | `src/core/Game.js` (~25: the four-row pick in `endNight()`), `src/ui/Hud.js` (~10: `ending-para`, the two new titles), `src/ui/strings.js` (8 keys + `ENDING_KEYS`), `index.html` (1 element) | ~40 | `tests/endings.test.js` — each of the four condition rows produces its own `data-ending`; `end.filed` and `end.left` still read exactly as today; five filed with `readRecord` but the player at the doors is `filed`, not `appointed`; `replied` plus `readRecord` plus the corner office is `appointed` (row 2 beats row 3) |
| Second night (`overtime.remember`) | `src/core/Game.js` (~12: write at the ending, read once at boot), `src/systems/Lift.js` (~3: the car's starting floor), `src/ui/strings.js` (2 keys) | ~17 | `tests/second-night.test.js` — with the key absent the night is identical (car on floor 1, `note.record`); with it present the car starts on the remembered floor and the record key swaps to `note.record.again` |

**Total ~190 lines.** One existing test file changes:
`tests/ui-strings.test.js` — the test named *"has the two ending lines, word for word"*
must be extended to the four endings, asserting `end.filed` and `end.left` verbatim and
the two new lines beside them. The *"no string is empty, except the fifth email sender"*
test stays true as it stands: every string added here is non-empty, and
`email.signature.from` stays the only empty one.

---

## 7. The whole string block, in one paste

Every key is new. Nothing is removed or edited. All of it goes into `STRINGS` in
`src/ui/strings.js`, in the order it is revealed, so the file reads as the story.

```js
  'note.reception':
    'OUT OF HOURS\nThis building closes at 20:14.\nAnything left inside will be\nactioned on Monday.',
  'hud.note.read':
    'Hold E — read the notice',
  'note.record':
    'RECORD\nCreated: Friday 20:14\nDated: Monday\nFields complete: 1 of 5\nSigned by: (blank)',
  'note.record.back':
    'RECORD (continued)\nPosition: held\nHolder: see field 5\nField 5 is a signature.',
  'hud.record.read':
    'Hold E — turn the record over',
  'note.sheet':
    'EXPENSE SHEET\nOvertime: 1 night, 12 h 46 m\nPrevious claims: 41\nApproved by: (blank)',
  'note.server':
    'COPY JOB 4417\nFrom: pending  To: Monday\nCopies on file: 41\nOwner: Manager\nStatus: walking',
  'cue.terminal.tick':
    '[near] a terminal ticks, slowly',
  'note.pad':
    'Please sign below.\nBy signing, you confirm\nthe record is complete.',
  'note.pad.signed':
    'Signed.\nThe record has been sent.',
  'email.signature.from.signed':
    'You',
  'hud.state.absent':
    'not on this floor',
  'cue.rearrange.stop':
    '[far] the building settles and stops',
  'cue.lift.ding.elsewhere':
    '[far] a lift dings on another floor',
  'hud.terminal.reply':
    'Hold E — reply to the blank sender',
  'hud.terminal.replied':
    'Replied. The sender is you.',
  'end.title.disputed':
    'Ending C - the record stands',
  'end.title.appointed':
    'Ending D - the seat is filled',
  'end.disputed':
    'The objection is noted. The record is filed.',
  'end.appointed':
    'You did not leave. The position is filled.',
  'end.para.filed':
    'The report is on the desk.\nNobody is in to read it.\nIt will be read on Monday, by whoever is.',
  'end.para.left':
    'You are outside at 9:00 am.\nThe record is still pending.\nThe building closes again at 20:14.',
  'end.para.disputed':
    'You replied to a message with no sender.\nThe reply was received.\nIt is attached to the record.\nThe record is filed.',
  'end.para.appointed':
    'The record is signed and the desk is taken.\nYou will read Monday yourself.\nThe building did not keep you.',
  'title.night':
    'Night {n} - the building remembers',
  'note.record.again':
    'RECORD\nSigned by: you\nDated: Monday\nFiled: last night',
```

New numbers, all in `src/config.js`:

| Key | Value | What it does |
|---|---|---|
| `CONFIG.manager.followObjective` | `true` | he walks the objective floor, not the player's |
| `CONFIG.rearrange.blindFloor` | `true` | no swap on the floor the Manager stands on |
| `CONFIG.lift.dingEveryFloor` | `true` | the ding is a 10 m noise at the shaft on all five floors |
| `CONFIG.task.replyHoldSeconds` | `1.5` | hold on the terminal that sends the reply |
| `CONFIG.clock.replyPenalty` | `20` | game minutes the reply costs |
| `CONFIG.task.signatureHoldNight2` | `1` | field 5 is already signed on a remembered night |

---

## 8. The checks this script passes

- No exclamation mark appears in any of the 26 new strings: a search for that character
  over the paste block in §7 returns nothing.
- No note string exceeds 40 characters on any line or 5 lines; the longest line in the
  whole block is `end.disputed` at 44 characters, and the longest note line is 30.
- Every string is in the string table with a key; none is written into a component.
- Every beat states what it must not reveal, and none of the five reveals a fact that a
  later beat depends on.
- No line contradicts an existing one. The four checked against the shipped script:
  `email.file.body` (*dated Monday* — beat 2 keeps it and adds the creation time),
  `email.signature.body` (*He is already there* — beat 5 explains it as the seat, not the
  hunt), `email.server.body` (*ticket 4417* — beat 4 reuses the number as the job),
  `caught.1`–`caught.4` (untouched; the session language is what the truth is built on).
- Word and character counts for every line are in the tables in §2 and §4.

---

## 9. Report

```
DONE
  The truth of the night — one paragraph, consistent with all six shipped facts. §1. Check: the fact table in §0 names the source of each fact.
  Five beats, one per floor, each re-reading the one before, with the exact string and its counts. §2. Check: 11 new keys (8 note, 3 prompt), every note line 40 chars or fewer, every note 5 lines or fewer.
  Three twists that change play, each with its mechanic, its change and its fairness argument. §3. Check: twist 1 names Manager.js + RearrangeGuard.js, twist 2 names Lift.js, twist 3 names TaskSystem.js.
  Four endings with an exact condition each and the screen text. §4. Check: the four-row evaluation order is total and ordered, and rows 2 and 3 need knowledge the player must have looked for.
  A second-night hook, one localStorage line. §5. Check: the key, the four effects and the "night 1 unchanged" statement are all named.
  The cost table. §6. Check: every row names a file, a line count and a test.
  26 new strings, paste-ready. §7. Check: the block parses as a JS object literal under node, 26 keys, no key repeats, no exclamation mark in any value.
CHANGED
  docs/story/twists.md (new). No other file in the repository was touched: src/**, tests/**, index.html and every other doc are as they were.
CHECKED
  Character, word and line counts for all 26 strings — computed, not estimated; longest line in the block 44 chars, longest note line 30 chars, longest note 5 lines.
  The §7 paste block — parses as a JS object literal under node; 26/26 keys present; every key is new (no collision with the shipped table).
  No exclamation mark in any of the 26 values.
  No new string contradicts a shipped one: the four cross-checks are listed at the end of §8.
NOT CHECKED
  Nothing here is in the game yet, so no test was run and no screen was looked at. The gameplay engineer proves it with the six test files named in §6.
  The 360 px claim is arithmetic from the shipped CSS (min(560px, 82vw) at 13 px), not a screenshot. The UI engineer confirms it with one phone screenshot of a note card.
  The design book (docs/book/, chapter 22) is not in this tree, so the 41 in beat 3 and the 1.2 s tick in beat 4 could not be checked against it; both are choices made here, and both are config numbers an owner can change.

OPEN
  Twist 1 changes who is on your floor. Does the owner want the travel between jobs to be quiet, or should he also follow you down one floor after task 3? Default: quiet, as written — it is the version the fairness argument in §3 holds for.
  Ending D asks the player to be in the corner office at 9:00 am. Is standing in the room enough, or does the pad have to be in hand? Default: the room, as written.
NEXT
  The gameplay engineer builds §3 twist 1 first (it is the smallest change and the other two are tuned against it), then the notes in §2, then the endings in §4.
```
