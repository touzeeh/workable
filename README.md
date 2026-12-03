# Workable Tap Log

A tiny installable phone app that turns each press into a new commit in [`touzeeh/workable`](https://github.com/touzeeh/workable).

The app in `site/` is a static GitHub Pages site. A Cloudflare Worker keeps the GitHub token private and creates one public JSON record per press at `taps/YYYY/MM/DD/<id>.json`. Each record gets a fresh UUID, timestamp, and commit. The tap key is set separately on the Worker and in the browser settings; it is never stored in this repository.

## Setup

### 1. Enable GitHub Pages

In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. The included workflow deploys the contents of `site/` when the app files change. Tap records do not trigger a website deployment.

Once the first deployment succeeds, the app will be at <https://touzeeh.github.io/workable/>.

### 2. Create the private GitHub token

Create a fine-grained personal access token for resource owner `touzeeh`, with access to only the `workable` repository. Grant **Contents: read and write**. GitHub documents this permission for creating repository files in its [Contents API](https://docs.github.com/en/rest/repos/contents).

### 3. Deploy the Worker

Install Node.js, then from this repository run:

```powershell
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put BUTTON_KEY
```

Paste the GitHub token when Wrangler prompts for `GITHUB_TOKEN`. For `BUTTON_KEY`, generate a long random value. In PowerShell, this makes a 64-character key:

```powershell
[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
```

Use the same key for the Worker secret and the phone app. Keep both values private. Wrangler deploys the Worker when each secret is added; its URL will look like `https://workable-tap-writer.<your-account>.workers.dev`.

The Worker is configured to accept browser requests from `https://touzeeh.github.io`. If you publish the app on a different domain, change `ALLOWED_ORIGIN` in `worker/wrangler.toml` and redeploy.

### 4. Connect and install the phone app

Open the app, expand **Connect this phone**, and save the Worker URL and the same 64-character tap key. These are saved in this browser on this device. Then add the page to your home screen:

- **iPhone:** open it in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open it in Chrome and choose **Install app** or **Add to Home screen**.

The repo is public, so tap records and their commit history are public. Do not put private notes or personal information in this log.

