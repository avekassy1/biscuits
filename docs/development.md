# Development

Pull requests are welcome. The extension has no runtime dependencies and no build step. After you change a
file, reload the extension on `chrome://extensions`. The extension is in `extension/`; load that folder.
Tests and tools are in `dev/`, store files and packaging scripts in `store/`. You need Node 22 or later.

```sh
npm --prefix dev test              # unit tests
npm --prefix dev ci                # installs Biome, the only dev dependency
npm --prefix dev run lint
npm --prefix dev run format:check  # "run format" fixes the files
sh store/package.sh                # builds the store zips in dist/ (Chrome and Edge; Firefox)
```

## Browser test

The browser test needs Chrome for Testing or Chromium:

```sh
node dev/e2e/run.mjs "<path to browser binary>" [screenshot.png]
```

It also runs with the Microsoft Edge binary. The test cannot click the permission prompt, so check the real prompts by hand.

There is no automated Firefox test. Load the Firefox zip (see the [README](../README.md#install)) and check by hand:
the welcome page, the permission prompt (allow and decline), the popup on a normal page, hover, and Off.

## Words, spelling and releases

- **Words:** edit `extension/src/vocab.js`. The comment at the top explains the format.
- **Spelling:** do not edit `extension/src/spelling-data.js`. Generate it with
  `node dev/gen-spelling.js path/to/varcon.txt`, using `varcon.txt` from VarCon.
- **Releases:** a pushed tag `v<manifest version>` runs the checks, attaches the zip to a GitHub release and submits it to the stores that are
  set up (see [releasing](releasing.md)).
  The store listing text is in [store/listing.md](../store/listing.md).
