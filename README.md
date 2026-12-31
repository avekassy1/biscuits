<p align="center"><img src="extension/media/hendi-perkasa-QdXCpGTDtbU-unsplash.svg" width="128" height="128" alt="Two chocolate chip cookies"></p>

<h1 align="center">Biscuits</h1>

<p align="center">An extension that shows web pages with the spelling you are used to. Born out of frustration with <del>cookie</del> biscuit banners, Biscuits covers American and British English, with more languages and dialects coming soon.</p>

![Before and after on a Guardian cookie banner: "cookies" becomes "biscuits"](store/images/1-cookies.png)

![Before and after on recipe search results: "eggplant" becomes "aubergine"](store/images/2-recipes.png)

## Install

Get Biscuits from the
[Chrome Web Store](https://chromewebstore.google.com/detail/ikoeiejifefdllhcpjjfdodcklnmjmjf) (Chrome or Edge 123 or
later). The Firefox version is still awaiting Mozilla review.

You can also load Biscuits from source. For Chrome or Edge:

1. Download this repository and unzip it, or run `git clone https://github.com/avekassy1/biscuits.git`.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder inside it.

A welcome page opens.

For Firefox 148 or later, you also need Node and `zip`. Run `sh store/package.sh`, open
`about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select
`dist/biscuits-<version>-firefox.zip`. Firefox removes it when you quit.

## Suggest a word

Is a word missing, or did Biscuits swap one that it must leave alone?
Use the [suggestion form](https://biscuits-suggest.oldal.workers.dev/) (no account needed; you get a status page), or
[open an issue](https://github.com/avekassy1/biscuits/issues). Include:

- the American word and the British word
- a sentence that uses it
- the direction: American → British, British → American, or both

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

In **Settings** you can change the mode, direction, underlines, hover and theme, and see, edit and
remove the sites in both lists.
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
- It cannot reach browser pages, the browser's own add-on store, the built-in PDF viewer or closed shadow roots.
- If you upgrade from version 1.0, reload the pages that were already open.
- In Firefox, reload open pages after an update: until then they keep their words and ignore changes of direction.

## Contribute

Pull requests are welcome. Read [how it works](docs/how-it-works.md) and the [development guide](docs/development.md).

## Credits and licence

- Cookie illustration by [hendi perkasa](https://unsplash.com/illustrations/QdXCpGTDtbU) on Unsplash, used under
  the [Unsplash License](https://unsplash.com/license).
- Spelling data from VarCon. See [VARCON-LICENSE.txt](extension/VARCON-LICENSE.txt).
- The code is [MIT licensed](LICENSE). The MIT licence does not cover the illustration, the icons and images made
  from it, or the VarCon spelling data.
