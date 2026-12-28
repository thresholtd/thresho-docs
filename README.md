# thresho-docs

Public developer documentation for thresho site authoring (`docs.thresho.com`).

## Build and test locally

Use Node.js `24.21.0` and npm `11.19.0`. From the repository root, run:

```sh
node --version
npm --version
npm ci
npm run gen
npm run build
npm test
./node_modules/.bin/playwright install chromium
npm run e2e
```

`npm run gen` verifies the locked authoring pack and generates the SDK reference and guides. `npm run build` also runs generation and writes the checked static bundle, search index, Markdown copies, and Pages headers to `dist/`. Playwright starts and stops the local Wrangler Pages server. For manual inspection, serve the built bundle and open `http://127.0.0.1:4321/`.

```sh
./node_modules/.bin/wrangler pages dev dist --port 4321 --ip 127.0.0.1
```

Playwright starts its own server on port 4321. Stop the manual server first, or choose another port with `E2E_PORT=4322 npm run e2e`.

## Update the SDK pin

1. With the current pin still in place, run `node scripts/sdk-current.mjs`. For a newer release, proceed only if it reports `The docs pin is <pin>. Verified npm and pack have <latest>.` This message deliberately fails the freshness check. Keep the current pin if the release is incomplete or verification fails.
2. Retrieve the verified lock values for the candidate. Replace `X.Y.Z` with the version from the verified message.

   ```sh
   version=X.Y.Z
   node --input-type=module -e '
     import { verifyRelease } from "./scripts/sdk-current.mjs";
     const { lock } = await verifyRelease(process.argv[1]);
     console.log(JSON.stringify(lock, null, 2));
   ' "$version"
   ```

   The verifier matches the public SDK tag `v<version>`, release target and release notes to the source commit. It checks npm metadata and tarball SHA-512, the published ZIP size and SHA-256 against the release notes, both copies of `SHA256SUMS` and the tagged manifest, and the pack identity, diagnostics and MIT license against the npm package.
3. Copy the verified `version`, `url`, `sha256`, and `byteLength` into `pack.lock.json`. Update the exact npm pin and regenerate `package-lock.json` with `npm install --package-lock-only --ignore-scripts --save-exact "@thresho/site-sdk@$version"`.
4. Run `node scripts/sdk-current.mjs --verify-pin` to check the updated lock against the published release. Repeat the clean install and local build and test steps above. Review the diff, then commit `package.json`, `package-lock.json`, and `pack.lock.json` together for review.

## Deploy and roll back on Cloudflare Pages

Pull requests build and test without deploy credentials. Production upload is disabled when the repository Actions variable `CLOUDFLARE_PAGES_UPLOAD_ENABLED` is unset or `false`. When an authorized operator has verified the live edge cache and security settings and the `thresho-docs` Direct Upload project, they can set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as secrets in the protected `cloudflare-pages` environment restricted to `main` and set the repository variable to `true`. Upload runs only on a push to `main` after a successful build and uses that run's `dist` artifact. The workflow exposes the two secrets only to the upload step.

To roll back, an authorized operator opens **Workers & Pages**, selects **thresho-docs**, and opens **Deployments**. Find the last known-good production deployment, open its actions menu, choose **Rollback to this deployment**, and confirm. If the deployment is no longer available, restore the known-good source through a reviewed change to `main` so the protected workflow builds and deploys it. After rollback, check the live home page, diagnostic links, search, response headers and custom 404. [Cloudflare Pages rollback guide](https://developers.cloudflare.com/pages/configuration/rollbacks/)

## License

Code and content in this repository are licensed under the MIT License (`LICENSE`).
