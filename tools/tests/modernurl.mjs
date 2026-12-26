// Import this before anything of the game: the page's address asks for MODERN, so the registry lists the rows it gates
// (js/data/schema.js gateOpen) and flags.js modernOn() is true, as with ?modern=1 in a browser.
globalThis.location = { search: '?modern=1' };
