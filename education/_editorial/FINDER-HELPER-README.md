# Grammar School Finder & Helper source

This upgrade adds a directory discovery layer to the bilingual Finder. There are 14 retained route examples and seven school-specific 2027 profiles. The Royal Latin profile is stored separately from the 14 legacy routes. Directory listing does not mean all 229 admissions policies have been checked.

## Directory and location scope

`finder-directory.json` is the current authoritative public-register snapshot:163England state-funded Open/Selective/Secondary schools in the documented categories,66Northern Ireland Grammar/Open records. Reconcile stable IDs, status and the source counters before refreshing it. Independent schools and partial selection are outside this filter; Wales and Scotland use their own admission routes. The data source agent's detailed source/licence notes must accompany the handoff.

`finder-areas.json` supplies2863GBdistrict reference points from the ONSNovember2026 postcode directory. The reference is an arithmetic mean of eligible active postcode-unit points, not an official geometric district centroid, individual home or catchment. The aggregates reconcile to1,748,497eligible activeGBpostcode points. No BT data is queried. Full GB postcodes now use the official ONS district-row lookup described below; no third-party geocoder is used. Northern Ireland coordinates remain null because the commercial postcode licence is unresolved. Name/nation search works for those records; distance-mode missing data is explicitly distinguished from no matches.

The UI's compact inlined snapshots come from these same source registries. The builder also writes two public static read-only snapshots:

- `/education/data/grammar-directory.v1.json`
- `/education/data/grammar-area-references.v1.json`

Both carry the same deterministic `revision` as `data-directory-revision` on each Finder root. These are build snapshots, not live government APIs. Rebuilding does not purge CDN caches. Updating the registry can propagate to both locales and the snapshots in one build; admission-policy interpretation still requires human review. The existing five-source watcher is not automatically expanded to cover these directory exports by this change.

## Files and build

`build_finder.py` imports `finder_upgrade.py`, which applies `finder-helper.css` and `finder-helper.js.template` before the existing generated-output hash is recorded. Existing base/last-output guards remain intact. Preserve any later publisher changes; do not modify a baseline hash just to silence a mismatch.

Run `python3 education/_editorial/build_finder.py`, then the existing release checks plus `node education/_editorial/test_finder_helper.cjs`. The Node fixtures exercise events/rendering and failure states with a minimal DOM adapter; they are not a browser, assistive-technology, physical-device or layout test. Browser responsive/keyboard/print checks are still required by the integrating owner before release.

The checked route examples are collapsed by default. A selected directory school opens its own Details/Admissions/Timetable/Checklist panel. The helper uses school-ID plus intake for checked policy matches; it does not copy a neighbouring school's dates. NIGrammar classification alone does not prove Year8/SEAGentry; later-entry colleges must not receive a generic Year8timetable. The separate legacy NI2027EAframework example remains available and clearly scoped.

Registry-reported HTTPschool URLs remain unchanged in the data snapshot. The public UI does not invent HTTPSreplacements: known checked HTTPS school links are reused; otherwise the official registry record is the explicit recovery route. Most NIofficial school URLs have been separately reconciled in the directory source, with any unresolved URL left null. A null or blocked destination is not inferred to be a closed school.

## Worksheets

Four HTMLrepresentations live under `/education/downloads/grammar-planning/`: blank/example in English and Hong Kong Traditional Chinese. They are `noindex,follow` printable/download representations, not four new indexable articles. They retain language, unique title/description, canonical, H1, labels, Open Graph and JSON-LD and remain in the all-HTMLfundamentals scan. The108indexable-page sitemap does not grow.

Blank worksheets have local textarea inputs but do not save or transmit entries. Browsers may restore form values. Print mirrors copy the entire current input into wrapping print-only text blocks on input and beforeprint, avoiding fixed-height textarea clipping. Browser print-to-PDF verification remains required. The worked example uses real datedDrChalloner2027facts with clearly fictional task status, no fabricated confirmation/reference and no applicant identifiers. CSVexports are optional and use the download attribute; they are not the primary worksheet experience.

## Acceptance and release

Keep ordinary meaningful link labels, requested `_blank` behaviour with safe rel, one compact article date and no public edit-history sections. Invalid text, missing directory data, unsupported/BTgeocoding, unknown-coordinate subsets, genuine no matches and Scotland/Wales routes are separate states. Distance is straight-line from a district reference, never driving time, eligibility, catchment, vacancies or an offer prediction. No forms, accounts, emails, applicants or third-party partners were contacted by this prototype.

## Publication transport and semantic revision

The GB area source and both public JSON snapshots use compact UTF-8 JSON so each file stays below the GitHub web editor’s1MB limit. JSON values are unchanged. The revision is computed from deterministic canonical pretty JSON (`ensure_ascii=False`, indent2, final newline), not the physical storage whitespace. This reconstructs the original frozen upstream source bytes and keeps revision081a1de35c5a1675 for this release. Original GB snapshot SHA256 remains35323e6c7edbc0dff5321df9c6c1726bfbda70245ad0842b975d83b6763029b9; the compact file has its own different manifest SHA256. Do not label the compact-file SHA as the original raw-source SHA. Original directory SHA remainsf54392c01fa1ef1070b19d6fa51571c9fce0c7a8ce54d1ee761bb17bd1a99e00. No original upstream files in the grammar_data evidence folder are modified.

Selected-school panel navigation focuses the heading with preventScroll, then scrolls that same heading into view with a dynamically measured sticky-header inset. Navigation is instant to avoid a smooth-scroll/focus race; no animation is used when reduced motion is requested. Both the card and heading also have CSS scroll-margin fallback. Actual browser geometry remains a release check.

## Royal Latin: seventh checked 2027 profile

The accepted source is `school-profiles/royal-latin-profile.v1.json` (SHA-256 `51eb614e6ee77a17f1d2965c3f886638770a75b39357fbbebf9515d624c0e60c`). `finder_upgrade.py` embeds it separately; `finder-royal-latin.js.template` renders its scoped actions. `finder-records.json` stays at 14 legacy routes. Checked-profile matching is by school ID and 2027 intake, not a generic Buckinghamshire route. No directory/API values or revision change.

Royal Latin has a year-group selector in each helper panel. Year 7 shows the limited 12-place 115–120 route with its categories, source/date conflicts, request-only 2027 SIF, correct home-authority/MK recovery, official practice/access links, fee uncertainty and next checkpoints. Year 8 uses Council late transfer and the post-qualification Induction Form returned directly to school before Council decision; Years 9–11 use the school-linked assessment, with 15 school days described only as notification of the test date. Joining before September 2027 requires the policy actually covering that date. Checklist ticks are isolated by school, intake and Royal Latin year-group route.

The 2028 Year 7 panel is policy/planning only, does not earn a checked-intake badge, and explains all-catchment/additional-verification SIF requirements. It retains the Council May–June window and holds the school PDF’s exact registration day and inconsistent sixth-form date. Other 2028 year groups stay unsupported. There is no fabricated SIF/evidence deadline, catchment verdict, late-test entitlement, vacancy or offer guarantee.

Run the existing helper suite and full release gates after regeneration. Parent browser checks must cover EN/HK school selection, year-group/intake switches, date/conflict readability, official-link destinations, keyboard/mobile flow and print layout. No applicant form or real child data is needed.


## Nearby-first search and official ONS postcode references

Nearby search opens with no school cards, a 5-mile radius and explicit postcode input. Radius choices are 1, 2, 3, 5, 10 and 20 miles. Comparisons use unrounded kilometres divided by exactly 1.609344. Initial results are the closest three mapped schools inside the chosen radius, ordered by distance and stable school ID. The reader can deliberately show another three inside that radius. A genuine empty mapped radius offers a separate button for the three closest outside it; those cards remain clearly outside-radius, not false matches. Name browsing is an explicit secondary mode. Missing source/reference/coordinate data and an unrecognised postcode are distinct states.

`finder-origin-contract.json` names the verified official ONS November 2026 ArcGIS table. Only the outward district enters the remote request. Full postcode matching happens locally after the complete district rows pass count reconciliation against `included_centroids`, bounded 1,000-row pagination, raw `pcds ASC` ordering, uniqueness, strict GB/country/active `doterm === null`, numeric coordinates and grid-quality checks. At most three pages are needed for the accepted snapshot (maximum district count 2,792). The count and all expected pages start concurrently in a bounded batch of at most four requests. Responses are validated in ordered-offset order, with exact expected page sizes. No location is used until every response passes. Fetch omits credentials and referrer, uses a 30-second whole-lookup abort (`ORIGIN_LOOKUP_TIMEOUT_MS`) and request-epoch guards. Public district rows are memoised only in memory. No entered full code goes into a URL, request, storage or log. It stays only in the form and transient matching state.

Full-code success retains its postcode-unit reference, source month and precision across radius, expand, intake and school filters. It is not a house coordinate or an official admissions distance. Grid 5 imputed and grid 6 sector-mean origins receive a lower-precision warning. New typing invalidates and aborts old results. Missing full codes in the snapshot are not declared nonexistent addresses. Lookup errors never silently downgrade to a district: a separate explicit button chooses the approximate district reference. BT is blocked before networking.

`finder-purpose-cards.json` retains the independently reviewed scoped 2027 Year 7 summaries for Royal Latin, AGS and Floyd, plus explicit unknown AHS policy status. These are not fixed nearest-three results: ranking still includes the entire filtered directory. School intake type comes from the actual registry `gender` field. Brief reviewed cards do not increase the seven full checked-profile count. Card and helper status distinguish a reviewed application/priority summary from a complete helper. Exact-address catchment and individual priority remain unknown. Official 2027 checker links and novice steps are supplied; no school catchment polygons are fetched, vendored or classified. The current 2027 checker must not be promoted as 2028 verification.

The original public MK8 response fixture is `finder-origin-mk8.fixture.json`. It has 505 observed records and omits `doterm` in its old field selection. Tests explicitly add null to model the new active-field response contract; this is fixture preparation, not a claim that the omitted field was observed. The source contract and visible attribution retain ONS/OGL, OS and Royal Mail provenance.

CI still runs `node education/_editorial/test_finder_helper.cjs`; that command now explicitly awaits `test_nearby_purpose.cjs` and `test_finder_origin.cjs`, using public/synthetic fixtures and no network. Source/runtime fixtures are not browser, mobile, keyboard, print or deployment certification.


The 30-second bound is based on the parent’s actual-source measurements: a valid district count response took 22.38 seconds and the matching 505-row response took 10.13 seconds. The former 15-second bound aborted a valid count. The strict count/page checks remain; bounded concurrent requests reduce additive latency. During loading, readers can explicitly switch to the fast local district reference. That button aborts the outstanding lookup, clears precise state and labels the approximation. No automatic fallback or precision promise is introduced.
