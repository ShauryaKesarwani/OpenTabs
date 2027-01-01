# Releasing

[`release.yml`](../.github/workflows/release.yml) runs when a version tag is pushed. It checks and builds both versions, has Mozilla sign the Firefox one, and publishes them together.

## Publish a version

1. Commit your changes, then run `npm version patch` (or `minor`, or `major`). It updates `package.json` and creates the matching tag. For the very first release, keep 0.1.0 and run `git tag v0.1.0` instead.
2. Push the branch and the tag: `git push origin main`, then `git push origin v0.1.0` with your version.
3. Follow the run under **Actions**. Signing usually takes minutes, but Mozilla can hold a version for review.

Mozilla accepts each version number once. If a run fails after signing, publish again with a new version.

## Files in a release

| File | Used by |
|---|---|
| `opentabs-firefox.xpi` | Firefox and Zen, signed by Mozilla |
| `updates.json` | Firefox and Zen, which check it for new versions |
| `opentabs-chrome.zip` | `scripts/install.ps1` and `scripts/install.sh` |

Keep these names. The install commands and existing Firefox installs depend on them.

## Setup

Two repository secrets come from **Manage API Keys** on addons.mozilla.org: `WEB_EXT_API_KEY` is the JWT issuer and `WEB_EXT_API_SECRET` is the JWT secret. Only the signing step receives them. Signing also sends Mozilla the source code of that version, because the build is minified.

The Firefox ID in `wxt.config.ts` is permanent. Changing it makes a separate extension with empty settings.

References: [signing](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/), [self-hosted updates](https://extensionworkshop.com/documentation/manage/updating-your-extension/), [Chromium distribution](https://developer.chrome.com/docs/extensions/how-to/distribute).
