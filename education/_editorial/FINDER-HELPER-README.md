# Grammar School Finder & Helper source

This upgrade adds a directory discovery layer to the existing bilingual Finder, retaining14checked route examples and six school-specific2027profiles separately. It does not turn229directory records into229verified admission policies.

## Directory and location scope

`finder-directory.json` is the current authoritative public-register snapshot:163England state-funded Open/Selective/Secondary schools in the documented categories,66Northern Ireland Grammar/Open records. Reconcile stable IDs, status and the source counters before refreshing it. Independent schools and partial selection are outside this filter; Wales and Scotland use their own admission routes. The data source agent's detailed source/licence notes must accompany the handoff.

`finder-areas.json` supplies2863GBdistrict reference points from the ONSNovember2026 postcode directory. The reference is an arithmetic mean of eligible active postcode-unit points, not an official geometric district centroid, individual home or catchment. The aggregates reconcile to1,748,497eligible activeGBpostcode points. NoBTdata or runtime geocoding API is used. Northern Ireland coordinates remain null because the commercial postcode licence is unresolved. Name/nation search works for those records; distance-mode missing data is explicitly distinguished from no matches.

The UI's compact inlined snapshots come from these same source registries. The builder also writes two public static read-only snapshots:

- `/education/data/grammar-directory.v1.json`
- `/education/data/grammar-area-references.v1.json`

Both carry the same deterministic `revision` as `data-directory-revision` on each Finder root. These are build snapshots, not live government APIs. Rebuilding does not purge CDN caches. Updating the registry can propagate to both locales and the snapshots in one build; admission-policy interpretation still requires human review. The existing five-source watcher is not automatically expanded to cover these directory exports by this change.

## Files and build

`build_finder.py` imports `finder_upgrade.py`, which applies `finder-helper.css` and `finder-helper.js.template` before the existing generated-output hash is recorded. Existing base/last-output guards remain intact. Preserve any later publisher changes; do not modify a baseline hash just to silence a mismatch.

Run `python3 education/_editorial/build_finder.py`, then the existing release checks plus `node education/_editorial/test_finder_helper.cjs`. The Node fixtures exercise events/rendering and failure states with a minimal DOM adapter; they are not a browser, assistive-technology, physical-device or layout test. Browser responsive/keyboard/print checks are still required by the integrating owner before release.

The checked route examples are collapsed by default. A selected directory school opens its own Details/Admissions/Timetable/Checklist panel. The helper uses school-ID plus intake for checked policy matches; it does not copy a neighbouring school's dates. NIGrammar classification alone does not prove Year8/SEAGentry; later-entry colleges must not receive a generic Year8timetable. The separate legacy NI2027EAframework example remains available and clearly scoped.

Registry-reported HTTPschool URLs remain unchanged in the data snapshot. The public UI does not invent HTTPSreplacements: known six checked HTTPSschool links are reused; otherwise the official registry record is the explicit recovery route. Most NIofficial school URLs have been separately reconciled in the directory source, with any unresolved URL left null. A null or blocked destination is not inferred to be a closed school.

## Worksheets

Four HTMLrepresentations live under `/education/downloads/grammar-planning/`: blank/example in English and Hong Kong Traditional Chinese. They are `noindex,follow` printable/download representations, not four new indexable articles. They retain language, unique title/description, canonical, H1, labels, Open Graph and JSON-LD and remain in the all-HTMLfundamentals scan. The108indexable-page sitemap does not grow.

Blank worksheets have local textarea inputs but do not save or transmit entries. Browsers may restore form values. Print mirrors copy the entire current input into wrapping print-only text blocks on input and beforeprint, avoiding fixed-height textarea clipping. Browser print-to-PDF verification remains required. The worked example uses real datedDrChalloner2027facts with clearly fictional task status, no fabricated confirmation/reference and no applicant identifiers. CSVexports are optional and use the download attribute; they are not the primary worksheet experience.

## Acceptance and release

Keep ordinary meaningful link labels, requested `_blank` behaviour with safe rel, one compact article date and no public edit-history sections. Invalid text, missing directory data, unsupported/BTgeocoding, unknown-coordinate subsets, genuine no matches and Scotland/Wales routes are separate states. Distance is straight-line from a district reference, never driving time, eligibility, catchment, vacancies or an offer prediction. No forms, accounts, emails, applicants or third-party partners were contacted by this prototype.

## Publication transport and semantic revision

The GB area source and both public JSON snapshots use compact UTF-8 JSON so each file stays below the GitHub web editor’s1MB limit. JSON values are unchanged. The revision is computed from deterministic canonical pretty JSON (`ensure_ascii=False`, indent2, final newline), not the physical storage whitespace. This reconstructs the original frozen upstream source bytes and keeps revision081a1de35c5a1675 for this release. Original GB snapshot SHA256 remains35323e6c7edbc0dff5321df9c6c1726bfbda70245ad0842b975d83b6763029b9; the compact file has its own different manifest SHA256. Do not label the compact-file SHA as the original raw-source SHA. Original directory SHA remainsf54392c01fa1ef1070b19d6fa51571c9fce0c7a8ce54d1ee761bb17bd1a99e00. No original upstream files in the grammar_data evidence folder are modified.

Selected-school panel navigation focuses the heading with preventScroll, then scrolls that same heading into view with a dynamically measured sticky-header inset. Navigation is instant to avoid a smooth-scroll/focus race; no animation is used when reduced motion is requested. Both the card and heading also have CSS scroll-margin fallback. Actual browser geometry remains a release check.

## Full postcode entry — client-side district approximation

Readers can enter a UK-format full postcode or an outward postcode district, in either case and with or without spaces. The component extracts the outward district locally. After accepting a full-format postcode it immediately replaces the input with that district; it never puts the full postcode in a URL, analytics/log call, localStorage, geocoding request or school-directions URL. No address/geocoding endpoint is added. Only school-checklist ticks use localStorage. Browser-managed typing/history behaviour is outside the site’s control; the component itself does not persist the full input.

Format acceptance does not establish that an individual postcode is allocated or corresponds to a reader’s home. Distance remains from the approximate district reference. A visible EN/ZH notice states “Using the MK8 district reference, not your home” (with the chosen district). Syntax-invalid input, incomplete full input, accepted-format unknown district, unavailable district data and BT licensing-unavailable remain distinct. GIR 0AA is recognised as exceptional syntax and falls back as an unavailable GIR reference because this snapshot contains no GIR district point. BT full postcodes are reduced to BT district and retain the unavailable/licensing branch.

Primary format references: GOV.UK Design System address guidance accepts case/spacing variations (https://design-system.service.gov.uk/patterns/addresses/); government CJS Data Standards Catalogue v6, postcode section, documents the six outward/inward shapes, letter constraints and GIR exception (https://assets.publishing.service.gov.uk/media/5e3853baed915d095784f4e4/cjs-data-standards-catalogue-6.pdf). This is format checking, not a Royal Mail address validation service.
