# Launching a course across the site

**Since 26 December 2026 there is one switch: `"live"` for the course in `_home/courses.json`**, with its address in `public_url`.
It puts the course on Education home (English and Chinese) and in its planet on the homepage. Everything below about
`live: true` in `launches.json` is the older plan; leave that flag false, because it still builds the old full homepage.

1. Set `"live": true` for the course in `_home/courses.json`, and `modified` for the two Education home pages in
   `education/_editorial/remaining-page-templates.json` to today.
2. Run the four builders in `education/_editorial/README.md`, then `python3 _home/build_home.py` and `python3 _home/qa_home.py`.
   Set `"selling": true` as well only once people can really buy it. A course can open free before that.
3. The built pages must never be edited directly. To undo, set `"live": false` and run the same steps.

Private test pages with every course: `python3 _home/build_planets_preview.py` (`/lab/home-planets/`).

## The older plan (steps 1 to 3 are replaced by the switch above; 4 to 7 still apply)

Words, pictures and addresses: `_home/launches.json`. Preview of everything before launch: `/lab/launch/`
(unlisted), rebuilt with `python3 _home/build_launch_preview.py`.

Only launch when the course is on its public address, sales are open and Jaemi has said yes.

1. **Course address**: set `url.en` and `url.zh` in `launches.json`, set `live: true` for that course only.
2. **Homepage**: `python3 _home/build_home.py && python3 _home/qa_home.py`. Puts the course in the panel, takes out what the page
   says twice, updates two answers, the footer link and Jamcat's reply. Also update the Education line for
   AI assistants in `build_home.py` (llms.txt), and the "how we make money" words on the About page.
3. **Education home, English and Chinese**: run `launches.education_page(html, "en"|"zh", ids)` on the saved page in
   `education/_editorial/remaining-page-templates.json`, then the four builders and their checks. The built pages must never be edited directly.
4. **Guides**: `launches.guide_page` adds the course card. The guides to use are listed under `guides` in `launches.json`.
   Apply it in the editorial sources, not in the built pages.
5. **Menus and footers on every course page**: `live: true` and the public address in `/assets/course-shell.js`.
6. **My courses**: `live: true` and the public address in `/member/courses.js`.
7. **Search**: add the course page to `education/sitemap.xml` and `education/llms.txt`.

## Homepage: what goes where

- **One promotion spot, nothing promoted twice** (Jaemi, 24 Dec 2026). The panel beside the headline is the only place that
  promotes anything: course, robot, course, each with its own named button. No second row, and nothing in the panel shows
  again further down (not on the planets, not in the questions).
- **Every idea is said once on a page.** Before adding words, read the page from top to bottom. On Education home the course
  cards are the promotion spot, so the banner is only a welcome and the Knowledge hub cards cover other subjects.
- The robot is one real robot sold in the visitor's own country (`robots` in `launches.json`), never a general deals card.
  UK and US prices come from the Robot Guide's daily check. Before adding a country, check the shop really delivers there.
  Unknown or other countries see no price.
- Links made for one market (UK, US, EU) are left out for visitors from another. The country comes from the device's time zone.
- Promotion only says "Try free". Which lessons are free, the price and how payment works belong on the course page.
- Education home speaks for every course: mission, membership and questions never describe just one of them.
- The mission line follows "Making the future fun". `mission` in `launches.json` changes it on the homepage and About page at launch.

Prices are never typed on these pages: the basket shows the current price and offer, so nothing goes out of date.

## Dates for everything we promote (31 Dec 2026)

Every advert, banner slide and featured film has either `from` and `until`, or a `review` date if it suits any time of year.
The build stops without them, and also when a seasonal item has no end date. Rules: `_home/dated.py`, words: `_home/seasonal.json`.
The daily check is `python3 .github/scripts/check_seasonal.py --live --pictures DIR`; look at the saved pictures too, because words
inside a picture are not read by the script. The newest YouTube films come from `https://api.jaemispace.com/v1/videos` by themselves.
