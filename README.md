# jaemi.uk

Static site for jaemi.uk (Jaemi Space), served by GitHub Pages behind Cloudflare. Every push to `main` goes live.

- `/` home: the Jaemi Space front door, plus `/about/`, `/contact/`, `/privacy/`, `/terms/` (built from `_home/`)
- `/robots/` Jaemi Robot Guide (built from the master copy in ~/Downloads/Jaemi_Robot_Guide on Kenny's Mac; rebuild with tools/build_deploy.js, do not edit here)
- `/games/XmasTnC/` Christmas giveaway rules (ended 10 Dec 2026; kept as a record, hidden from Google)
- `/xmas/` Jamcat's Christmas Jazz Card: one card page, personalised per friend (not linked, not indexed). Settings at the top of `xmas/xmas.js`
- `/xmas/studio/` private control panel for the cards, used at **card.jaemispace.com/christmas/**: add friends, send by WhatsApp, LINE, WeChat or email, see who opened them (password protected; switch on with `workers/xmas-card/README.md`)
- `/bday/` Jamcat's Birthday Jazz Card: Jamcat brings a cake to the friend's city (Hong Kong, Taipei, Shanghai, Tokyo, Singapore, Sydney, London, Paris, New York or "anywhere"); blow the candles for confetti and a jazz "Happy Birthday". Personalised per friend at **card.jaemispace.com/b-xxxxxxxx** (not linked, not indexed). Settings at the top of `bday/bday.js`
- `/bday/studio/` private birthday control panel, used at **card.jaemispace.com/birthday/** (same password as the Christmas studio): birthdays coming up, send buttons, opened / blew the candles, yearly calendar reminders
- `/tylos-labour/` internal staff-hours tool (password protected, not linked); main address tylos-labour.jaemi.uk

## Home page (jaemispace.com front door): owned by the Jaemi Space Hub agent

**Other agents: never edit `index.html`, `about/`, `contact/`, `privacy/`, `terms/`, `sitemap.xml`, `robots.txt`, `llms.txt`, `assets/home.*` or `_home/`.**
If your section needs something on the homepage, add a line to `_home/HOMEPAGE_REQUESTS.md` and the Hub agent will add it.

- `_home/home.json`: every homepage word, link, guide, FAQ, channel and date. Change things here only.
- `_home/build_home.py`: builds the five root pages, `sitemap.xml` (root pages, honest lastmod), `robots.txt` and `llms.txt`.
- `_home/qa_home.py`: the gates (Website Bible): title, description, one canonical on jaemispace.com, one H1, heading order, alt text, Open Graph, JSON-LD, labels, zero 404s, no typed prices, no old .uk address, no outdated words, seasons with no gap or overlap. Must print `HOME OK` before any deploy.
- `assets/home.css`, `assets/home.js`: style (same colours and type as the Robot Guide) and small helpers (date switching, click-to-play video, Top, contact form to HubSpot).
- Top promotions: `featured` in `home.json` (order = order shown). Each has dates and hides itself when it ends; the season slide follows `seasons`. Films play inside the slide.
- Seasons: `seasons` switch by date on their own (UK time). Add the next season two weeks ahead; the gate fails if the last one ends within 60 days or the top shows fewer than 2 promotions.
- Jaemi TV: each channel in `channels` plays its YouTube uploads playlist (`uploads`, newest first), so new films appear automatically. `videos` pins a featured film first, with dates.
- Jaemi Member: the top-right slot is reserved. Set `site.member.show` to true and `site.member.href` to the sign-in page to show it.
- Company details: fill `company.legal_name`, `company.number` and `company.office` once Jaemi Space Limited is registered; the footer and About page update on the next build.
- Only jaemispace.com is promoted. jaemi.uk still serves the files (the Cloudflare Worker shows them at jaemispace.com), so every page's canonical names jaemispace.com.

Update: `python3 _home/build_home.py && python3 _home/qa_home.py`, then commit only these files.

## Switching things on later

- **HubSpot sign-up:** create the form in HubSpot, then paste its form ID into `JAEMI_SETTINGS.hubspot.formId` at the top of `assets/space.js`. Until then the sign-up stays marked "Not connected" and no HubSpot code loads. Add the HubSpot tracking code only together with a cookie-consent banner.
- **Christmas card studio and open tracking:** follow `workers/xmas-card/README.md` (about 10 minutes in the Cloudflare dashboard). Songs live in `xmas/music/` (O Christmas Tree, The Christmas Jazzy, Silent Night, licensed from Envato for Jamie's Jazz Rooms); to add one, put the MP3 there and add a line to `songs` at the top of `xmas/xmas.js`.
- **Birthday songs:** `bday/music/` holds three original arrangements of "Happy Birthday to You" (the melody is public domain): jazz waltz, bossa nova, music box, made for this site. To add your own track, put the MP3 there and add a line to `songs` at the top of `bday/bday.js`.
- **Birthday gift film:** "Come to Japan With Me" (YouTube vuNu74EPEi0), set in `film` at the top of `bday/bday.js`.
- **Robot chat AI:** deploy `workers/robot-chat`, then paste its address into `JAEMI_SETTINGS.chat.endpoint`. Until then the robot runs in basic mode on the visitor's device.
- **Clocked Out Cat:** add the channel link to `JAEMI_SETTINGS.links.cat`, and swap the "Coming soon" pill on its card in `index.html` for Watch/Subscribe buttons.
- **Shop and learning:** the rows marked "Coming soon" in Learn & Try and Discover & Shop are the public teasers; replace them when each part opens.
- **Status labels:** pills use `pill-live`, `pill-soon` or `pill-off`.
