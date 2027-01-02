# Screening check before any learner recording is sent (draft, 2 Jan 2027)

Private, not legal advice. It lists what must be true, with evidence, before the first learner's recorded answer leaves the browser. Nothing in this list is done by publishing code.

| # | Question | Answer now | Evidence / still needed |
|---|---|---|---|
| 1 | Who decides why and how the audio is used (controller)? | Jaemi Space (sole trader until the company is registered) | Owner decision, 2 Jan 11:51 ("ok" to recordings sent to Cloudflare or Azure for text, not kept). Kept in the project record. Before release, the owner confirms the exact scope again in writing: which devices, lesson + mock, no storage. |
| 2 | Who speaks? Could children? | Adults preparing for B1; parent accounts can register a child | Needed: the mic screen offers "I'd rather not use the mic" with no upload, and the notice says a parent should agree before a child records. Treat all speakers as possibly under 18: no storage, no profiling, no use for training. |
| 3 | Lawful basis | Contract (the learner asks for feedback on their answer) | Needed: the notice sentence before the first mic press (EN + zh). |
| 4 | Processor, terms, region | Cloudflare Workers AI, on the owner's Free account | Needed: the account id on the plans page matches the worker's account (ddc666f6…); Cloudflare's DPA applies to the account; note that Workers AI may run in any Cloudflare location (international transfer covered by the DPA). |
| 5 | What is kept? | Nothing of the audio or words after the reply | Cloudflare's Workers AI data page: inputs and outputs are not kept after the request and not used for training, except with AI Gateway logging/caching or our own logs. Our route: no AI Gateway, no audio or words in logs (Payments to show the log lines), attempt state holds only ids, status and units for 10 minutes. |
| 6 | Listening only, or the learner says no | No upload at all | Tested: listen buttons never open the mic; the mic opens only on a press. |
| 7 | If the route fails | Kind message, nothing marked; never another provider | Tested in the engine (try_again final, capacity message). Azure stays off until its F0 plan is shown. |
| 8 | Switching it off | B1_SPEECH unset on the server (404), per-device switch on the page (status.json speak_off) | To test in the release rehearsal. |
| 9 | Notice | Privacy page EN + zh updated before the first recording | Draft on branch b1-privacy; goes live before speech is switched on for anyone but test accounts. |
| 10 | Cost | £0: Free plan hard stop at 10,000/day, our cap 9,000 | Plan screenshot (Free, $0). No paid fallback exists in code. |
