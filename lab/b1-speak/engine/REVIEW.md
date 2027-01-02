# Review of Jamie's reference contract before running it (2 Jan 2027)

Source: Jamie's audio-contract.mjs, audio-contract-test.mjs, budget.cjs and claim-fixture.cjs (plain-text email of 2 Jan 10:24; copy in jamie-reference/). I read all of it before running anything. It has no DOM, network, mic or storage calls, so it was safe to run. engine/b1-audio.js keeps its state machine and turn rules, with these changes:

| # | In the contract | Problem for the real course | Change |
|---|---|---|---|
| 1 | One 10 s deadline for every step | The intro line is 43 s and examiner lines run 5–15 s, so they would "fail" halfway and offer "Tap to hear". The iPhone permission prompt can also take longer than 10 s to answer. | Separate limits: play = 15 s plus the line's own length; mic opening 60 s; recorder finish 5 s; transcription 20 s; marking 20 s. |
| 2 | Once a turn is answered, it is closed | Lessons let learners "say it again" and "Answer again" on the same question. | `again()`: a new capture number on the same turn (id `q:2`), never a second question. |
| 3 | Only the turn's own line can play | Lessons have many listen buttons (model answers, examples, the question again) on one question. | `listen()`: the same single player, refused while the mic is opening, recording, releasing or transcribing; a new listen press cancels the previous one. |
| 4 | Recording has no end unless stop() is called | A learner may forget ■, a call may take the mic, or a Bluetooth device may drop. | Auto-stop at the time limit (lessons 45 s, mock 45 s or at the mock's own time-up, controller cap 60 s); a track that ends stops the answer once. |
| 5 | `think` failure goes to "recover" with no way back | A marking hiccup would leave the question stuck. | From recover, `again()` returns to ready. |
| 6 | Empty-byte check only | A very short tap (under 0.3 s) would be sent. | Clips under 0.3 s are not sent ("Say your answer first, then tap ■"). |
| 7 | Capture = recorder only | Computers and Android should keep the free on-device recogniser. | Recogniser capture behind the same interface: finish() returns words (`text`), nothing is uploaded, and the transcriber uses them as they are. |
| 8 | Durations by `Date.now()` | The mock harness moves the clock forward, and a device clock can jump. | Durations use `performance.now()`. |

## Kept exactly as Jamie wrote it
- One generation id: every late event from an old turn is ignored.
- A late microphone after a cancel or timeout is released at once.
- One tap-to-hear retry of the same line; a second failure means "recover" and no mic.
- An empty transcript is never marked, the model answer is never used in its place, and no attempt is lost.
- One bounded retry only for "temporarily unavailable" and timeout; no retry when capacity is used up.
- The idempotency id is turn:captureSeq, so a deliberate new answer gets a new id and a retry of the same recording does not.

## Tests
`test/controller.test.cjs`: Jamie's 17 cases ported to this API plus 10 of ours, including 1,000 random taps with no sound/mic overlap and no leaked mic. 27/27 pass. This is synthetic only: no real audio, browser or AI.
