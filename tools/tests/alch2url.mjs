// Import this before anything of the game: the page's address asks for ALCH2, so the registry lists the rows it gates
// (js/data/schema.js gateOpen) and flags.js alch2On() is true, as with ?alch2=1 in a browser.
globalThis.location = { search: '?alch2=1' };
