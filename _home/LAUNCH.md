# Launching a course across the site

Words, pictures and addresses: `_home/launches.json`. Preview of everything before launch: `/lab/launch/`
(unlisted), rebuilt with `python3 _home/build_launch_preview.py`.

Only launch when the course is on its public address, sales are open and Jaemi has said yes.

1. **Course address**: set `url.en` and `url.zh` in `launches.json`, set `live: true` for that course only.
2. **Homepage**: `python3 _home/build_home.py && python3 _home/qa_home.py`. Adds the banner slide, the "New at Jaemi Space"
   card, the Education planet links, two answers, the footer link and Jamcat's reply. Also update the Education line for
   AI assistants in `build_home.py` (llms.txt), and the "how we make money" words on the About page.
3. **Education home, English and Chinese**: run `launches.education_page(html, "en"|"zh", ids)` on the saved page in
   `education/_editorial/remaining-page-templates.json`, then the four builders and their checks. The built pages must never be edited directly.
4. **Guides**: `launches.guide_page` adds the course card. The guides to use are listed under `guides` in `launches.json`.
   Apply it in the editorial sources, not in the built pages.
5. **Menus and footers on every course page**: `live: true` and the public address in `/assets/course-shell.js`.
6. **My courses**: `live: true` and the public address in `/member/courses.js`.
7. **Search**: add the course page to `education/sitemap.xml` and `education/llms.txt`.

Prices are never typed on these pages: the basket shows the current price and offer, so nothing goes out of date.
