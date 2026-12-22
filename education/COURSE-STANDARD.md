# Jaemi Education course standard (header, footer, branding)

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
4. **Language** (`.jx-lang`): one dropdown. A page may keep its own toggle button or button group with class `jx-lang`; the shell swaps it for the standard dropdown and drives it. Labels: `English`, `繁體·香港`, later `简体中文` and others.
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
