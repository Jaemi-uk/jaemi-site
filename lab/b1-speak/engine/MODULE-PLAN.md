# B1 shared sound and mic engine: private module plan (for Jamie, 2 Jan 2027)

Status: private build only. It is not on any public page and not deployed. No real learner audio has been recorded, no transcription call made and no provider used. B1 stays on hold.

## 1. What is built (private)
| Part | File | State |
|---|---|---|
| Controller: one player, one capture, one turn id | `engine/b1-audio.js` (`Controller`) | Built from your contract, with 8 reviewed changes (`engine/REVIEW.md`). 27/27 synthetic tests (your 17 plus 10). |
| Player adapter: one reused `<audio>`, unlocked by the first tap, never unloaded | `makePlayer()` | Every page sound uses it in engine mode: examiner, teacher, model answers, practice prompts. |
| Recorder capture (iPhone/iPad, Safari and Chrome) | `recorderCapture()` | getUserMedia only on the 🎤 press. MediaRecorder MIME is feature-detected (mp4/AAC first, then webm/ogg Opus). Every track is stopped on every way out. |
| Recogniser capture (computers, Android) | `recogniserCapture()` | Same interface; the words stay in the browser, nothing is uploaded. |
| Page adapter for every answer button: lessons, sound check, mic settings, mock | `lab/b1-speak/index.html` (`ENG`, `engListen`) | Lab page only, with `?engine=1`. Same labels, buttons, choices, saved progress and flow. Page reloads (auto-reset) are off in engine mode. The mock's iPhone permission probe is replaced by the sound check itself. |
| Daily budget + reservation | `engine/budget.cjs`, `engine/sim-20.cjs` | Pure logic for the existing Ledger Durable Object; simulated only. |

Simulated walks on the private page: all 12 lessons and the full mock pass on both routes (section 6).

## 2. Interfaces
```
Controller(adapter, {playMs, openMs, finishMs, sttMs, thinkMs, maxMs, maxBytes, minMs})
  prompt(turnId, line|null, {requiresAnswer, lineMs}) -> bool   // same id never asked twice
  listen(line, {lineMs})        // listen buttons; throws 'busy' during capture
  mic() / stop() / again() / replay() / reset(reason) / stopListening()
  states: idle, playing, play-retry, ready, opening, recording, releasing, transcribing, thinking, complete, recover
adapter = {
  play(line, {signal, turn, attempt}) -> resolves at the real end; rejects on error, stall (8 s without progress) or not-allowed
  stopPlayer()                  // pause only, never unload
  capture(signal) -> {finish(signal) -> sample, release() (idempotent), abort(), onEnded}
     sample = {blob, bytes, ms, format} (recorded) | {text, alts, conf, ms} (recogniser)
  transcribe(sample, {signal, turn, idempotencyId: turn:captureSeq, attempt}) -> {text, alts, conf}
  think?(words) -> result; accept(turnId, result, words); notice(code, detail); onState(state)
}
notices: tap-to-hear, line-unavailable, mic-unavailable(+error name), no-words, too-short, try-again, busy-today
```

## 3. Server route (designed, NOT built or deployed)
`POST /v1/b1/speech` on Jaemi Pay:
- Needs a signed-in Jaemi Member with B1 access (a free place, or the lessons-1–2 context), same origin, and a turn token issued by the page for that lesson step or mock turn. One recording attempt id = turn:captureSeq. The server keeps only a metadata outcome cache (id, length, result code, units) for 10 minutes to stop double processing. It never keeps audio, and never keeps the transcript beyond the reply.
- Checks before any AI call: content type is in the tested list, at most 3 MB, declared length at most 45 s (lessons) or 60 s (mock) and consistent with the size, not empty; then the budget reservation (section 4). Any failure: a friendly code, no provider call.
- Model: `@cf/openai/whisper-large-v3-turbo` on the account's free allowance, or `@cf/openai/whisper` if our accent samples prove it is as good. No paid fallback and no automatic switch to any other route. Azure F0 only as a manual, bounded backup (5 audio hours a month, one request at a time).
- One retry on 429/503; after that "try again" on the page, with nothing marked and no attempt used.
- Logs: event codes, device/OS/browser, lengths and timings only. No audio, no words, no account id. AI Gateway logging stays off for this route.

## 4. Budget and reservation (one shared daily pool)
All free AI work shares Cloudflare's 10,000 units a day; our own hard stop is 9,000. Proposed split (tunable after real measurements):

| Pool | Units/day | Rule |
|---|---|---|
| Mocks (examiner turns + report + iPhone answers) | 7,000, of which 600 is the finish buffer | The whole mock is held at Start: 420 (AI) + 234 (5 min of iPhone speech, turbo) = 654 on iPhone; 420 elsewhere. Spent from its own hold, then from the finish buffer. Never stopped half-way. Unused units go back at the end. Full: "fully booked today", nothing used. |
| Lesson answers recorded on iPhone/iPad | 1,400 | Held per answer from the declared length and settled to the real length. 8 minutes of recorded speech per learner per day. |
| Lesson help and checks | 600 | As today, smaller. |

Simulated 20-learner days (`sim-20-output.txt`; modelled workload, not measured):

| Day | Mocks run / told "full" | iPhone lesson answers | Peak units | Mid-mock stops |
|---|---|---|---|---|
| A: 55% iPhone, everyone does a mock, evening peak | 13 / 7 | 148 / 0 | 7,963 | 0 |
| B: 55% iPhone, half do a mock, spread over the day | 10 / 0 | 148 / 0 | 6,469 | 0 |
| C: all iPhone, everyone does a mock | 9 / 11 | 218 / 288 refused | 7,878 | 0 |
| D: no iPhone (speech free on device) | 15 / 5 | none | 6,895 | 0 |

What this shows: 20 full mocks in one day do not fit £0, even with no speech at all, because each mock's AI alone is about 420 units. Speech adds about 234 per iPhone mock, so the number of mocks drops from about 15 to about 13 a day. Lesson speech for 20 learners fits easily unless almost everyone is on an iPhone. Options, to measure before choosing: fewer units per mock, part practice instead of full mocks on busy days, or a later paid tier (Jaemi's decision, not assumed).

## 5. Privacy evidence needed before any real audio (Jaemi's yes comes after these)
1. Which Cloudflare plan the account is on (Workers Free = hard stop, no charge) and the Azure Speech tier (F0). The Payments thread can't read either, so this needs a screenshot from Jaemi of two pages that show no keys.
2. Cloudflare data-usage terms for Workers AI (zero retention on both Whisper models), the account's AI Gateway and log settings (off for this route), and the region.
3. Privacy page EN/zh: a new section saying recorded answers from iPhone/iPad go to our server and Cloudflare's AI only to turn speech into text, are not saved, and that listening-only stays available. Learner line: "We use your microphone to turn your answer into text for feedback. We do not save the audio." Shown only once all of this is true.
4. A synthetic recorded fixture (no personal voice) is the first and only audio the route sees until Jaemi says yes.

## 6. Tests and evidence so far (all simulated: Chromium, fake mic, fake transcriber, fake AI and payments, no network)
- Controller: 27/27 synthetic (your 17 plus 10).
- Lessons: private page, all 12 lessons × EN/zh × iPhone recording route/computer recogniser route: 41/41 checks each (every listen button and answer box, nonsense answer then skip, end screens, language switch, no sideways scroll, no page errors).
- Full simulated mock (the existing one-voice harness: whole 10 minutes, time stepped forward):
  - iPhone recording route, with the iOS bug emulated (recogniser deaf after its first use): 18/18 in EN (male examiner) and zh (female examiner). No overlap of sounds, every examiner turn had sound, reached Part 2 and the closing line, report shown with "What we heard", longest wait under 7.5 s. The emulated bug has no effect because the engine no longer uses the recogniser on iPhone.
  - Computer recogniser route: 18/18 (EN, male examiner), 50 answers.
  - More cases (live voice failing mid-mock, live voice down from Part 2, slow live voice) are in `test/result-*.json`.
- Harness notes: the old harness fed a silent AudioContext stream as the "mic" (it records 0 bytes, and the engine rightly refuses it), and it moves `Date.now` forward (so the engine times recordings with `performance.now`). The test server (`test/engserve.cjs`) uses Chromium's fake microphone instead.
- NOT done and cannot be done here: any real iPhone, iPad, Android or computer; real speech; real transcription accuracy or timings; volume after recording on a real iPhone; real MediaRecorder formats on iOS 26/27. These stay "not proven" until real devices are available, and we will not ask Jaemi to test while unwell.

## 7. Who owns what
| Item | Owner |
|---|---|
| Engine, adapters, page integration, budget logic, tests, this plan | B1 thread (Claude) |
| Independent architecture and acceptance review; reference contract and fixtures | Jamie |
| Pause/claim gap on /v1/enrol, the speech route and the Ledger change when approved | Jaemi Pay thread (Claude) |
| Plan checks (two screenshots), the voice-route decision, the privacy wording, any release | Jaemi |
| Emails to Jamie | Coordinator |

## 8. Order from here
1. Jamie reviews this plan and the code (`engine/`).
2. Jaemi: plan screenshots, then yes or no to the voice route.
3. If yes: the speech route on a Payments branch with the budget, tested on the synthetic fixture only.
4. Real-device sessions: iPhone Safari + Chrome, iPad, Android, computer; timings p50/p95; volume before and after recording.
5. Pictures to Jaemi, then a bounded release only with Jaemi's yes.
