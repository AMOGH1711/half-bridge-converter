# Half-Bridge Simulator 2

A web page to design and simulate an isolated half-bridge DC-DC converter with a centre-tapped rectifier. It runs entirely in
the browser: there is no server, no account and no key. How to open it is described in the [main README](../README.md).

## Using it

1. Click a part of the schematic to change its values in **Properties**.
2. Press **Run** (Ctrl+Enter, or Cmd+Enter on a Mac).
3. Click a wire to plot its voltage, or Shift-click it for its current.
4. To add your own MOSFET, choose **Components > Import a MOSFET datasheet…**, check the values it finds and fill in what is
   missing. Nothing is filled in without you, and accepted estimates stay marked.

All shortcuts are listed under **Help > Keyboard and mouse**.

## Where your work is kept

Projects, your component library and imported datasheets are saved in your own browser. They are not uploaded, and they do not
move to your other devices by themselves. Clearing the browser's site data deletes them, so keep a copy of anything important
with **File > Download project file…**.

## Limits

- Always compare imported datasheet values with the PDF page shown beside them.
- Bipolar, IGBT, P-channel and depletion-mode parts are not covered.
- Core loss, winding capacitance, rectifier reverse recovery and layout losses are not modelled.

## Files

These are plain JavaScript modules. They are made in `../simulator-source` with `npm run web` and copied here from its
`dist-web` folder, so change the source rather than the files here.

The page loads its fonts from Google Fonts. When you import a datasheet, it also loads PDF.js and Tesseract.js from jsDelivr or
unpkg. The datasheet itself is read in your browser and is not sent anywhere. Licences are in `vendor/THIRD-PARTY.txt`.
