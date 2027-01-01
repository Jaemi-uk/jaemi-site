# Jaemi Education course standard (header, footer, branding, class layout, how we talk to learners)

Every course page (Life in the UK, B1/B2 speaking, driving theory and every future course, public or `/lab/` test page) uses **one shared shell**. Learners should feel they are in the same school whichever course they open, and should always be one tap away from the other courses. That cross-course discovery is how we keep people on the site.

Decided by Jaemi, 21 Dec 2026: "all classes align the top and the footer… must have the consistent MD and format and branding." This file is the rule. The check `.github/scripts/check_course_shell.py` fails any PR that drifts from it.

## 1. Files (shared, never copied into a page)

| File | What it does |
|---|---|
| `/assets/course-shell.css` | Header, menu, footer and back-to-top look (colours, sizes, mobile rules) |
| `/assets/course-shell.js` | Course list, cross-course menu, standard language dropdown, footer, back-to-top, fixed-bottom-bar handling |
| `/member/account.js` | Log in / avatar / Log out in `#acct` (one Jaemi Member account for all sites) |

Include in `<head>` (the `?v=` is the first 8 hex digits of md5(css + js); bump it on every change):

```html
<link rel="stylesheet" href="/assets/course-shell.css?v=XXXXXXXX">
<script src="/assets/course-shell.js?v=XXXXXXXX" defer></script>
```

And before `</body>`: `window.JFB` (Firebase config), `window.JACCT` (`lang`, `member`, `courses`, `privacy`) and `<script type="module" src="/member/account.js?v=…"></script>`.

**Life in the UK pages are generated.** Their HTML comes from `education/_editorial/remaining-page-templates.json`. When the `?v=` or header changes, edit the template there and run the four editorial builders (`education/_editorial/README.md`). Never edit `education/life-in-the-uk/index.html` directly: the Education release gates will stop with "Upstream changed".

**Never restyle the shell classes inside a page.** To change the look, change `course-shell.css` once and every course moves together.

## 2. Header (required markup)

```html
<header class="top jx-top" data-course="COURSE_ID" data-home="#home">
 <div class="wrap jx-bar">
  <a class="logo jx-logo" href="/education/" aria-label="Jaemi Education">
   <svg aria-hidden="true"><use href="#jamcat"/></svg>
   <span class="wm"><b>Jaemi</b><i>Education</i></span>
   <span class="beta" title="Beta">BETA</span>
  </a>
  <span class="jx-course"><span class="sep" aria-hidden="true">/</span><a href="#home">Course short name</a></span>
  <span class="jx-tools">
   <a id="exitb" class="jx-exit" href="#home" hidden>✕ Exit</a>   <!-- shown only inside a lesson / mock -->
   <select id="lang" class="jx-lang" aria-label="Language">…</select>
   <span id="acct"></span>                                         <!-- account.js fills Log in / avatar -->
  </span>
 </div>
</header>
```

Left to right, always in this order:

1. **Jamcat + "Jaemi Education" + BETA**: links to the Education home (`/education/` or `/education/zh/`). The wordmark hides below 700px, BETA below 380px.
2. **Course pill**: the course short name from the course list (section 5). Tapping it goes to the course home. It is hidden on phones while Exit is showing.
3. **Exit** (`.jx-exit`): only inside a lesson, drill or mock, never on the course home. It goes to the course home. If leaving loses work (e.g. a mock), the page asks first.
4. **Language** (`.jx-lang`): one dropdown. It is **always in the top bar, on every screen and at every width** (Jaemi, 1 Jan 2027: "why take out language on global bar"). Never move it into ☰. A page may keep its own toggle button or button group with class `jx-lang`; the shell swaps it for the standard dropdown and drives it. Labels: `English`, `繁體·香港`, later `简体中文` and others.
5. **☰ Menu**: added by the shell. It lists Course home, all courses, Knowledge hub, Education home and Jaemi Space home. A page with its own `#menu` (e.g. the Life in the UK lesson list) gets the same cross-course section appended.
6. **Log in / avatar** (`#acct`): handled by account.js. Never build another login.

Header colours: background `#0B0F17`, line `#25324A`, pills `#121A28` with border `#43556D`, mint `#5BE49B`, text `#EEF3FA`. It is sticky and about 58–61px tall. An optional second row (e.g. a breadcrumb `nav.bc`) may sit under it.

## 3. Footer

The shell adds `<footer class="jx-foot">`. Pages must **not** add their own footer. The footer contains:

- An about blurb with the beta disclaimer and "Report an error".
- Courses (live courses; `/lab/` courses only on `/lab/` pages) and Knowledge hub.
- Your account: Join free, Log in, My account, Privacy, Terms.
- Jaemi Space: home, Robot Guide, YouTube @MinoAINews, @ClockedOutCats, Jamie's Jazz Rooms.

It follows `<html lang>` (zh-… = Chinese, otherwise English) and re-renders when the page switches language.

## 4. Back-to-top and fixed bottom bar

- There is one back-to-top button: round, navy `#0B0F17`, 2px mint border, "↑", `aria-label="Back to top"`, bottom-right. It appears after 300px of scrolling. account.js's `.ac-top` or the shell's `.jx-totop` provides it; a page's own `#totop` is tolerated but must look the same.
- A fixed bottom action bar ("footer menu" in lessons, which Jaemi likes) must have `id="dock"` or class `jx-dock`. The shell then lifts back-to-top and the footer above it automatically (`--jx-dock-h`).

## 5. Course list (one place)

`COURSES` at the top of `/assets/course-shell.js`: `id`, English/Chinese name, short name, URLs, `live`.

- `live:false` = test/UAT course. It is listed only on `/lab/` pages and **never** on public pages (rule: nothing unfinished in public).
- Launching a course = move it to its public URL and set `live:true` there. Every course's menu and footer pick it up at once.

Current ids: `lituk`, `b1`, `driving`. Add new courses here first, then use `data-course="<id>"` in the header.

## 6. Branding

- **Name**: "Jaemi Education" (not "Jaemi Space Education"). Jamcat is the guide and narrator.
- **Fonts**: Poppins 800 for the wordmark; Inter (Latin) with PingFang HK / Noto Sans HK (Chinese) for UI. The shell loads Poppins + Inter if the page doesn't.
- **Page body**: white background (`#FFFFFF`), ink `#0B1A4A`, lines `#DCE3F2`, primary action navy `#0A1230` or mint `#0B8F79`.
- **Buttons**: rounded pill (999px) for header controls; tap targets at least 40px (44px preferred).
- **Language**: every public page in English and 繁體·香港; English copy is neutral for everyone (never "in Cantonese" for the English audience).
- **Never** show "coming soon", prices that aren't real, or internal strategy on public pages.

## 7. Screens

Every course page must fit 360, 390, 820, 1366 and 1920px wide with no sideways scrolling. The `screens` CI job (`check_responsive.cjs`) checks this on every PR, and `check_course_shell.py` checks the shell markup.

## 8. Checklist for a new course page

- [ ] `<head>` includes course-shell.css + .js (current `?v=`).
- [ ] Header markup as in section 2, with `data-course` set and the course added to `COURSES`.
- [ ] `#acct` + account.js + `JFB` / `JACCT`.
- [ ] Exit shown only inside lessons / mocks.
- [ ] No page-made `<footer>`, no restyled header.
- [ ] Fixed bottom bar uses `#dock` or `.jx-dock`.
- [ ] `python3 .github/scripts/check_course_shell.py` passes; screens pass at all widths.
- [ ] Readable without JavaScript: the course home has plain HTML text (title, intro and a short summary of every lesson) so search engines and AI crawlers, which do not run scripts, can read it. `python3 .github/scripts/check_course_text.py .` must pass (about 300 words, or the Chinese equivalent). Test pages marked noindex only warn; they fail as soon as noindex is removed. Life in the UK's `#lsum` section is the model.

## 9. Phone header, menu and class layout (every Education page)

Decided by Jaemi, 1 Jan 2027 (phone screenshots, "if you have a huge menu, why put everything on the header bar", "design not consistent", "why take out language"). It applies to every course screen (course home, lesson, quiz, mock, results) **and** to the Education home, Knowledge hub, every guide and the readable lesson pages. Build from what already works; don't redesign.

**Top bar on phones (≤640px), left to right:** cat logo (to the Education home) · space · compact language button (🌐 繁 / 🌐 EN, opens the full names, room for more languages) · round account picture, or a round sign-in icon when signed out · ☰. Nothing else: no BETA, no course-name button, no name next to the picture. Every control is at least 44×44px. It must fit 320px signed in with a long name.

**Top bar on tablets and computers (>640px):** logo, wordmark and BETA; the course pill or site links; full language control; ☰; account. Language and ☰ are visible at every width between phone and desktop (narrow windows too).

**☰ menu, same order everywhere:** This course (course plan, lessons) · Your account (Log in / Join free, or My courses and progress / My account / Log out) · Jaemi Education courses · Knowledge hub · Grammar School Helper · Jaemi Education home · Jaemi Space home. Language is **not** in ☰ (it is in the bar). The menu opens below the bar, never under it, and scrolls inside itself.

**Breadcrumb (phones):** `Education › Course › Lesson N` under the bar. Education and the course name are real links with 44px tap areas. A second "back to course plan" button is not shown on phones when the breadcrumb is there.

**Switching language** keeps the learner on the same page at the same place (lesson, section, scroll) and keeps progress and answers. In a running mock, switching must not end or reset the attempt (ask first, or switch after the mock). If a page has no other-language version, tell the Website thread rather than hiding the control.

**Leaving a timed mock** from ☰ or the logo asks for confirmation first.

**Lesson screen, top to bottom:** breadcrumb · lesson title (+ English subtitle on Chinese pages) and minutes · section jump links (Story, Hooks, Key words, Quiz) · story (play-whole-story button, then parts each with its own play buttons) · exam extras · memory hooks (play hooks) · trap alert · key words · quiz (one question per card, options 44px+, instant explanation) · finish and review · previous / next lesson. Section jumps land below the sticky header (scroll margin).

**Sound:** every sound button shows what it plays (▶ Play / 🔊 English), starts on the tap (no long silent wait), and gives a clear way forward if sound fails (never a silent dead button). Remind iPhone users to turn their sound on. A recording that is out of date is not played: its button is removed and it is skipped in "play all"; the text stays correct.

**Bottom player:** floats above the browser's own bar (safe-area inset) and the page has enough bottom space that no button or section ends up hidden behind it. Player buttons are at least 40px on phones.

**Results:** score, pass/fail in plain words, what to practise, retry, next lesson.

**Checks:** `python3 .github/scripts/check_learner_pages.py` (no change notes; language control and shared menu on every Education page) and `node .github/scripts/check_tap_nav.cjs .` (taps ☰, the language control and a lesson at 320, 390, 700 and 1366px and fails on any dead control) run in CI with `check_course_shell.py` and `check_responsive.cjs`.

## 10. How we talk to learners (every course, article and message)

Jaemi, 1 Jan 2027, after correction boxes appeared in Life in the UK lessons. This applies to us and to everyone who reviews or writes for us (also sent to Jamie).

1. **Write for the customer, not for us.** Ask first: does this help the learner right now? If not, it stays off the page.
2. **Teach the correct content.** Don't explain what used to be there, what we changed or who checked it.
3. **No change logs, correction notes, "outdated" warnings or "checked" dates on a course.** One small "Updated <Month Year>" line on the course home is enough. Articles show only their updated date.
4. **If the test answer differs from today's fact**, use one short line in that question's explanation: "For the test, answer X."
5. **Plain, short, friendly words**, no technical or internal terms. If something goes wrong, say what the learner can do next, and never make them feel it's their fault.
6. **Keep review findings, sources and version history in our own emails and records** (the repo, project files), never on the page.
7. **Any new notice, label or box on a customer's screen** needs a picture shown to Jaemi and a yes before it goes live.

Reviews (e.g. Jamie's fact checks) are welcome. Before anyone builds one, check that it makes sense for a learner, and keep "what the learner should see" separate from "notes for us". Anything that would add a notice, label or block to a learner screen goes to the coordinator first.
