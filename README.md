# Family trip

A phone app for planning a family trip together: vote on where to stay, say what you're interested in, and add spots by pasting a link.

- One static page, no build step. Works offline and can be added to the Home Screen.
- The trip itself lives in a private Google Sheet. A small Google Apps Script reads and writes it, and only answers with the right family code. **No trip details belong in this repo.**
- `config.js` holds the script's address. `sw.js` keeps the app working offline; bump `VERSION` when files change.
- `pattern.js` is a hidden extra: tap the logo. It draws live patterns with WebGL 2 and loads only when opened.
- `map-zoom.js` is a bundle of d3-zoom, d3-selection and d3-transition 3.x (ISC license, Mike Bostock).
- `geo.json` is built from MLIT Japan boundary data via SmartNews SMRI japan-topography, and station data from ekidata.jp via open-data-jp-railway-stations.
