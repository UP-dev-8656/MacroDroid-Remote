# MacroDroid Remote

A local-first Progressive Web App for triggering [MacroDroid](https://www.macrodroid.com/) webhooks
from your phone, tablet, or desktop. There is no backend, no database, and no account —
every trigger you add lives only in your browser's `localStorage`.

## Files

```
index.html          Markup for every screen (welcome, home, triggers, history, settings)
style.css            All styling — glassmorphism theme, dark/light mode, terminal look
script.js            App logic: triggers, quick commands, terminal, history, settings, PIN lock
manifest.json         PWA manifest (name, icons, colors)
service-worker.js     Offline caching of the app shell
icons/                Generated app icons (192, 512, maskable 512)
```

## Running it

**Quickest way:** open `index.html` directly in a browser. Everything works immediately —
adding triggers, sending commands, the terminal, history, and settings.

**For full PWA install + offline support:** the service worker requires the app to be
served over `http://` or `https://` (browsers block service workers on `file://`).
Any static file server works, for example:

```bash
npx serve .
# or
python3 -m http.server 8080
```

Then open the printed local address and, on mobile, use "Add to Home Screen" / the
browser's install prompt.

## How it works

1. Open **Triggers** and add one or more MacroDroid webhook triggers (a name + the
   webhook URL MacroDroid gives you for that trigger).
2. Pick a trigger from the top bar.
3. Tap a **Quick Command** button, or type a command into the **Terminal** and press Enter.
4. The app sends `GET <your-webhook-url>?web_hook_value=<command>` using
   `fetch(url, { mode: "no-cors" })` — nothing is proxied through any server of ours.

Because requests are sent `no-cors`, the browser can't read MacroDroid's response body,
which is normal for this kind of one-way webhook call — MacroDroid still receives and
acts on the request. The terminal shows "Sent" once the request has gone out, and
records everything in **History**.

## Data & privacy

- Triggers, quick command buttons, terminal history, command history, settings, and your
  optional PIN are all stored in `localStorage` on your device only.
- Nothing is ever uploaded anywhere. Use **Settings → Backup Settings** or
  **Triggers → Export JSON** to save copies elsewhere.
- **Settings → Reset App** permanently erases everything stored by the app on this device.

## Customizing

- **Quick Commands:** tap **Edit** on the Home screen to reorder (drag on desktop),
  edit, or delete buttons; tap **+ Add Button** for a new one.
- **Appearance:** Settings lets you switch dark/light mode, pick an accent color,
  resize terminal text, and adjust animation speed.
- **App Lock:** turn on a 4-digit PIN with an optional auto-lock timeout for when the
  device is left idle.
