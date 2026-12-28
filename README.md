<p align="center"><img src="media/hendi-perkasa-QdXCpGTDtbU-unsplash.svg" width="128" height="128" alt="Two chocolate chip cookies"></p>

<h1 align="center">Biscuits</h1>

<p align="center">A Chrome extension that shows web pages in the English you are used to.</p>

Biscuits swaps American words and spelling for British ones, or British for American. Elevator becomes lift,
color becomes colour, and cookie becomes a proper biscuit. It all happens on your device.

![A web page with words swapped to British English, with a tooltip that shows the original word](store/images/1-page.png)

## Install

The Chrome Web Store link is not available yet. For now, load Biscuits from source. You need Chrome 123 or later.

1. Download this repository and unzip it, or run `git clone https://github.com/avekassy1/biscuits.git`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder.

A welcome page opens.

## Use

Biscuits does not run on any site until you press **Continue** on the welcome page. If Chrome asks for
permission, accept it. First, choose where Biscuits runs:

- **All sites except excluded** (recommended and preselected). Chrome asks to read and change all sites.
- **Only sites I pick**. Chrome lets Biscuits see only the sites that you add.

Then click the toolbar icon:

- Choose **American → British**, **British → American** or **Off**. Open pages update straight away.
- Add or exclude the current site.

A swapped word has a dotted underline. Hover over it to see the original. After 30 hovers, the tooltip offers
once to hide the underlines.

In **Settings** you can change the mode, direction, underlines, hover and theme, and edit both site lists.
The **Dictionary** page lists every swap.

## Privacy

Biscuits makes no network requests. There is no account, no server, no analytics and no ads. Your settings and
a hover count stay in your browser. Read the [privacy policy](store/privacy.md).

## What it leaves alone

- Form fields, editable text, code blocks, URLs and email addresses.
- Parts of a page that are marked as a language other than English.
- Words that are ambiguous in that direction, such as pants, chips, check, tire and meter.

## Known limits

- With **Only sites I pick**, Biscuits does not swap frames from other domains (some cookie banners).
- Biscuits does not support `file://` pages.
- It sometimes swaps a capitalised proper name.
- It does not match a phrase that formatting splits (`<b>zip</b> code`).
- It cannot reach browser pages, the Chrome Web Store, the built-in PDF viewer or closed shadow roots.
- If you upgrade from version 1.0, reload the pages that were already open.

## How it works

1. You give access through Chrome's own permission prompt. A service worker (`src/background.js`) registers the
   content script only for the sites that you allow.
2. The content script (`src/content.js`) changes page text in place, including late content, frames and open
   shadow roots. It remembers the original text, so **Off** restores it.
3. The swapper (`src/swap.js`) uses a hand-checked word list (`src/vocab.js`) and spelling data from
   [VarCon](https://github.com/en-wl/wordlist/tree/master/varcon). It tries the longest phrase first and keeps
   capitals, plurals and possessives.

A listed site includes its subdomains. You cannot list a shared domain such as `co.uk` or `github.io`
(Biscuits has a short built-in list of these). The rule for the top page applies to all of its frames.

## Suggest a word

Is a word missing, or did Biscuits swap one that it must leave alone?
[Open an issue](https://github.com/avekassy1/biscuits/issues). Include:

- the American word and the British word
- a sentence that uses it
- the direction: American → British, British → American, or both

## Develop

Pull requests are welcome. The extension has no runtime dependencies and no build step. After you change a
file, reload the extension on `chrome://extensions`. You need Node 22 or later.

```sh
npm test              # unit tests
npm ci                # installs Biome, the only dev dependency
npm run lint
npm run format:check  # npm run format fixes the files
sh store/package.sh   # builds the Chrome Web Store zip in dist/
```

The browser test needs Chrome for Testing or Chromium:

```sh
node e2e/run.mjs "<path to browser binary>" [screenshot.png]
```

The test cannot click Chrome's permission prompt, so check the real prompts by hand.

- **Words:** edit `src/vocab.js`. The comment at the top explains the format.
- **Spelling:** do not edit `src/spelling-data.js`. Generate it with
  `node tools/gen-spelling.js path/to/varcon.txt`, using `varcon.txt` from VarCon.
- **Releases:** a pushed tag `v<manifest version>` runs the checks and attaches the zip to a GitHub release.
  The store listing text is in [store/listing.md](store/listing.md).

## Credits and licence

- Cookie illustration by [hendi perkasa](https://unsplash.com/illustrations/QdXCpGTDtbU) on Unsplash, used under
  the [Unsplash License](https://unsplash.com/license).
- Spelling data from VarCon. See [VARCON-LICENSE.txt](VARCON-LICENSE.txt).
- The code is [MIT licensed](LICENSE). The MIT licence does not cover the illustration, the icons and images made
  from it, or the VarCon spelling data.
