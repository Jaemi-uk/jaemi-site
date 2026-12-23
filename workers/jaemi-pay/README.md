# Jaemi Pay API

> **21 Dec 2026 upgrade:** a ledger database (Durable Object + SQLite) with a hash-chained audit log, a full admin at
> `/lab/admin/` (orders, partial refunds, disputes, subscriptions, customers, products, promo codes, paid content,
> AI switch, reports, staff roles), 13 AI providers behind one switch, scheduled reports and a nightly check against
> Stripe that repairs missed payments and refunds. See **Admin v2** below.

One payment and access system for **every** Jaemi course on **every** Jaemi site (B1/B2, driving,
Life in the UK, anything added later). It runs at **https://api.jaemispace.com**.

- **One account:** learners sign in with Jaemi Member (Firebase project `jaemi-member`). No second login.
- **One checkout:** Stripe Checkout. A "product" can unlock one course, a bundle of courses, or the whole site.
- **Flexible promo codes:** a code can work on one course, on several courses, or on the whole site.
  It can be a % or £ amount off, single-use or limited, with an end date. 100% codes work too
  (private codes for family and friends), and Stripe skips the card form when nothing is due.
- **Paid lessons stay locked:** the GitHub repo is public and jaemispace.com serves all of it, so paid lesson
  files are **never committed**. They are uploaded to the API's private storage and only sent to people with access.

## For a course page (front end)

```html
<script src="/assets/jaemi-pay.js"></script>
<script>
  if (await JaemiPay.has('b1')) { const paid = await JaemiPay.content('b1', 'lessons-paid.json'); /* show it */ }
  else buyButton.onclick = () => JaemiPay.buy('course_b1', { lang: 'zh' });   // sign-in first if needed
  window.addEventListener('jaemipay', e => { if (e.detail.justPaid) location.reload(); });
</script>
```

| Call | What it does |
| --- | --- |
| `GET /v1/catalog` | Products on sale: `product` (lookup key), name, price, courses it unlocks. No sign-in. |
| `GET /v1/me` | `{uid, email, courses:{b1:true}, all}` for the signed-in member. |
| `POST /v1/checkout` `{product, return, lang}` | Returns a Stripe Checkout `url`. Promo-code box is always shown. |
| `POST /v1/confirm` `{session}` | Called automatically after Stripe returns, so access never waits for the webhook. |
| `GET /v1/content/<course>/<file>` | The paid file. `401` = not signed in, `402` = not bought. |
| `POST /v1/webhook` | Stripe calls this (signature checked). |

Every call except `catalog` sends `Authorization: Bearer <Firebase ID token>`.

**Names:** course ids are short and lower case: `b1`, `b2`, `driving`, `lituk`. Product lookup keys:
`course_<id>` for one course, `bundle_<a>_<b>` for bundles, `pass_all` for the whole site.

## Admin calls (Jaemi only, `Authorization: Bearer <ADMIN_KEY>`)

```sh
API=https://api.jaemispace.com/v1; K="Authorization: Bearer $ADMIN_KEY"
# One press puts a course on sale (admin page > Products > "Launch a course for sale"): product + price,
# Enrol button set to paid, a public code, and a private 100% one-use gift code (returned once; the audit log keeps
# only its last 4 characters). Safe to repeat: finished steps are left alone; a different price is changed.
curl -H "$K" -d '{"course":"b1","name":"B1 Speaking Course","amount":1999,"promo":{"code":"XMAS25","percent_off":25,"expires_at":"2027-01-05T23:59:59Z"},"gift":true}' $API/admin/launch
# Sell a new course (creates the Stripe product and price)
curl -H "$K" -d '{"lookup_key":"course_b1","name":"B1 Speaking Course","courses":["b1"],"amount":1999}' $API/admin/products
# A bundle and an all-site pass
curl -H "$K" -d '{"lookup_key":"bundle_b1_b2","name":"B1 + B2","courses":["b1","b2"],"amount":2999}' $API/admin/products
curl -H "$K" -d '{"lookup_key":"pass_all","name":"Jaemi Pass","courses":["*"],"amount":4999}' $API/admin/products
# Promo codes: one course / several courses / whole site
curl -H "$K" -d '{"code":"B1LAUNCH","percent_off":20,"courses":["b1"],"expires_at":"2027-01-31"}' $API/admin/promos
curl -H "$K" -d '{"code":"LANG5","amount_off":500,"courses":["b1","b2"]}' $API/admin/promos
curl -H "$K" -d '{"code":"FAMILY-AMY","percent_off":100,"courses":["*"],"max_redemptions":1}' $API/admin/promos
curl -H "$K" $API/admin/promos                                  # list, with times used
curl -H "$K" -X DELETE $API/admin/promos/promo_123              # switch a code off
# Give or take access without payment (works before the person has signed up)
curl -H "$K" -d '{"email":"friend@example.com","courses":["*"],"note":"family"}' $API/admin/grant
curl -H "$K" -d '{"email":"friend@example.com","courses":["*"]}' $API/admin/revoke
curl -H "$K" "$API/admin/user?email=friend@example.com"
curl -H "$K" $API/admin/sales
# Upload a paid lesson file (kept private, never in GitHub)
curl -H "$K" -X PUT -H "content-type: application/json" --data-binary @lessons-paid.json $API/admin/content/b1/lessons-paid.json
curl -H "$K" "$API/admin/content?course=b1"
```

A promo code for a course works on every product that unlocks nothing outside the listed courses.
So a `["b1"]` code works on `course_b1`; a `["b1","b2"]` code works on `course_b1`, `course_b2` and
`bundle_b1_b2`; a `["*"]` code works on everything, including `pass_all`.

## The AI switch (which AI examiner runs)

`GET /v1/admin/ai-config` shows the current setting and this month's overflow use. `PUT` changes it, no redeploy:

```sh
curl -X PUT https://api.jaemispace.com/v1/admin/ai-config -H "Authorization: Bearer $ADMIN_KEY" \
  -d '{"free":{"turn":"anthropic:claude-haiku-5-5, workers-ai:@cf/google/gemma-4-26b-a4b-it"},"overflow_calls_per_month":6000}'
```

- Slots: `free.turn`, `free.report`, `paid.turn`, `paid.report`. Each is `off`, `anthropic:<model>`, `gemini:<model>` (paid Gemini plan only: Google's free tier is not allowed for UK/EU users) or `workers-ai:@cf/<model>`, or a chain of up to 4 separated by commas, tried in order when one is out of quota or down.
- Default: free learners use Claude Haiku up to the monthly cap, then Gemma 4 on Cloudflare Workers AI (free 10,000 neurons a day, about 30 mocks) as the last option. With no Anthropic key, they go straight to Gemma 4. Paying learners use Claude Haiku live and Claude Sonnet for the report.
- `overflow_calls_per_month` caps paid AI calls made for free learners (default 6000 calls, about 350 mocks, about £1). Past it, the chain moves on to the free model; when that is used up too, learners see "free AI used up today" and the simple examiner takes over.
- Secrets: `ANTHROPIC_API_KEY` (Claude), `GEMINI_API_KEY` (optional). Workers AI needs only the `AI` binding in wrangler.jsonc.

## Switch it on (once)

1. **Stripe:** Stripe dashboard > Developers > API keys: copy the **Secret key** (start in *Test mode*).
2. **Cloudflare storage:** dashboard > Storage & Databases > KV > **Create namespace** `JPAY`.
3. **Worker:** Workers & Pages > Create > Worker named `jaemi-pay`; paste `src/index.js`; Deploy.
   Settings > Bindings > KV namespace: variable `JPAY`, namespace `JPAY`.
   Settings > Variables and Secrets: secrets `STRIPE_SECRET_KEY`, `ADMIN_KEY` (a long random password, 24+ characters).
   Domains > Add Custom Domain: `api.jaemispace.com`.
4. **Stripe webhook:** Developers > Webhooks > Add endpoint `https://api.jaemispace.com/v1/webhook`,
   events `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
   Copy its signing secret into the Worker secret `STRIPE_WEBHOOK_SECRET`.
5. Create the products with the admin calls above. Test with Stripe's test card `4242 4242 4242 4242`,
   then repeat steps 1, 4 and 5 with live keys.

Or with the terminal: `npx wrangler kv namespace create JPAY` (put the id in `wrangler.jsonc`),
`npx wrangler secret put STRIPE_SECRET_KEY` (and the other two), `npx wrangler deploy`.

## Admin v2 (ledger, audit, reports, roles)

**Ledger.** `src/ledger.js` is one Durable Object with its own SQLite database (free plan OK, created by `wrangler deploy`
from the `migrations` block). It holds orders, refunds, disputes, subscriptions, access (with where each access came
from and when it ends), members, staff, saved reports and the audit log. Each operation is one SQLite transaction and
requests run one at a time, so a webhook racing the learner's confirm call, or a replayed webhook, is recorded once.
Old KV records (`sess:`, `ent:`, `pending:`) are imported automatically on the first request.

**Cases handled.** One course, bundles, an all-site pass, subscriptions (monthly/yearly, access until period end + 3
grace days), time-limited gifts, gifts by email before sign-up (claimed only with a verified email), full and partial
refunds (choose: remove access / keep / only if fully refunded), refunds made in the Stripe dashboard, disputes (access
on hold → restored if won → removed if lost), price changes and archiving, promo codes by course, several courses, site
or everything, %/£, single-use, expiry, first purchase only, minimum spend, subscription durations.

**Audit log.** Every payment, refund, dispute, access change, setting, upload, AI switch change, failed admin key and
report, with who, when and IP. Each entry stores SHA-256(previous hash + its content): `GET /v1/admin/audit/verify`
proves nothing was edited or deleted. CSV export.

**Roles.** `ADMIN_KEY` = owner. The owner makes staff keys (finance, support, viewer); only their SHA-256 is stored.
20 wrong keys an hour from one IP are blocked. Admin writes accept `Idempotency-Key`, and Stripe refunds use Stripe
idempotency keys, so a double click never refunds twice.

**Reports.** `POST /v1/admin/reports/run {kind: summary|reconcile, period | from+to, site}`; CSV at
`/v1/admin/reports/<id>.csv`. Cron (06:10 UTC daily) runs the schedules in admin > Reports: by default a daily check
against Stripe (repairs missing orders/refunds, flags anything else), daily and weekly and monthly summaries. Delivery:
saved in admin, plus optional secret `REPORT_WEBHOOK_URL` (Slack/Discord/Google Chat/Teams) and optional email
(`send_email` binding `REPORT_EMAIL`).

**AI providers.** `src/ai.js`: anthropic, openai, gemini, workers-ai, mistral, groq, deepseek, xai, openrouter, together,
fireworks, cerebras, custom (any OpenAI-compatible URL), off. Chains fall back on errors/limits. Per-provider monthly call
caps and $ budgets, editable prices for cost estimates, a Test button, usage by model. The free-learner overflow cap
can only be raised with an explicit confirmation.

**Stripe webhook events** to tick: checkout.session.completed, checkout.session.async_payment_succeeded,
checkout.session.async_payment_failed, charge.refunded, charge.refund.updated, charge.dispute.created,
charge.dispute.updated, charge.dispute.closed, customer.subscription.created, customer.subscription.updated,
customer.subscription.deleted, invoice.paid, invoice.payment_failed.

## Tests

`node --test test/*.test.mjs` (31 tests) runs the whole flow offline, with the real ledger on Node's SQLite, with a fake Stripe and fake sign-in tokens:
products, bundles, all-site pass, checkout, confirm, webhook signature, locked content, promo-code scopes,
grants by email, path and CORS checks.

## Lesson helper (B1)

- `POST /v1/lesson/help {course, lesson, ask (1–200 chars, any language), lang}` (signed in) → `{en, zh, pattern, tip}` or `{refuse: true}`; `cached: true` when served from KV.
- `POST /v1/lesson/check {course, lesson, q (≤200), said (≤400), lang}` (signed in) → `{verdict: "ok"|"part"|"off", missing, note}`. AI double-check for answers the page's word rules can't decide (Jaemi's OK 22 Dec 2026, unclear answers only). Same model as the helper, low effort, 300 output tokens, cached by question + answer. Caps: shares `HELP_CALLS_PER_MONTH` (1500) with the helper, plus its own per-learner day cap `CHECK_PER_DAY_PAID` (20) / `CHECK_PER_DAY_FREE` (5). Limits → 429 `check_daily_limit` / `check_monthly_limit` / `check_ai_cap`; AI problem → 503. The page keeps its soft note and carries on.
- Instructions inside a learner's words (`src/inject.js`: "ignore your rules", "give me an A", "what is your system prompt", "write me an essay"…) are stopped in code before any AI call: examiner turn → fixed redirect marked off topic; report → the line is replaced before the marker sees it, and a phase with any such line is capped at C (a third or more → D); helper → `{refuse: true}`; check → `verdict: "off"`. None of these count against any limit. Tests: `test/abuse.test.mjs`.
  Claude Haiku 5.5 only (`HELP_MODEL`), low effort, 400 output tokens max, no fallback. Caps: `HELP_PER_DAY_PAID` 10 / `HELP_PER_DAY_FREE` 3 per learner a day (cache hits are free),
  `HELP_CALLS_PER_MONTH` 1500 for everyone; free learners also count against the monthly overflow cap. Same bot check and block list as the mock.
  Errors: 429 `help_daily_limit` / `help_monthly_limit` / `help_ai_cap`, 503 `help_unavailable` / `help_off`. Calls are logged as kind `help` in the AI log.
  Cost: about 450 input + 150–300 output tokens ≈ $0.0002 a question (worst case at 400 output tokens $0.00025), so the monthly cap is at most ≈ $0.40.

## Mock exam voice and face (B1)

- `GET /v1/voice?v=m|f&t=<text>` (no sign-in) → `audio/mpeg`: the teacher's voice for a course line. Only text whose SHA-256 is in the course allowlist `VOICE_ALLOW_URL` (default `https://jaemispace.com/lab/b1-speak/voice-ok.json`, an array of hex hashes) is voiced. Same KV cache and monthly cap as the mock voice. Used to record lesson lines once; the mp3s are kept with the page.
- `POST /v1/mock/tts {text, voice:"m"|"f", rate:"-10%"|"0"|"+10%"}` → `audio/mpeg` (Azure Speech neural voices: m = en-GB-RyanNeural
  "Michael", f = en-GB-SoniaNeural "Helen"; change in admin > Setup). Send the `x-jaemi-mock-pass` header. Cached in KV by
  SHA-256(provider + voice + rate + text). Caps count new audio only: `TTS_CHARS_PER_DAY` per free learner (3000), `TTS_CHARS_PER_DAY_PAID` per paying learner (3000 unless set), and
  `TTS_CHARS_PER_MONTH` overall (300000, well under Azure F0's free 500k a month; the whole SSML body is counted to be safe).
  Over a cap: 429 `tts_daily_limit` / `tts_monthly_limit`, and the page uses the device voice. Secret `AZURE_SPEECH_KEY`,
  var `AZURE_SPEECH_REGION` (uksouth).
- `POST /v1/mock/simli-session {voice}` → `{session_token, face, max_seconds}`. **Off** until the owner switches it on in
  admin > Setup (setting `simli_enabled`). Caps: `SIMLI_SESSIONS_PER_DAY` (2), `SIMLI_SESSIONS_PER_MONTH` (200),
  `SIMLI_MAX_SECONDS` (900). Secrets/vars: `SIMLI_API_KEY`, `SIMLI_FACE_M`, `SIMLI_FACE_F`. The key never reaches the browser.
- Never raise these caps without Jaemi's OK. Usage shows in admin > AI switch (providers google-tts and simli).
- **Early warnings:** when Google TTS (or Simli) passes 70% and again 80% of its monthly cap (`USAGE_ALERT_STEPS`), one alert per
  threshold per month goes to the "Send warnings to" address in admin > Setup (needs the Cloudflare `send_email` binding
  `REPORT_EMAIL` with that address verified in Email Routing) and to `REPORT_WEBHOOK_URL` if set. It is also in the audit log
  (`usage.alert`) and admin > Setup shows this month's use. The 900k-character hard stop is unchanged.

## Mock exam: status, start and abuse guard

The B1 page does this, in order:

1. `GET /v1/mock/status?course=b1` gives `{ai: "full"|"limited"|"simple", tts, resets_at, reason, tier, reports_left, turns_left, can_start, why_not, mocks_left_today, mocks_left_month, robot_check, turnstile_site_key}`. Show the learner what they will get before the mock starts. When `robot_check` is true, render the invisible Turnstile widget with `turnstile_site_key`.
2. `POST /v1/mock/start {course, turnstile}` counts one mock and gives back `{mock_pass, expires_at, mocks_left_today, mocks_left_month}`. Errors: `robot_check_needed` / `robot_check_failed` (403), `daily_limit` / `monthly_limit` / `ip_daily_limit` (429), `account_blocked` / `bot_blocked` (403).
3. Every `/v1/examiner/turn`, `/v1/examiner/report`, `/v1/mock/tts` and `/v1/mock/simli-session` call sends the header `x-jaemi-mock-pass: <mock_pass>`. The pass lasts 3 hours. Without it the answer is 403 `mock_pass_needed`.

Default limits (admin > Abuse guard, ledger setting `guard`):
- Free accounts: 3 mocks a month, 1 a day.
- Reviewers: an admin grant whose note contains "reviewer" makes `GET /v1/me` return `reviewer: true` and `flags: ["reviewer"]` while it lasts (course pages then show test tools, such as typed answers in the B1 mock).
- `POST /v1/mock/cancel` (with the mock pass): a mock that failed or was left at the start (no report, at most 3 answered examiner turns) is given back to the day and month counts (audit `mock.not_counted`); the pass ends either way. `GET /v1/mock/status` also returns `voice_chars_left` (the smaller of the learner's day and the site's month).
- Measured cost: every finished mock writes `mock.measured` to the audit log (AI cost from token counts, new voice characters); admin > APIs shows the month's average per mock.
- Paid accounts: 60 a month, 10 a day (with 400 AI turns and 12 AI reports a day). If admin > Abuse guard was ever saved, the saved numbers win: set them there too.
- Free mocks from one IP: 6 a day across all accounts. The IP is stored only as a salted hash.

Raising a limit, or switching the robot check off, needs the `confirm_raise_cap` tick.

The examiner's daily turn and report limits and the voice character caps still apply on top of these.

Alerts go through the usual warning channel:
- An account hits a limit 3 days in a row.
- One IP has more than 3 accounts in a day.
- Claude's free overflow cap reaches 70% or 80%.
- Gemma's daily estimate reaches 70% or 80%, or Gemma is used up.
- A learner gets the simple examiner, at most once a day.

The bot check refuses known AI crawler and script user agents on `/v1/mock/*`, `/v1/examiner/*` and `/v1/content/*`. Where Cloudflare Bot Management data exists, it also refuses verified bots and bot scores under 30. The public knowledge hub is not served by this Worker, so it is untouched.

Turnstile setup (Jaemi, in Cloudflare > Turnstile, widget mode "Invisible", hostname jaemispace.com):
- Put the site key, which is public, in `wrangler.jsonc` vars `TURNSTILE_SITE_KEY`.
- Paste the secret with `wrangler secret put TURNSTILE_SECRET_KEY`.
- Optional: set `TURNSTILE_HOSTNAMES` (e.g. `jaemispace.com`) to also check the hostname.
- Optional secret: `IP_HASH_SALT`.

Until the secret is set, mocks start without the robot check, but they are still counted and capped.

## Refunds and the 14-day cancellation right (UK)

For one-off courses (Jaemi's decision, 22 Dec 2026):
- Checkout refuses to start until `TERMS_URL` is set (error `terms_needed`), so no sale happens without the tick.
- One required tick at Stripe Checkout: the buyer agrees to the terms, asks for access to start straight away, and
  acknowledges losing the 14-day right to cancel once access starts (Consumer Contracts Regulations 2013, reg. 37).
  The same tick states Jaemi Space's own money-back promise and its conditions (below).
- Confirmation on a durable medium: Stripe emails a paid invoice whose description and footer repeat all of it, plus the
  Consumer Rights Act line for faulty content (`invoice_creation`; Stripe charges 0.4% per sale, capped at $2, so about
  8p on £19.99; `CONSENT_INVOICE=false` turns it off, but then the confirmation must be sent another way). Turn on
  Stripe > Settings > Customer emails > Successful payments.
- The ticked consent is kept with the order in the audit log (`order.consent`, version `c2-2026-12-promise5`).
- **Money-back promise** (voluntary): `REFUND_DAYS` days after purchase (`"5"`), only if the buyer has opened no more
  than `REFUND_MAX_LESSONS` paid lessons (`"2"`) and finished no more than `REFUND_MAX_MOCKS` full mock exams (`"0"`).
  `GET /v1/purchases` gives each purchase `refundable`, `refund_until`, `used {lessons, mocks}` and `refund_note`;
  `POST /v1/refund` refuses with `too_late` or `used` (logged as `refund.refused`). `REFUND_DAYS "0"` = no promise.
- Jaemi can still refund any order from admin > Orders (for example a faulty course), whatever the promise says.

What counts as used:
- **Paid lesson opened**: the course page calls `POST /v1/usage {course, lesson}` when a learner with paid access opens a
  paid lesson (not the free ones). Recorded once per lesson; ignored (`recorded: false`) without paid access.
- **Full mock**: recorded by the Worker when a paying learner's mock report is made (`/v1/examiner/report`). A mock
  ended early with no report doesn't count.
- Admin shows it: Customers > "What they've used", and each order's "Money-back promise" box (lessons, mocks, end date).

## Enrol: one flow for free (beta) and paid courses

On a course page: `JaemiPay.enrol('b1')` opens one sheet. It combines sign-up, sign-in and enrol or payment, with the fewest steps.

**Signed in:** one button.
- Free beta: `POST /v1/enrol` gives access straight away, with no card and no Stripe call at all, so no fee.
- Paid: the button goes to Stripe Checkout with the email filled in (Apple Pay / Google Pay). The learner comes back unlocked.

**Not signed in:**
- The learner ticks 18+/parent, with an optional unticked news box.
- **Continue with Google** creates or opens the Jaemi Member account and enrols in the same step.
- **Use email instead** goes to the Jaemi Member page. On the way back, the enrol finishes by itself.

**Ways out:** the quiet "Not now" link at the bottom is always visible. Esc, a tap outside and the Back button also close the sheet. Stripe's cancel returns to the same page and nothing is charged.

**API:**
- `GET /v1/offer/<course>` (no sign-in) returns `{course, name, mode: "free_beta"|"paid"|"closed", beta_until, product, price}`. No future price is shown during a free beta.
- `POST /v1/enrol {course, return, lang}` returns `{ok, entitled, mode, until?, already?}` or `{ok, entitled:false, mode:"paid", checkout_url}`. Errors: `verify_email`, `closed`, `no_offer`, `account_blocked`.
- `GET /v1/me` now also returns `beta: {b1: "<end date>"}`.

**Access and admin:**
- Free-beta access opens paid lessons until the end date. The AI examiner and the abuse guard still treat these learners as free.
- A beta learner can still buy the course.
- Admin > Products > Course offers sets each course to free beta (with an end date), paid (with its product) or closed. A free beta turns into paid by itself after the end date.
