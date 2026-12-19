# Expansion contract

One topic object per JSON, a list, or `{articles:[...]}` in `expansion/articles/`. Example: `expansion/examples/topic.example.json` (schema illustration, deliberately not publishable content; replace the illustrative EN text in both locale fields).

Required topic keys: id, category, slug, intent, jurisdiction (array), goal, modified (ISO date), sources, claims, locales.en, locales.zh. Each locale: title, description, h1, lead, body_html, faqs:[{q,a}], related:[{path,label}]. Category uses an existing folder. Related paths are locale-neutral `topics/category/article/`, so the builder inserts `/education/` or `/education/zh/`.

Sources: `{id,title,url,authority,checked_on,locator}` for exact opened primary HTTPS pages. Claims: reusable semantic key -> `{value:{en,zh},source_id,jurisdiction:[...],applicability,verified_on}`. Token: `{{claim:semantic.key}}`. Claims merge centrally; conflicting values/scope fail. All repeated mutable dates/fees/thresholds use tokens, including lead/FAQ/schema. Values plain text.

Body: prerequisites, numbered real actions, branches, explicitly fictional example, completion checks and recovery. At least four H2s, a numbered list, five FAQs and three distinct teaching links. Fictional arithmetic inputs may be literal when labelled fictional. No scripts/forms/iframes/handlers, public history, visible new-tab announcements, child data, invented statistics or unsourced eligibility. EN and natural HK Cantonese have the same useful steps and factual scope. Title15–70, description50–170 characters.
