# jaemi.uk

Static site for jaemi.uk (Jaemi Space), served by GitHub Pages behind Cloudflare. Every push to `main` goes live.

- `/` home: Jaemi Space (three spaces: Watch & Enjoy, Learn & Try, Discover & Shop)
- `/robots/` Jaemi Robot Guide (built from the master copy in ~/Downloads/Jaemi_Robot_Guide on Kenny's Mac; rebuild with tools/build_deploy.js, do not edit here)
- `/games/XmasTnC/` Christmas giveaway rules
- `/xmas/` Jamcat's Christmas Jazz Card: one card page, personalised per friend (not linked, not indexed). Settings at the top of `xmas/xmas.js`
- `/xmas/studio/` private control panel for the cards, used at **card.jaemi.uk/studio/**: add friends, send by WhatsApp, LINE, WeChat or email, see who opened them (password protected; switch on with `workers/xmas-card/README.md`)
- `/bday/` Jamcat's Birthday Jazz Card: Jamcat brings a cake to the friend's city (Hong Kong, Taipei, Shanghai, Tokyo, Singapore, Sydney, London, Paris, New York or "anywhere"); blow the candles for confetti and a jazz "Happy Birthday". Personalised per friend at **card.jaemispace.com/b-xxxxxxxx** (not linked, not indexed). Settings at the top of `bday/bday.js`
- `/bday/studio/` private birthday control panel, used at **card.jaemispace.com/birthday/** (same password as the Christmas studio): birthdays coming up, send buttons, opened / blew the candles, yearly calendar reminders
- `/tylos-labour/` internal staff-hours tool (password protected, not linked); main address tylos-labour.jaemi.uk

## Home page files

- `index.html` page content
- `assets/space.css` styles (mobile first)
- `assets/space.js` robot behaviour (lift-off to the corner, chat), giveaway auto-close and the HubSpot hook. All settings sit in `JAEMI_SETTINGS` at the top.
- `workers/robot-chat/` optional AI brain for the robot chat (Cloudflare Worker, not deployed; see its README)
- `assets/fonts/` self-hosted Space Grotesk and JetBrains Mono (SIL Open Font License)
- `assets/site.css` older light style still used by the giveaway rules page

## Switching things on later

- **HubSpot sign-up:** create the form in HubSpot, then paste its form ID into `JAEMI_SETTINGS.hubspot.formId` at the top of `assets/space.js`. Until then the sign-up stays marked "Not connected" and no HubSpot code loads. Add the HubSpot tracking code only together with a cookie-consent banner.
- **Christmas card studio and open tracking:** follow `workers/xmas-card/README.md` (about 10 minutes in the Cloudflare dashboard). Songs live in `xmas/music/` (O Christmas Tree, The Christmas Jazzy, Silent Night, licensed from Envato for Jamie's Jazz Rooms); to add one, put the MP3 there and add a line to `songs` at the top of `xmas/xmas.js`.
- **Birthday songs:** `bday/music/` holds three original arrangements of "Happy Birthday to You" (the melody is public domain): jazz waltz, bossa nova, music box, made for this site. To add your own track, put the MP3 there and add a line to `songs` at the top of `bday/bday.js`.
- **Birthday gift film:** paste the Japan travel jazz video's YouTube ID into `film.videoId` at the top of `bday/bday.js`. Until then the TV opens the channel.
- **Robot chat AI:** deploy `workers/robot-chat`, then paste its address into `JAEMI_SETTINGS.chat.endpoint`. Until then the robot runs in basic mode on the visitor's device.
- **Clocked Out Cat:** add the channel link to `JAEMI_SETTINGS.links.cat`, and swap the "Coming soon" pill on its card in `index.html` for Watch/Subscribe buttons.
- **Shop and learning:** the rows marked "Coming soon" in Learn & Try and Discover & Shop are the public teasers; replace them when each part opens.
- **Status labels:** pills use `pill-live`, `pill-soon` or `pill-off`.
