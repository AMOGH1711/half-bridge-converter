# 750 W half-bridge converter

Design work for an isolated half-bridge DC-DC converter: 98 to 130 V in, 50 V / 15 A out, silicon MOSFETs at 100 kHz.

This repository holds the design notes, a study of how the chosen MOSFET switches, the LTspice circuits, and a simulator
written for this kind of converter. The project is at the design and simulation stage: the results here come from
calculation and simulation, not from measurements.

![Half-Bridge Simulator 2 with this converter: schematic, start-up waveforms and MOSFET data](images/simulator.png)

## Project flow

Grey steps are done, orange is the current step, and outlined steps are still to come.

![Project flowchart: the power stage and the simulations are done, the control loop is next](images/Half-bridge%20converter%20project%20flowchart.png)

## What is here

| Folder | Contents |
| --- | --- |
| [`docs/`](docs) | [Study of MOSFET gate charging and the Miller plateau](docs/MOSFET%20Gate%20Charging%20and%20Miller%20Plateau%20IPB200N25N3G.pdf) (PDF, 24 pages) and the [working design notes](docs/design-spec.md), which also keep superseded values |
| [`ltspice/`](ltspice) | The converter from ideal switches up to the real MOSFET with its gate driver, and a model of the driver |
| [`simulator/`](simulator) | Half-Bridge Simulator 2, a web page: switching and averaged simulation, design from a specification, part selection, MOSFET models from datasheets |
| [`mosfet-capacitance-lab/`](mosfet-capacitance-lab) | Interactive page on C<sub>gs</sub>, C<sub>gd</sub>, C<sub>ds</sub> and the Miller effect |
| [`simulator-source/`](simulator-source) | Source of the simulator, for the web page and for the Windows and macOS program |
| [`archive/`](archive/half-bridge-simulator-v1) | The first web version of the simulator, replaced by version 2 |

## Specification

| Item | Value |
| --- | --- |
| Input | 98 to 130 V DC |
| Output | 50 V, 15 A (750 W) |
| Topology | Isolated half-bridge, centre-tapped secondary |
| Switching frequency | 100 kHz |
| Output inductor ripple | 3 A peak to peak (20 %) |
| Control | Voltage mode, closed loop |

## Main results

The turns ratio is Np:Ns = 1:1.3 (n = Ns/Np = 1.3), so that 98 V in still gives 50 V out at a duty cycle of 0.4. With 1 V
for the rectifier, the duty cycle of each switch is D = 51 V / (n × V<sub>in</sub>).

| At full load | 98 V in | 115 V in | 130 V in |
| --- | --- | --- | --- |
| Duty cycle of each switch | 0.40 | 0.34 | 0.30 |
| MOSFET current, RMS | 12.4 A | 11.4 A | 10.7 A |
| Transformer primary current, RMS | 17.5 A | 16.1 A | 15.2 A |
| Average input current | 7.8 A | 6.7 A | 5.9 A |
| Rectifier reverse voltage, without ringing | 127 V | 150 V | 169 V |

- **Primary current while a switch is on:** 17.5 to 21.5 A.
- **Output inductor:** about 33 µH keeps the ripple at 3 A with 130 V in. With 27 µH it is 3.8 A.
- **Rectifiers:** 250 V parts, because 169 V plus ringing leaves too little margin for 200 V parts without a good snubber.

### MOSFET

The IPP200N25N3 G is the first choice. Estimated loss in each of the two MOSFETs at 115 V in and 15 A out:

| MOSFET (250 V, TO-220) | Switching | Conduction | Total |
| --- | --- | --- | --- |
| Infineon IPP200N25N3 G | 1.8 W | 3.9 W | 5.7 W |
| Infineon IPP220N25NFD | 1.9 W | 4.3 W | 6.2 W |
| ST STP25N018M9 | 3.2 W | 4.0 W | 7.2 W |

These come from the simulator in this repository, with the maximum on-resistance at 100 °C, a 12 V gate drive, 15 nH in the
switching loop and 3 nH shared by the gate and power loops.

### What the simulations showed

- **Soft start is needed.** Started at full duty cycle, the output overshoots to about 84.5 V and the MOSFET current
  reaches about 92 A.
- **The bootstrap supply needs a planned start.** From a cold start the high side first switches after about 38 µs, and the
  magnetising current peaks at 7.6 A instead of 1.6 A. A few low-side pulses before the bus voltage arrives avoid this.

## Still open

- Rectifiers: diodes or synchronous MOSFETs, and the parts
- Gate driver: the simulations use the onsemi NCP51530B, which is not a final choice
- Controller, with its maximum duty cycle and dead time
- Targets for output ripple, efficiency, temperature and size
- The LTspice circuits were checked in ngspice and still have to be run in LTspice itself

## Opening the web pages

On GitHub, clicking an HTML file shows its code. To use the pages:

- **Online:** https://amogh1711.github.io/half-bridge-converter/
- **On your computer:** download the repository, run `python -m http.server` in its folder (`python3` on a Mac) and open
  http://localhost:8000. Double-clicking `simulator/index.html` does not work: it stays at "Starting…", because browsers
  block JavaScript modules in files opened that way.

To load this converter in the simulator, choose **Design > Example circuits > 750 W project, 98–130 V to 50 V**. Then click
**IPP200N25N3 G** in the component list and **Use in the circuit**.

## Desktop program

The same simulator exists as a program for Windows and macOS, version 2.0.0. Its installers are 118 to 165 MB each. GitHub
does not take files over 100 MB in a repository, so they belong in a release (**Releases > Create a new release**). To build
the program yourself, see [`simulator-source/README.md`](simulator-source/README.md).

Known fault in the 2.0.0 installers: the "Open the datasheet" button in Properties does nothing. It is fixed in the source
here.

## Third-party material

The simulator uses PDF.js, Tesseract and the IBM Plex fonts, and the capacitance lab uses Chart.js. Licences are in
`simulator/vendor/THIRD-PARTY.txt` and in `simulator-source/app`. Datasheets of the MOSFETs and the gate driver belong to
their makers and are not included.
