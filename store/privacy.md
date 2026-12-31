# Biscuits privacy policy

Last updated: 31 December 2026

Biscuits is a browser extension that swaps British and American words on web pages.

**Nothing leaves your device.** Biscuits makes no network requests. It has no server, account, analytics or ads.

Clicking **Suggest a swap** on the dictionary page opens a web form outside the extension. The form stores the word, the swap, the direction and an optional example sentence in a Cloudflare D1 database, with the date, a status and the number of times suggested. It asks for no name or email and stores no IP address. The maintainer reads the suggestions, with the help of an AI assistant, to decide what to add. Each suggestion has a status page that anyone with its address can open; it does not show the example sentence. The form uses Cloudflare Turnstile to check that you are human.

## What it handles, and why

- **Text of web pages** on the sites you allow: read to find and swap words. It is processed in memory on your
  device and is not stored or sent anywhere.
- **Address of the current page:** used to decide whether Biscuits should run there, and to show the site name in
  the popup. Your browsing history is not recorded.
- **Pointer position:** used on your device to tell which swapped word you are hovering over, so Biscuits can
  show the original. It is not stored.
- **Your settings:** swap direction, where Biscuits runs, the sites you added or excluded, underline, hover and
  theme choices.
- **A count of how often you hover over a swapped word,** used once to offer to hide the underlines.

The theme choice is kept in the extension's `localStorage`; the other settings and the count are kept in the
browser's local extension storage. None of them are synced. Removing the extension deletes them.

If you choose all sites except excluded ones, the browser also loads the Biscuits script on excluded sites. There it
checks your settings, then stays idle: it does not change or underline any text.

## Sharing

Data the extension handles is not sold, transferred or shared with anyone, and not used for advertising or to judge
creditworthiness. It stays in your browser: we never receive it, so we cannot read it.

Word suggestions are different: you choose to send them through the web form, and they are stored and read as
described above. They are not sold, used for advertising or used to judge creditworthiness.

The use of information received from Google APIs adheres to the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements.

## Your control

You choose which sites Biscuits can see, and can change or withdraw that access in Biscuits settings or in
your browser's extension settings at any time.

## Contact

Questions or requests: open an issue at <https://github.com/avekassy1/biscuits/issues>.

Changes to this policy are published on this page with a new date.
