# Christmas card: switch on the private studio and open tracking

The card pages live in this repo under `/xmas/`. jaemi.uk itself is served straight from
GitHub Pages (not through Cloudflare's proxy), so the cards get their own address that
does go through Cloudflare: **card.jaemi.uk**. This small Worker runs there and adds:

- each friend's own card (name, message, city, language, song) at `card.jaemi.uk/<code>`
- quiet open tracking (opened, played music, saw the gift, tapped Spotify and so on)
- the private control panels at **card.jaemispace.com/christmas/** and **/birthday/** (old /studio/ still works)

It fetches the pages from jaemi.uk/xmas/, so the main website is never changed.

**jaemispace.com (from 4 December 2026).** The same Worker also shows the whole public
website at **jaemispace.com**, so visitors never see ".uk":

- every page is fetched live from jaemi.uk and "jaemi.uk" is swapped for "jaemispace.com"
  (links, text, scripts), so there is still only one website to update
- Tylos pages, `/workers/`, README and CNAME are blocked (404) on jaemispace.com
- the giveaway rules at `/games/XmasTnC/` are shown word-for-word, unchanged, because they are legal terms
- cards: **card.jaemispace.com/<code>**, studio: **card.jaemispace.com/christmas/**
  (the studio makes links for whichever address you open it on)
- Custom Domains on the Worker: `jaemispace.com`, `www.jaemispace.com`, `card.jaemispace.com`

**Birthday cards (from 8 December 2026).** The same Worker also runs the birthday cards:
pages under jaemi.uk/bday/, each friend's card at **card.jaemispace.com/b-xxxxxxxx**, and the
birthday panel at **card.jaemispace.com/birthday/** (same `STUDIO_PASSWORD`, same lock-outs).
Friends are kept in the same `XMAS` KV under `b:` keys. Nothing new to set up: just paste the
updated `src/index.js` into the Worker and press Deploy.

**Set up on 1 December 2026:** KV namespace `XMAS`, binding `XMAS`, secret `STUDIO_PASSWORD`,
Custom Domain `card.jaemi.uk`.

Friends' names and messages are kept in Cloudflare KV, never in this public GitHub repo.

## Switch it on in the Cloudflare dashboard (about 10 minutes, no terminal)

1. **Storage:** Cloudflare dashboard > *Storage & Databases* > *KV* > **Create namespace**. Name it `XMAS`.
2. **Worker:** *Workers & Pages* > **Create** > *Create Worker*. Name it `jaemi-xmas-card` and press *Deploy*.
   Then **Edit code**, delete what's there, paste everything from `src/index.js` in this folder, and press **Deploy**.
3. **Connect the storage:** open the Worker > *Settings* > *Bindings* > **Add** > *KV namespace*.
   Variable name `XMAS`, namespace `XMAS`. Save.
4. **Studio password:** *Settings* > *Variables and Secrets* > **Add** > type *Secret*.
   Name `STUDIO_PASSWORD`, value = a password only you know. Save.
5. **Give it its address:** the Worker > *Domains* > **Add Domain**. Type `card.jaemi.uk`. Save.
6. Open **card.jaemispace.com/christmas/** and sign in with your password.

## Or with the terminal

```
cd workers/xmas-card
npx wrangler login
npx wrangler kv namespace create XMAS      # paste the id it prints into wrangler.jsonc
npx wrangler secret put STUDIO_PASSWORD     # type your password
npx wrangler deploy                         # also adds card.jaemi.uk
```

## Good to know

- Only card.jaemi.uk goes through this Worker. The rest of the site is untouched.
- The Cloudflare free plan is plenty: each opened card is one small write.
- Open counts can take up to a minute to show in the studio (KV is fast to read, slower to sync).
- If you ever change `src/index.js`, paste it into the Worker again and press Deploy.
