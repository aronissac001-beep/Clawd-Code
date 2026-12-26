# Decisions

| Decision | Why |
|---|---|
| Lives in `dead-shift/` in the existing repository, on its own branch | Other games are here too |
| Company Brightwell Amalgamated, station Overdue Station, enemy "the Undersigned" | Original names. All in `content/ours/branding.json`, applied at import |
| Numbers come from SS14 files at a pinned commit | "If the file differs, the file wins" |
| Imported data is committed | The game builds without an SS14 checkout |
| Movement has no acceleration | At 20 ticks a second, SS14's friction reaches full speed within a tick |
| Sight reaches 12 tiles, through a square grid of rays | Fits a phone screen plus a margin. The server sends nothing outside it |
| Tapping a person with an item offers it; they accept or refuse within 12 s | SS14's hand-over, made visible for touch |
| Taps on your target pick the nearest usable thing within a finger's width | 44 px targets on 40 px tiles |
| Doors, tables and lockers join like SS14's; people outside your sight vanish at once | Matches the server's idea of what you can see |
| A silent connection counts as lost after about 4 s; the stand-in takes over 10 s later | Phones often vanish without closing the connection |
| Corrections to your own position glide at up to 7 tiles/s | A door opening on a slow line otherwise makes you jump |
| Rooms are kept in memory, no database | Rounds are short. A restart ends them |
| An empty room pauses after 60 s and closes after 15 min | Cost |
| Solo pauses when the app is in the background | Phones suspend it anyway |
| Slurs are masked, mild swearing is not | Dark comedy between adults, not a free-for-all |
| Hosting must be free (owner's rule): Render's free plan, one server | Allows open connections, builds from this repository, reported to need no card. Fly.io and rented servers cost money |
| The server must fit a tenth of a processor | The free plan's limit. Checked with `tests/e2e/load.mjs` in a container held to it |
| Clearing glass off a frame is not needed before mending it: tools and materials work on the frame, not on shards lying in it | A fingertip cannot aim between them |
| Glass tapped on a bare grille makes a window without the build menu | The most urgent repair should be one tap |
| New construction stops when you are hit or crushed by pressure; suffocating, burning or bleeding does not stop it | SS14's own rule, checked in its source |
| Engineers can use air alarms while fewer than 15 people play | SS14's extended access |
| The engine starts running | Nobody is there to start it until bots have jobs |
| Red flashes and shake are mild, and off with "calm motion" | Photosensitivity |
| Sounds without a usable licence are synthesised | Non-commercial assets are refused |
| The free server opens at most two shifts | Two busy ones already run about a tenth slow in the measured limit |
