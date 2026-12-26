// Import this first in a test that plays a hold with FLOW3 on from the start: the flag's page switch (?flow3=1) opens the data
// gate and the wooden pump's row, which are read as the modules load.
globalThis.location = { search: '?flow3=1' };
