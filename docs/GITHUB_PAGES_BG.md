# DyrakArmySTUDIO — GitHub Pages / dyrakarmy.eu

This project publishes a **static public web edition** at `https://dyrakarmy.eu/`, with VECTOR DJ at `https://dyrakarmy.eu/studio/`. The private/local reverse-engineering agents, REA/Ghidra, native ASIO/WASAPI code, signed installers and Windows background services **cannot run on GitHub Pages**. Do not label the browser app as the completed professional desktop release.

## Repository layout

- `site/`: DyrakArmySTUDIO landing page, design, metadata and SEO.
- `apps/vector-dj/public/`: existing VECTOR DJ browser engine and UI.
- `scripts/build-pages.mjs`: deterministic, Node-only static publisher. Only the landing page and required runtime assets are copied. No backends, build secrets, Electron entrypoints or QA HTML are published.
- `gh-pages`: prebuilt Pages branch, with landing `index.html`, `studio/index.html`, `CNAME` and `.nojekyll` at its root. This is the recommended publishing source while repository runners are unavailable.

## Enable publishing once

1. Open https://github.com/biramentv-ux/reverse-en-/settings/pages
2. Under **Build and deployment**, select **Deploy from a branch**, choose **gh-pages**, folder **/(root)**, and save.
3. Under **Custom domain**, enter **dyrakarmy.eu**, save and enable **Enforce HTTPS** as soon as GitHub completes its certificate checks. Verify ownership of the domain in GitHub account Pages settings before changing DNS.
4. Only **after** GitHub has accepted the custom domain, update the domain registrar/DNS provider:
   - `A @ 185.199.108.153`
   - `A @ 185.199.109.153`
   - `A @ 185.199.110.153`
   - `A @ 185.199.111.153`
   - `CNAME www biramentv-ux.github.io`
   - IPv6 `AAAA` records are optional; see https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
5. Preserve existing MX/TXT records, SPF, DKIM and other non-web services. **Changing apex A records may replace an existing website.** Do not change nameservers merely for GitHub Pages, and do not use a wildcard CNAME.
6. Check `https://dyrakarmy.eu/`, `https://www.dyrakarmy.eu/` and `https://dyrakarmy.eu/studio/` after DNS/HTTPS issuance. DNS propagation can take up to 24 h.

### Important

A `CNAME` file alone does **not** activate Pages or change a domain DNS. We cannot verify the DNS state from this environment or modify the registrar through the available tools. Never claim the site is live until the settings, DNS, TLS and URLs have been tested.

## Build locally

Node.js 20+:

```powershell
node scripts/build-pages.mjs
node --test tests/pages-build.test.mjs
```

This creates `_site/`. Do not commit `_site/` to `main`. The current `gh-pages` branch is a deployable snapshot; updating `main` does **not** automatically update `gh-pages`. Until CI runners are restored, rebuild and publish explicitly or keep the branch updated with the GitHub integration. Never force-push `main`.

The browser edition uses HTTPS Web Audio, IndexedDB and (where supported) Web MIDI. Music remains locally stored in the browser profile, subject to browser storage limits. No native ASIO, installed Ghidra or local AI agent is hosted or executed on Pages.

## References

- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
