# How it works

1. You give access through the browser's own permission prompt. A background script (`extension/src/background.js`)
   registers the content script only for the sites that you allow. In Chrome and Edge it is a service worker;
   Firefox runs it as an event page, so `store/package.sh` writes a second manifest for the Firefox zip.
2. The content script (`extension/src/content.js`) changes page text in place, including late content, frames and open
   shadow roots. It remembers the original text, so **Off** restores it.
3. The swapper (`extension/src/swap.js`) uses a hand-checked word list (`extension/src/vocab.js`) and spelling data from
   [VarCon](https://github.com/en-wl/wordlist/tree/master/varcon). It tries the longest phrase first and keeps
   capitals, plurals and possessives.

A listed site includes its subdomains. You cannot list a shared domain such as `co.uk` or `github.io`
(Biscuits has a short built-in list of these). The rule for the top page applies to all of its frames.
