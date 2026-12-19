# Grammar directory data handoff — 19 December 2026

Prepared independently for the parallel Finder builder. No main checkout edits, publication, email, browser interaction, applicant data or account submissions.

## Implementable output

- `grammar-directory.v1.json` and `.csv`: **229 distinct official-register records:163 England +66 Northern Ireland**.
- `gb-district-references.v1.json`: **2,863 GB postcode-district reference points**, derived from1,748,497 eligible active postcode-unit centroids in ONS November2026. No BT data. No runtime geocoding API, key, fee or network query is needed by the Finder.
- `mk8-nearest-preview.json`: independent straight-line check, not journey time. MK8's reference is the mean of505 qualifying active postcode-unit centroids. Royal Latin13.0km, Aylesbury Grammar24.4km, Sir Henry Floyd24.5km, Aylesbury High24.6km. The user’s illustrative “three schools/30minutes” was not treated as fact.

These are directory and approximate proximity layers. **Zero whole-school/cohort admission-policy summaries were verified by this data task.** Existing14 route examples remain a separate curated layer. Current register coverage does not certify every physical address, capacity, place availability, postcode catchment or admission outcome.

## England source and inclusion

Source: https://get-information-schools.service.gov.uk/Downloads

Public daily download generated19December2026; original zip `gias-daily-20261219.zip`, entry `edubasealldata20261219.csv`, extracted `gias-establishments.csv` (52,659 rows across all types/statuses). Parse **Windows-1252 strictly**, not UTF8 with silent replacement. Current JSON/CSV output is UTF8.

Include exactly:

- EstablishmentStatus(name)=Open
- AdmissionsPolicy(name)=Selective
- PhaseOfEducation(name)=Secondary
- EstablishmentTypeGroup(name) in Academies, Local authority maintained schools

Result163uniqueURNs:143academyconverters,7community,6voluntary aided,6foundation,1voluntary controlled. Assertions reject duplicateURNs; closedpredecessors cannot enter. Do not filter Country(name):161included records areblank and2sayUK. GeographicLA/GSSinformation and state-secondary classification define this scope. The current filter yields163; no legalclassification was inferred from a schoolname.

Among all542 open/selective GIAS records,379 were excluded:284Independent schools and95Special schools. `gias-selective-open-excluded.csv` records these. Schools with partial selection outside the GIAS Selective state-secondary category are not silently labelled complete or imported as fully selective grammar schools. Their separate discovery/entry-route coverage remains future scope.

All163included records have a DfE-reported schoolwebsite, official GIASrecord, LA, postcode and easting/northing.128sourceURLs useHTTP; preserve the source and permit only safeHTTP/HTTPS links, or offer the officialrecord as fallback. Do not silently forceHTTPS for everyhost, and do not call a CLI403 or timeout a deadwebsite. General schoolwebsite availability was not exhaustively tested here.

Coordinates are transformed from GIAS EPSG27700 Easting/Northing to EPSG4326 by pyproj3.7.0. The selected non-ballpark OSGB36→WGS84 operation reports2m accuracy; the higher-accuracyOSTN15grid is not installed. This is sufficient for approximate discovery, not school-defined distance/catchment decisions. Transformation details are on each row. pyproj was installed **only** in `grammar_data/_python_packages` from PyPI, with no global environment change.

GIAS terms: https://get-information-schools.service.gov.uk/TermsofUse . Public-service footer exposes OGLv3; retain source/attribution and respect stated exceptions. No schoollogo, headteachername or personal record is included in the product manifest.

## Northern Ireland source, reconciliation and gaps

Source: https://apps.education-ni.gov.uk/appinstitutes/default.aspx

Read-only public Institution Search: instType4=Grammar, instStatus0=Open. Rendered counter66 equals66CSVexportrows; each has TypeGrammar, StatusOpen and noDateClosed. StableID is the actual Institution Reference Number. All66also match the Grammar records in the official2025/26 ReferenceData sheet, census10October2025, sourcefile updatedJuly2026:
https://www.education-ni.gov.uk/publications/school-enrolment-school-level-data-20252026

`ni-annual-reconciliation.json` records0missing/0newIDs. Annual pupil/available-place counts are not represented as current vacancies.

The raw DEexport does not contain schoolwebsite, coordinates, gender, ages or legal admissions authority. The current manifest preserves nulls for missing fields instead of inferring a website from an email or treating a districtcouncil as the admissionsauthority.

Website enrichment now supplies65/66schoolhomepages:

- Primary SEAGmemberlist: https://seagni.co.uk/about-us/member-schools .57exactsourceidentifierjoins plus3reviewed name/address/postcodecrosswalks =60Grammar-directoryschoolwebsites.
- Three SEAGcrestimagefilenames use different/staleIDs for ColeraineGrammar, Glenlola and VictoriaCollege. Current DEIDs are retained; matching evidence is recorded, not automatically rewritten.
- The other3SEAGmembers (Lagan, Slemish, StrangfordIntegrated) are outside this DEGrammar filter. **63SEAGmembers is not a Grammar-school denominator or a universal Year8 admission rule.** No logos are copied.
- Five further primaryschoolhomepages added for DominicanPortstewart, LoretoColeraine, LurganCollege, PortadownCollege and StPatricksArmagh. Three directCLIHTTP200; Lurgan timedout and StPatricks403 inCLI but their actual officialhomepage content/contactidentity was read with the publicwebsource. No claim of live form testing.
- **StRonan’s College542-0314 remains unresolved for schoolhomepage:** one primarydirectory lists a domain that didnotresolve; anotherdomain couldnotbeverified. Keep homepage null and use the exact official EA record https://www.eani.org.uk/parents/types-of-school/school-type/post-primary/st-ronans-college-lurgan .Do not fabricate a homepage.

LurganCollege and PortadownCollege have DicksonPlan/older-entry routes; do not force a genericYear8/SEAGtimeline onto them. More broadly DEGrammarclassification doesnot establish that everyplace is academicallyselected. Policy verification remains separate.

DE licensing: https://www.education-ni.gov.uk/articles/crown-copyright-education allows OGLreuse with exceptions, expressly excluding OSNImapping. Only minimal factualschooldestinations are taken from SEAG/officialschoolpages; no independentclaim that their entirecontent is OGL.

## Postcode method and licensing

Official ONS item: https://geoportal.statistics.gov.uk/datasets/bc14339a136b40c99684a9f9e19c019c/about . ArcGISitemmetadata identifies publisherONSGeography_data and ONSlicensing. Metadata and three paginated aggregate responses are retained.

Where: activepostcodes only, GBcountrycodesE92000001/W92000004/S92000003, validlat/lon and gridquality1–6. Group postcode by outwarddistrict and compute unweighted meanlat/lon. All2,863districtIDs unique,0BT, sumofdistrictcounts equals separatequerycount1,748,497. MK8 is independently checked against505rawunitrecords. These are **derived approximate district references**, not official polygoncentroids, exacthomes or safe journey estimates. Validpostcodeunits may be nonresidential; the reference is not population-weighted.

Required attribution retained in JSON:
Source: Office for National Statistics licensed under the Open Government Licence v.3.0
Contains OS data © Crown copyright and database right2026
Contains Royal Mail data © Royal Mail copyright and database right2026

https://www.ons.gov.uk/methodology/geography/licences expressly requires a separateLPSlicence for commercial use of BTpostcode data. No BTpostcodecoordinates were ingested or shipped. NI name/town/nation search and official EA recovery can work without asserting postcodeproximity. A missing license or unsupportedorigin must not turn into “no schools”.

## Rebuild and integration

Use only the two normalizeddatafiles in the UI; do not ship the full52,659-row source or Pythonpackages as public assets. The fullCSV contains fields unnecessary for the product.

From these exact stored snapshots:

1. `python3 build_manifest.py`
2. `python3 apply_reviewed_enrichment.py`
3. `python3 validate_manifest.py`

The curatedenrichment refuses changedsourcehashes or a changedrecordset. Review newexports/websiteidentity before updating the frozenenrichment. `build_gb_district_references.py` reconstructs the GBreferencefile from the officialhostedtable, with countreconciliation. Do not autoapprovechangedadmissionpolicies or bumpcontentchecked dates merely because a sourcefetch/buildsucceeds.

Directorynationvalues are `England` and `Northern Ireland`, notlowercasehelpercodes. Normalize the UI contract explicitly. Allcurrent JSONschoolpolicy_verified_cohorts areempty. Do not claim229completeadmissionguides. Wales and Scotland need their own officialschool/admissionroutes; no-grammar-match must not be displayed as “no schooloptions”. The WelshCode retains partialselection/sixthformexceptions; ScottishGrammar names do not proveEnglish-style11+selection.

Remaining missingfields:1schoolhomepage(StRonan),66NIcoordinatepairs,66NIlegaladmissionsauthorityfields and66NIgender/ageranges. No charges, paidAPIcredentials, pupil data, accounts or applicant submissions are involved.


## Compact publication representation

The original frozen GB reference snapshot in the independent data evidence has SHA25635323e6c7edbc0dff5321df9c6c1726bfbda70245ad0842b975d83b6763029b9. The website’s finder-areas.json is a compact JSON encoding of the same parsed value, not a new data extraction. Canonical pretty serialization reconstructs that original snapshot hash. Its physical compact-file SHA is recorded separately in CHANGED-FILES.json. This transport change adds no districts, changes no coordinates or licensing, and preserves the semantic release revision. Original data evidence is retained unchanged.
