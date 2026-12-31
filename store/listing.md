# Chrome Web Store submission: what to paste where

Upload: `sh store/package.sh` (writes `dist/biscuits-<version>.zip`).

## Store listing

**Title** (from the manifest): Biscuits: the spelling you're used to

**Summary** (from the manifest, max 132 characters):
Shows web pages in your dialect: cookie or biscuit, color or colour. More languages coming soon.

**Description:**

```
Biscuits shows web pages in the English you're used to. It swaps American words and spelling for British ones, or British for American: eggplant / aubergine, elevator / lift, color / colour, cookie / biscuit.

• Choose the direction: American → British or British → American, or switch it off.
• Choose where it runs: only sites you pick, or all sites except the ones you exclude. Nothing runs until you press Continue and, for all sites, accept Chrome's prompt.
• Swapped words have a dotted underline. Hover to see the original. Both can be turned off.
• A searchable dictionary lists every swap.
• Form fields, text you're editing, code, web addresses and email addresses are left alone.
• Ambiguous words (such as pants, chips or check) are not swapped in the direction where they could mean something else.

Everything runs on your device. Biscuits sends nothing anywhere: no account, no analytics, no ads.

Good to know: a proper name is occasionally swapped, and Chrome does not let extensions change some pages (such as the Chrome Web Store and the built-in PDF viewer).
```

**Category:** Tools. **Language:** English.

**Graphics** (in `store/images/`, regenerate with `node store/make-assets.mjs "<Chrome for Testing binary>"`):

- Store icon: `extension/media/128.png`
- Screenshots (1280x800), in order: `1-page.png`, `2-popup.png` (the real popup placed over a swapped page),
  `3-welcome.png`, `4-settings.png`, `5-dictionary.png`
- Small promo tile (440x280): `promo-440x280.png`

## Privacy practices

**Single purpose:**
Swap British and American English words and spelling in the text of web pages the user chooses.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's settings, their lists of picked and excluded sites, and a local hover count used to offer hiding the underlines once. |
| `scripting` | Registers the word-swapping script and style for the sites the user has allowed, and adds them to already open tabs when access is granted. |
| `activeTab` | When the user opens the popup, reads the current tab's address to show whether Biscuits runs there and to add or exclude that site. |
| Host permission (`*://*/*`, optional) | The extension's purpose is to change words in page text, on any site the user reads. It is optional and requested at runtime: either for single sites the user picks, or for all sites if the user chooses "All sites except excluded". No content script runs before that choice. |

**Remote code:** No. All code is in the package.

**Data usage:** tick **Website content** and **User activity**. Page text is read and changed on the device; the pointer
position is used on the device to show the original word on hover, and a hover count is stored locally. Nothing is
transmitted. Google's FAQ counts local processing as handling, so both are declared. Leave the other categories
unticked: no browsing history is recorded (the site lists are what the user types or adds).

Tick all three certifications (no selling or transfer, no unrelated use, no creditworthiness use).

**Privacy policy URL:** https://github.com/avekassy1/biscuits/blob/main/store/privacy.md

## Test instructions

```
No account needed. On install a welcome page opens: "All sites except excluded" is preselected; choose "American → British", press "Continue" and accept Chrome's prompt. Open any American English page: words such as "color" become "colour" with a dotted underline; hover to see the original.
```

## Distribution

Free, public, all regions. Untick automatic publishing if you want to publish by hand after review (30 days to do so).

# Edge Add-ons (Partner Center)

Upload the same `dist/biscuits-<version>.zip`. Use the text and images above, with these changes:

- **Description:** replace "Chrome's prompt" with "Edge's prompt", and the "Good to know" sentence with: "Good to
  know: a proper name is occasionally swapped, and Edge does not let extensions change some pages (such as the
  Edge Add-ons website and the built-in PDF viewer)."
- **Screenshots:** leave out `3-welcome.png` (its text names Chrome).
- **Extension logo:** `extension/media/128.png` (300x300 is recommended, 128x128 is the minimum).
- **Category:** Productivity. **Visibility:** Public, all markets.
- **Privacy:** single purpose, permission justifications, remote code (No), data usage and privacy policy URL as above.
- **Search terms:** British English, American English, spelling, word swap.
- **Notes for certification:** the test instructions above, with "Edge's prompt".

# Firefox Add-ons (addons.mozilla.org)

Upload `dist/biscuits-<version>-firefox.zip`, channel **On this site** (listed). Desktop only: leave Firefox for
Android unticked.

- **Name:** Biscuits: the spelling you're used to. **Summary:** as above.
- **Description:** as above, with "Firefox's prompt" and this "Good to know" sentence: "Good to know: a proper name
  is occasionally swapped, and Firefox does not let extensions change some pages (such as addons.mozilla.org and
  the built-in PDF viewer). After an update, reload pages that were already open."
- **Categories:** Language Support. **Licence:** MIT. It covers the code only (see the README credits).
- **Privacy policy:** paste the text of `store/privacy.md`. Data collection is declared as none in the manifest:
  nothing leaves the device.
- **Source code:** answer **Yes**, because `extension/src/spelling-data.js` is generated. Upload the output of
  `git archive -o dist/source.zip HEAD`.
- **Notes to reviewer:**

```
No account needed. Build: sh store/package.sh (needs node, git, zip). It copies the source files unchanged and writes the Firefox manifest; nothing is minified or bundled. extension/src/spelling-data.js is word data generated by dev/gen-spelling.js from VarCon 2020.12.07.
Test: on install a welcome page opens. Keep "All sites except excluded", choose "American → British", press "Continue" and allow the permission. On an American English page, "color" becomes "colour" with a dotted underline; hover to see the original.
```

- **Screenshots:** those in `store/images/`, without `3-welcome.png` (its text names Chrome).
