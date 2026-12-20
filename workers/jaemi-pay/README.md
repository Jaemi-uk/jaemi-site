# Jaemi Pay API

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

## Tests

`node --test test/api.test.mjs` runs the whole flow offline with a fake Stripe and fake sign-in tokens:
products, bundles, all-site pass, checkout, confirm, webhook signature, locked content, promo-code scopes,
grants by email, path and CORS checks.
