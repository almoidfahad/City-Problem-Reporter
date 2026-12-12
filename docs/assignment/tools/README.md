# Assignment build tools

Scripts used to produce `City-Problem-Reporter-Assignment.html`, the preview PDF,
the VS Code-style code figures and the Chrome-framed output screenshots.
They were run from a scratch folder (`/tmp/asg`) with these npm packages installed:
`puppeteer-core @sparticuz/chromium highlight.js tailwindcss@3 leaflet@1.9.4 chart.js@4.4.7
@twemoji/svg @fontsource/inter @fontsource/hind-siliguri @fontsource/tinos @fontsource/jetbrains-mono`.

| File | Purpose |
| --- | --- |
| `build.js`, `style.css` | Generate the 20-page A4 HTML document (code snippets are read from `src/`). |
| `render.js` | Print the HTML to PDF, report page fill, export code figures. |
| `tw-build.js` | Compile the app's Tailwind config offline (the CDN is not reachable in the sandbox). |
| `capture-lib.js`, `capture.js` | Open the running app (`node dist/server.js`, port 3000) in Chromium and capture the 12 pages at 1280 × 800 (2×). |
| `basemap.js` | Offline OpenStreetMap-style road tiles for Leaflet (Dhaka road network, `roads.json`). |
| `mock-ai.js` | Local OpenAI-compatible stub that scripts the Bengali chatbot conversation for Figure 4.10. |
| `frame.js` | Wrap each capture in a Google Chrome window frame → `images/screenshots/NN-name.png`. |

Order: `node tw-build.js && npx tailwindcss -c tailwind.config.js -i tw-in.css -o tw-out.css`,
`node capture.js`, `node frame.js`, `node build.js`, `node render.js <html> <pdf>`.
