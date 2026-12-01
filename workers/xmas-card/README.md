# Christmas card: switch on the private studio and open tracking

The card page at **jaemi.uk/xmas/** works on its own as a general "Merry Christmas" card.
This small Cloudflare Worker adds the private parts:

- each friend's own card (name, message, city, language) at `jaemi.uk/xmas/?for=<code>`
- quiet open tracking (opened, played music, saw the gift, tapped Spotify and so on)
- the private control panel at **jaemi.uk/xmas/studio/**

Friends' names and messages are kept in Cloudflare KV, never in this public GitHub repo.

## Switch it on in the Cloudflare dashboard (about 10 minutes, no terminal)

1. **Storage:** Cloudflare dashboard > *Storage & Databases* > *KV* > **Create namespace**. Name it `XMAS`.
2. **Worker:** *Workers & Pages* > **Create** > *Create Worker*. Name it `jaemi-xmas-card` and press *Deploy*.
   Then **Edit code**, delete what's there, paste everything from `src/index.js` in this folder, and press **Deploy**.
3. **Connect the storage:** open the Worker > *Settings* > *Bindings* > **Add** > *KV namespace*.
   Variable name `XMAS`, namespace `XMAS`. Save.
4. **Studio password:** *Settings* > *Variables and Secrets* > **Add** > type *Secret*.
   Name `STUDIO_PASSWORD`, value = a password only you know. Save.
5. **Put it on jaemi.uk:** *Settings* > *Domains & Routes* > **Add** > *Route*.
   Route `jaemi.uk/xmas*`, zone `jaemi.uk`. Save.
6. Open **jaemi.uk/xmas/studio/** and sign in with your password.

## Or with the terminal

```
cd workers/xmas-card
npx wrangler login
npx wrangler kv namespace create XMAS      # paste the id it prints into wrangler.jsonc
npx wrangler secret put STUDIO_PASSWORD     # type your password
npx wrangler deploy                         # also adds the jaemi.uk/xmas* route
```

## Good to know

- Only `jaemi.uk/xmas...` goes through this Worker. The rest of the site is untouched.
- The Cloudflare free plan is plenty: each opened card is one small write.
- Open counts can take up to a minute to show in the studio (KV is fast to read, slower to sync).
- If you ever change `src/index.js`, paste it into the Worker again and press Deploy.
