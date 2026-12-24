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

## Homepage: what goes where

- **Panel beside the headline = what to do now.** A few big messages that rotate: a course in its launch month, a seasonal
  offer, a new film. Each one leaves when its moment is over (`until` in `home.json`).
- **"New at Jaemi Space" row = the newest things from the whole site.** Always three cards, always mixed: the robot sits
  between the courses. The robot is one real robot sold in the visitor's own country (`robots` in `launches.json`), never a
  general deals card, and it never has its own slide in the panel as well. UK and US prices come from the Robot Guide's daily check.
  Before adding a country, check the shop really delivers there. Unknown or other countries see no price.
- Links made for one market (UK, US, EU) are left out for visitors from another. The country comes from the device's time zone.
- Promotion only says "Try free". Which lessons are free, the price and how payment works belong on the course page.
- Education home speaks for every course: mission, membership and questions never describe just one of them.
- The mission line follows "Making the future fun". `mission` in `launches.json` changes it on the homepage and About page at launch.

Prices are never typed on these pages: the basket shows the current price and offer, so nothing goes out of date.
