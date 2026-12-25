# Half-Bridge Simulator 2.0

Desktop program for Windows and macOS to design and simulate an isolated half-bridge DC-DC converter with
centre-tapped rectifier: switching and averaged transients, design from a specification, part selection, and MOSFET
models made from datasheets.

Everything runs on your computer. There is no account, no key and no outside service, and the program makes no network
connections. Links to manufacturers and distributors open in your normal browser.

## Installing

**Windows 10 or 11 (64-bit).** Run `Half-Bridge Simulator Setup 2.0.0.exe`. It installs for your account only, without
administrator rights, and replaces version 1. The installer is not code-signed, so SmartScreen may say "Windows protected
your PC": click **More info**, then **Run anyway**. The portable zip needs no installation: unzip it and run
`Half-Bridge Simulator.exe`.

**macOS 13 Ventura or later.** Use the Apple Silicon zip for M-series Macs and the Intel zip for older ones. Unzip, drag
**Half-Bridge Simulator** to Applications and open it. The app is not notarized by Apple, so the first start is blocked:
open **System Settings, Privacy & Security**, scroll to the message about the app and click **Open Anyway**.

Coming from version 1, your last session, recent projects and MOSFET library are taken over, `.hbsim` projects open as
before, and the saved API key is deleted from the computer.

## A MOSFET model from a datasheet

1. **Components, Import a MOSFET datasheet** (Ctrl+I), or drop the PDF on the Component workspace.
2. **Values.** The parameters appear with minimum, typical and maximum apart. Click a source to see the row marked in the
   datasheet page. Every value can be corrected. If the text of the PDF is missing or scrambled, the pages are read by text
   recognition (OCR) and the values are marked "check".
3. **Missing data.** What the model needs and the datasheet does not list. Type a value, or accept the estimate that is
   shown with its reason. Nothing is filled in without you, and accepted estimates stay marked.
4. **Generate model.** Shows the fit against the datasheet, the curves, and the datasheet's switching test run with the model.
5. **Use in the circuit**, or drag the part from the component browser onto Q1 or Q2. It is in the library for every project.

What the model does in the simulation:

| Datasheet | Effect |
| --- | --- |
| R<sub>DS(on)</sub> and its value when hot | conduction loss and voltage drop, following the junction temperature |
| C<sub>iss</sub>, C<sub>oss</sub>, C<sub>rss</sub>, Q<sub>gd</sub>, Q<sub>oss</sub>, V<sub>GS(th)</sub>, plateau, g<sub>fs</sub>, R<sub>G</sub> | gate, voltage and current transitions, E<sub>on</sub> and E<sub>off</sub>, delays that change the effective duty cycle |
| Q<sub>g</sub> | gate-drive power and bootstrap charge |
| V<sub>SD</sub>, Q<sub>rr</sub> with its test current and di/dt | body-diode drop in the circuit, recovery loss (with leakage inductance) |
| E<sub>on</sub>, E<sub>off</sub> | switching loss, if you choose the datasheet energies instead of the model |
| R<sub>θJC</sub>, R<sub>θJA</sub>, T<sub>j,max</sub> | junction temperature from the losses, and its limit |
| V<sub>DS</sub>, V<sub>GS</sub>, I<sub>D</sub> | warnings and stress checks |
| t<sub>d(on)</sub>, t<sub>r</sub>, t<sub>d(off)</sub>, t<sub>f</sub>, t<sub>rr</sub> | comparison only: they belong to the maker's test circuit |

With both g<sub>fs</sub> and the plateau voltage listed, these two set the transfer curve and V<sub>GS(th)</sub> only shapes its foot.

## Limits

- The reader was checked against 1,096 datasheets that were not used while writing it: 92 % of the compared values match an
  independent list (OCR: 85 %, mostly missing rather than wrong). Always compare the values with the page beside them.
- Bipolar, IGBT, P-channel and depletion-mode parts are not covered.
- Core loss, winding capacitance, rectifier reverse recovery and layout losses are not modelled.

## Where things are kept

| | Windows | macOS |
| --- | --- | --- |
| Program | `%LOCALAPPDATA%\Programs\Half-Bridge Simulator` | `/Applications` |
| Settings, last session, component library, datasheets | `%APPDATA%\Half-Bridge Simulator` | `~/Library/Application Support/Half-Bridge Simulator` |
| Projects | where you save them | where you save them |

A project file contains the MOSFET records and own parts that it uses, so it opens on another computer.

## The web page

The same program also runs as a web page: `npm run web` puts it together in `dist-web/` from the same modules and styles, not
bundled. What differs is in `app/js/core/web.js` and `app/js/core/vault.js`:

- The library, projects (saved by name) and the last design are kept in the browser and, when the hosting page offers a
  database, in that person's private part of its database, so they are there on other devices. Datasheet files stay in the
  browser. “Download project file…” gives a `.hbsim.json` file, which the desktop program opens after renaming it to `.hbsim`.
- PDF.js and tesseract.js come from cdn.jsdelivr.net or unpkg.com when a datasheet is imported, in the versions of the desktop
  program; fonts come from Google Fonts. No other network access.
- Keys: Run is Ctrl+Enter, Finish at once is Ctrl+Shift+Enter, `/` finds a component. Keys that belong to the browser are free.
- Below 1,060 px the side areas become rails that open over the workspace, below 600 px (phones) buttons in the header.

## Structure

```
main.js, preload.js        window, files, menus of macOS; refuses every network request
app/js/engine/             calculations, no interface: converter.js (circuit), mosfet.js (switching model),
                           device.js (datasheet record to model), steady.js (closed forms, design), parts.js (component data)
app/js/datasheet/          PDF text, table reading, OCR clean-up, part identification
app/js/core/               state and undo, runs, component library, part selection, projects
app/js/ui/                 docking, menus, schematic, scopes, charts, workspaces, themes
app/css/theme.css          the colours of both themes
web/, scripts/web.mjs      page shell of the web page and the script that assembles it
test/                      engine against version 1, effect of each parameter, the whole program
```

## Building

Needs Node.js 22 or later.

```
npm install
npm start                  # run from the source folder
npm test                   # all tests (Linux servers: with xvfb)
npm run web                # the web page in dist-web/
npm run test:web           # tests it; needs: npm install --no-save playwright, then npx playwright install chromium
npm run dist:win           # on Windows: installer and zip in dist/
npm run dist:mac           # on a Mac: dmg and zip in dist/
npm run dist:win:from-linux; npm run dist:mac:from-linux
```

The import tests use two datasheets that are not part of the source because they belong to their makers: IRFB4227PBF.pdf and
IPP180N10N3GXKSA1.pdf. Put them in a folder and set `HB_TEST_PDFS` to it (for the web page:
`node test/web.mjs <folder>`). Without them these tests are skipped.

Uses Electron, PDF.js (Apache 2.0), Tesseract and tesseract.js (Apache 2.0), IBM Plex (OFL 1.1), Foxit and Liberation
fonts of PDF.js. Licence texts are beside the files in `app/vendor` and `app/fonts`.
