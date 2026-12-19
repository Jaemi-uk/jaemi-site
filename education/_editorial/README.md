# Education editorial source and read-only API

This source preserves all 108 public Education URLs, builds two fully refreshed practical guides in both languages, applies exact corrections to 52 guide URLs and common navigation/contextual links to the rest. These are targeted corrections and additions, not a claim that every article is now a complete beginner tutorial. It does not yet manage every Education claim. The value registry has three verified claims covering four article URLs. Three additional policy-watch records identify affected BN(O), EUSS and England admissions pages; these watches request human review and do not render a new rule automatically. Do not describe it as a whole-site or government real-time API.

## Clara: ordinary update

1. Pull current `main`. Inspect the latest HTML and `build-manifest.json` before rebuilding. Never deploy a stale Downloads archive over the repository.
2. Open the actual primary source. Confirm jurisdiction, route, effective date/intake, exceptions and operative wording. A changed hash is a review request, not a new rule. Record the source and evidence privately.
3. Edit a claim once in `facts.json`: its value, exact quote, applicability and `verified_on`. An editor must confirm the fact before changing these fields. Do not change a number merely to silence the watcher. Update a source baseline only after reviewing the actual changed guidance.
4. Edit explanation/links/steps in `articles.json`, both locales. Use `{{wait}}`, `{{gpdays}}`, `{{refusal}}` rather than typing duplicate values. Set each substantively changed article's `modified` to its actual release date; do not bump article dates for a no-op rebuild or watcher run. `source_checked` means an actual editorial source review. Exact correction pages use their own `modified` in `corrections.json`; remaining-page metadata is in `remaining-page-templates.json`, and Finder uses `finder-release.json`. Date propagation is regression-tested.
5. Run:

```sh
python3 education/_editorial/build_articles.py
python3 education/_editorial/build_finder.py
python3 education/_editorial/build_corrections.py
python3 education/_editorial/build_remaining.py
node education/_editorial/test_member_return.cjs
python3 -m unittest discover -s education/_editorial -p 'test_*.py'
python3 education/_editorial/check_release.py
```

6. Inspect four output pages at 375/430/768/1280 widths and keyboard access. Follow real public action links; verify FAQ/schema, fact boxes and at-a-glance table agree. Do not submit applicants' data or create an account as an editorial test.
7. Review the exact Git diff, commit to current `main` only after gates pass, and verify the resulting live URLs, API JSON and cancel action. A local build or Git commit is not proof of successful deployment. Record the production commit, changed URLs, evidence, limitations and rollback commit in the handoff.

If the builder reports `Upstream changed`, stop and compare the publisher's new HTML with the saved template. Rebase the template and base hash only after preserving those changes. The previous output hash is an additional guard against overwriting later edits, including edits that retain the refresh marker.

## API contract

Production path once deployed: `https://jaemispace.com/education/data/facts.v1.json`.

This is a versioned, public, read-only JSON snapshot served by the existing static site. No key, account, new server, write endpoint or child data is involved. It includes claim ID/value/unit, jurisdiction, applicability, primary source, editorial verification date, review interval and affected article URLs. It must not be treated as personal eligibility advice. It has no live service-level guarantee. Same-origin callers work; cross-origin CORS support is not promised by this static-host implementation.

```js
const response = await fetch('/education/data/facts.v1.json', {cache: 'no-cache'});
if (!response.ok) throw new Error('Editorial data unavailable');
const snapshot = await response.json();
if (snapshot.schemaVersion !== '1.0') throw new Error('Unsupported schema');
const claim = snapshot.claims.find(c => c.id === 'wait');
// Render applicability and verification date beside a value, never the bare number alone.
```

The API `revision` must match `data-facts-revision` on the four regenerated guides. On production, verify both after deployment/CDN cache expiry; a shared build does not itself purge every cached location. Do not claim an immediate cache purge or that a stale response is current.

The build reads the same registry to render the body, key facts, table, FAQ and FAQ JSON-LD. The snapshot is generated at build time. Public pages remain usable without a browser API call. Add any new location to `claim_ids` and use a source token; add a propagation test. Migration of every mutable fact on all 108 pages must be explicit, with coverage recorded; it is not complete today.

## Daily source watch

`education-source-watch.yml` runs daily at 06:25 UTC and manually through GitHub Actions after it exists on the default branch. GitHub scheduling may be delayed or disabled. It reads five primary guidance URLs (UKVI setup, NHS GP registration, BN(O) operative rules, EUSS conversion and the England School Admissions Code publication page) and compares normalised main content against the approved fingerprint. It uploads a 14-day report and fails the run if review is needed. It has only `contents: read`; it cannot rewrite/publish policy, change dates, contact applicants or send email. No API secrets are required.

Statuses: `unchanged`, `source_changed_review_required`, `source_unavailable`; `overdue_claim_ids` is separate. A source outage must not be shown to readers as a changed law. A layout-only change can trigger review. Unchanged source text does not certify every interpretation. A human owner and backup must check failed runs; a 24-hour correction objective needs that rota and production verification and is not guaranteed by this schedule alone.

Local run:

```sh
python3 education/_editorial/watch_sources.py --output /tmp/education-source-watch-report.json
```

On this Mac, Python's bundled certificate store may be missing. Use the operating system trust store without disabling certificate verification:

```sh
SSL_CERT_FILE=/etc/ssl/cert.pem python3 education/_editorial/watch_sources.py --output /tmp/education-source-watch-report.json
```

An editor can refresh `source-baselines.json` only after reading and accepting the changed primary source; retain the previous fingerprint in Git. No automated baseline update command is supplied intentionally.

## Member cancel contract

`/member/return.js` connects one accessible secondary cancel link at the bottom of the authentication card in both login locales. There is no header cancel or outlined cancel CTA above the forms. Hong Kong copy is “取消，返上一頁”; English is “Cancel and go back”. Keep its 44px touch target and keyboard focus visible. `return` is the page the reader came from; `next` is the desired post-login destination. They are deliberately separate. Only same-site HTTPS targets (or the same local preview origin) are allowed. Auth-page loops and external targets fall back safely. A cancelled protected lesson returns to the public course plan rather than immediately prompting login again. Normal browser Back preserves the previous page when available; it does not promise universal quiz-state restoration after reload/locale changes. Static fallback links still work if JavaScript is unavailable.

Existing account creation, consent, Firebase and form submission flows were not end-to-end tested or submitted in this editorial task. The local preview expressly disables real sign-in.

## Public presentation — Kenny's correction, 19 December 2026

Keep links opening a new tab where requested, with noopener/noreferrer, but do not append English or Chinese new-tab announcements to visible link text. Articles show one compact Updated date, not a public change-history section or a list of edits. Full change details remain in private QA and Clara handoffs. The generated-page gate rejects the removed labels/history, and date propagation remains tested against source metadata. This overrides earlier presentation advice in the handoff.

## Homepage flow correction —19December2026

Keep the first banner about the learning platform, with direct courses/knowledge-hub entries. Do not regenerate the removed task-chooser/question block or standalone10/35/316course-facts banner. Main order is courses, knowledge hub, mission, named Life in the UK learning method, future-course vote, membership and FAQ. Course length/pacing belongs to its named course only. Platform copy must support global learning; actual country/route coverage stays explicit. OG/share descriptions match the platform description. Preserve natural Cantonese and English, and the requested new-tab root-home link. These source rules supersede the earlier task-chooser proposal; full detail remains in the private handoff.


## Explicit 32-topic expansion

Read `EXPANSION-SCHEMA.md`. The 32 accepted source topics are in `expansion/articles/`; real changing facts live once in `expansion/claims.json`, with scope, primary source and verification date. Body/lead/FAQ tokens use `{{claim:semantic.key}}`; FAQ schema renders from those same answers. Only the new 64 article pages use this registry. The existing facts.v1.json still has three claims; the existing daily watcher still covers its original five sources. No real-time government feed is claimed.

Edit both language values and actual evidence/date in the central registry, or edit the relevant original walkthrough source. Re-run the existing four builders in order; `build_remaining.py` invokes the expansion last and preserves the existing publisher hash guards. Never fix only generated HTML or bypass an Upstream changed stop. A new token must be listed in the topic's claim_ids. Importing an author packet with `python3 education/_editorial/expansion.py import packet.json` extracts its contributed facts to the canonical registry; conflicting definitions fail rather than overwrite.

Coverage is intentionally exact: the immutable 108 original Education URLs plus an explicit 64-new-URL plan produce 172 Education indexables /150 article pages /75 original intents. Four pre-existing member/privacy sitemap URLs also remain, so the XML contains176url rows. Finder is not an article intent. Category counts are10/10/10/10/15/10/10, derived from this registry. Count-only navigation corrections pass through original guarded builders without recertifying policy dates.

Run all existing node suites and Python unittest discovery, then `check_release.py` (which includes `check_expansion.py`). The latter checks real XML namespaces/alternate pairs, body wording/href identity, FAQ/claim/schema parity, member navigation retention, exact source scope, author/byline, localized jurisdictions, metadata, images, search and discoverability. Mutation tests intentionally corrupt temporary fixtures; they do not edit the candidate. Whole four-builder repeated output must remain byte-identical.

The neutral OG PNGs are committed static inputs. `expansion/create_og_assets.swift` is their original editable Mac-only generator; Linux CI does not invoke AppKit or need fonts. Do not reuse the legacy course-only og.png or theory illustration for unrelated guides.

The new 64 ordinary header/footer member links return to the current canonical article. Explicit named-course destinations stay with their course. Existing member/auth files, old article content, home and Finder logic are not rewritten. No forms or real submissions were introduced. The legacy author/feedback/claim-registry gaps are not represented as solved by this expansion.

`expansion/INDEXING-REQUESTS.json` begins pending and is not proof of any submission. Search Console, Bing and IndexNow actions require actual owner access and response evidence; the builder performs none and creates no new key. Record real receipts separately after the new URLs are live.
