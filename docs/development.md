# Development

Pull requests are welcome. The extension has no runtime dependencies and no build step. After you change a
file, reload the extension on `chrome://extensions`. You need Node 22 or later.

```sh
npm test              # unit tests
npm ci                # installs Biome, the only dev dependency
npm run lint
npm run format:check  # npm run format fixes the files
sh store/package.sh   # builds the Chrome Web Store zip in dist/
```

## Browser test

The browser test needs Chrome for Testing or Chromium:

```sh
node e2e/run.mjs "<path to browser binary>" [screenshot.png]
```

The test cannot click Chrome's permission prompt, so check the real prompts by hand.

## Words, spelling and releases

- **Words:** edit `src/vocab.js`. The comment at the top explains the format.
- **Spelling:** do not edit `src/spelling-data.js`. Generate it with
  `node tools/gen-spelling.js path/to/varcon.txt`, using `varcon.txt` from VarCon.
- **Releases:** a pushed tag `v<manifest version>` runs the checks, attaches the zip to a GitHub release and submits it to the Chrome Web
  Store (see [releasing](releasing.md)).
  The store listing text is in [store/listing.md](../store/listing.md).
