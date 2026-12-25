# 750 W Half-Bridge Converter: Working Spec

Last updated: 2026-12-25.

## Requirements
| Item | Value |
|---|---|
| Topology | Isolated half-bridge (transformer) |
| Vin | 98 V min to 130 V max (2026-12-19, narrowed from 150 V max) |
| Vout | 50 V |
| Pout | 750 W (Iout = 15 A) |
| Switching frequency | 100 kHz |
| Switches | Silicon MOSFETs |
| Control (sim) | Closed-loop voltage mode |
| Turns ratio (first idea) | Np:Ns = 2:1. Gives a maximum Vout of about 37.5 V at 150 V in (see below) |
| Output inductor ripple | 20% (3 A p-p) |

## Assumptions (to be confirmed)
- Efficiency about 90%, so Pin about 830 W, Iin(avg) about 5.6 A at 150 V.
- Primary MOSFETs: 200 V minimum, 250 V preferred (each blocks Vin plus ringing).
- Transformer sees +/- Vin/2 (+/- 75 V at 150 V).
- Secondary: center-tapped full-wave rectifier or synchronous rectifier (not yet chosen).
- No other constraints (size, cost, efficiency target, ripple) given yet.

## Update 2026-12-19: Vin range 98 to 130 V (supersedes the 150 V max figures below)
- n = Ns/Np = 1.3 is unchanged (set by Vin_min = 98 V and D_max = 0.4). D = 0.40 at 98 V, 0.34 at 115 V, 0.30 at 130 V.
- MOSFET RMS: 12.4 A (98 V), 11.4 A (115 V), 10.7 A (130 V). Primary RMS: 17.5 A at 98 V, 15.2 A at 130 V. Average input current 7.8 A (98 V), 5.9 A (130 V).
- Center-tap rectifier reverse voltage = n x 130 = 169 V: 250 V parts preferred, 200 V only with a solid snubber.
- Primary MOSFETs: 200 V feasible with a clamp, 250 V comfortable.
- Output inductor: about 33 uH gives 3 A p-p at 130 V (about 1.5 A at 98 V).

## Decision 2026-12-19: turns ratio 1.3 (150 V max numbers; supersedes the 1.2:1 notes below, which assumed 150 V minimum)
- n = Ns/Np = 1.3 (Np:Ns = 1:1.3), chosen for Vin_min = 98 V at D_max = 0.4: D = 51 / (98 x 1.3) = 0.40.
- At Vin = 150 V, D = 0.26. Control margin: 50 V still reachable down to about 87 V at D = 0.45.
- Primary on-state current: 17.5 to 21.5 A (n x 13.5 to 16.5 A).
- MOSFET RMS about 12.4 A at 98 V, about 10.0 A at 150 V. Primary RMS about 17.5 A (98 V), 14.1 A (150 V). Average input current 7.8 A at 98 V, 5.1 A at 150 V.
- Center-tap rectifier reverse voltage = n x Vin_max = 195 V, so 250 V rectifiers or SR MOSFETs.
- Output inductor: ripple is worst at Vin max. About 40 uH gives 3 A p-p at 150 V (about 1.3 A at 98 V). Freewheel time at 98 V is only about 1 us, so dead time must fit inside it.

## Review 2026-12-19: MOSFET selection notes (earlier, 150 V minimum assumed)
- Half-bridge: Vout = Vin x n x D (n = Ns/Np per secondary half, D per switch, D max about 0.45). With 2:1 and Vin = 150 V, Vout max = 37.5 V. For 50 V out (plus about 1 V drops) at D about 0.4, Np:Ns is about 1.2:1 (n = 0.83). 2:1 would suit about 300 V in or a full bridge.
- Arithmetic of the RMS formula checks out (5.31 A for 6.75 to 8.25 A, D = 0.5), but the inputs are inconsistent: D = 0.5 per switch leaves no freewheel interval, and 2:1 does not deliver 750 W at 50 V.
- With Np:Ns = 1.2:1, D about 0.41: on-state primary current 11.25 to 13.75 A, MOSFET RMS about 8.0 A, average input current about 5.1 A. Conduction loss about 3.2 W at 50 mohm hot, 5.1 W at 80 mohm hot, per MOSFET.
- Switching transitions in a half-bridge swing Vin/2 (75 V), while the blocking rating must cover Vin plus overshoot (200 V minimum, 250 V if Vin max is above about 150 V).
- Center-tap rectifier reverse voltage is about 2 x Vsec_half (about 125 V with 1.2:1), so 150 V or higher parts.

## Open items
- Confirm D_max and dead time limits of the chosen controller
- Primary MOSFET target (2026-12-19): 250 to 300 V, about 15 A rating. Worst-case RMS is 12.3 A at 98 V; peak 21.45 A at 130 V. Note: judge the 15 A rating at Tc = 100 C and by R_DS(on) hot and thermal limits, not by the 25 C headline figure.
- MOSFET shortlist (2026-12-19, datasheet values, losses are estimates assuming R_DS(on) hot = 2 x 25 C max):
  - Infineon IPP200N25N3 G (TO-220): 20 mohm max, ID 46 A at 100 C, Rth(j-c) 0.5 K/W, Qg 64 nC, Qgd 7 nC, Qoss 135 nC, body diode Qrr 780 nC. Est. 6.1 W conduction at 98 V, about 7 to 8 W total. First choice.
  - Infineon IPP220N25NFD (TO-220, fast body diode): 22 mohm max, 61 A, Qg 65 nC. Est. 6.7 W conduction at 98 V. Use if body-diode recovery is a concern.
  - ST STP25N018M9 (TO-220): 18 mohm max, ID 54 A at 100 C, Rth(j-c) 0.39 K/W, Qg 85 nC, Qgd 32 nC, Qrr 0.9 uC. Est. 5.5 W conduction at 98 V, slower switching (higher Qgd).
  - Ruled out: 60 mohm class parts (FDP51N25, SUP40N25-60, STP50NF25): about 18 W conduction each at 98 V.
  - No 300 V candidates searched yet.
- Gate-charge / switching study (2026-12-21, PDF "MOSFET Gate Charging and Miller Plateau IPB200N25N3G"): behavioural model fitted to datasheet Rev. 2.4; reproduces Qg 63.8 nC (ds 64), Qsw 13.2 nC (ds 13), Vplateau 4.21 V. Datasheet gate-charge test: VDD 100 V, ID 25 A; Qsw = 13 nC; Qg(th) inferred 16 nC.
- Simulator comparison (2026-12-22, half-bridge simulator "750 W project" preset: 115 V in, 50 V / 15 A, n = 1.3, D = 0.34, same driver and 15 nH / 3 nH layout as the PDF; model estimates per switch, conduction at R_DS(on) max and Tj 100 C):
  - IPP200N25N3 G: switching 1.77 W (Eon 5.3 uJ, Eoff 12.4 uJ), conduction 3.92 W, total 5.70 W, gate drive 91 mW (Qg 76 nC at 12 V).
  - IPP220N25NFD: switching 1.92 W, conduction 4.32 W, total 6.24 W.
  - STP25N018M9: switching 3.21 W, conduction 4.07 W, total 7.28 W (Qgd 32 nC slows the Miller plateau; Crss and plateau voltage not in its datasheet, so estimated).
  - The simulator's own model reproduces the PDF's Table 4/5 timings and energies within a few per cent for IPB200N25N3 G.
  - Assumed driver: 12 V, Rsrc total 7.7 ohm (2.0 driver + 3.3 ext + 2.4 int), Rsnk 6.7 ohm. Plateau times about 7 ns (on) / 11 to 13 ns (off).
  - Switching loss per primary MOSFET at 100 kHz, assuming 15 nH loop and 3 nH common-source inductance: about 2.0 W at 130 V in (65 V transitions), 1.5 W at 98 V. Overshoot rises sharply with loop inductance.
  - dv/dt-induced turn-on: capacitive-divider bound about 0.8 V (< Vth min 2 V) thanks to large Cgs; keep low-impedance gate sink.
- Gate driver LTspice model (2026-12-22): behavioural model of onsemi NCP51530A/B built from datasheet Rev. 6 (files NCP51530.lib, NCP51530A.asy, NCP51530B.asy, NCP51530_half_bridge_test.asc). Driver choice not final.
  - Checked in ngspice against datasheet typicals, not yet run in LTspice. Typical 25 C only.
  - Driver output resistance from the datasheet: 1.5 ohm source, 1.25 ohm sink (the MOSFET comparison above assumed 2.0 source).
  - No interlock or dead time inside the part: the controller must provide it. HO/LO delay mismatch up to 7 ns.
  - Test circuit values: Cboot 1 uF, Rboot 5 ohm, Cvcc 10 uF, Rg 3.3 ohm; steady VB-HB about 10.8 to 11.0 V from 12 V VCC. HO starts 10 us (datasheet max) after VB-HB passes 8.5 V.
- Ideal LTspice model (2026-12-23, file Half_Bridge_Ideal.asc): open loop, no driver IC. Ideal switches (1 mohm / 1 Mohm) and diodes, coupling 1, duty set by D = 50 / (n x Vin), load 3.33 ohm (15 A), values: Lm 100 uH, L 27 uH, C 47 uF.
  - Checked in ngspice, not yet run in LTspice. Results at 98 / 110 / 130 V: inductor ripple 2.0 / 2.8 / 3.8 A p-p, MOSFET RMS 12.2 / 11.5 / 10.7 A, MOSFET peak 21.7 / 22.2 / 22.9 A, rectifier reverse voltage 128 / 144 / 170 V.
  - 27 uH misses the 3 A ripple target at 130 V (3.8 A); 33 to 35 uH meets it.
  - Transient version (Half_Bridge_Ideal_Transient.asc): 3 ms run from 0 V output into steady state. Open-loop start-up at 98 to 130 V in: output peaks at about 84.5 V at 113 us, output inductor about 70 A, MOSFET about 92 A, settled within 2% by about 0.85 ms. Soft start is needed.
- LTspice model with the selected MOSFET (2026-12-23, file Half_Bridge_IPP200N25N3G.asc): same circuit, IPP200N25N3 G in both positions (LTspice's own library model, embedded in the file), 10 V gate drive, 5 ohm gate resistors, no driver IC, everything else ideal.
  - Model against datasheet typicals (ngspice): RDS(on) 18.0 mohm (17.5), Qg 69 nC (64), Qgd 8.3 nC (7), plateau 4.19 V (4.2), Qoss 152 nC (135). It switches faster than the datasheet times (no package or layout inductance), so switching loss is a lower bound.
  - Loss per MOSFET at 98 / 110 / 130 V, junction about 100 C (RDS(on) x 1.5): total 5.0 / 4.7 / 4.4 W, of which switching 0.9 / 1.1 / 1.3 W. At 25 C: total 3.7 / 3.5 / 3.4 W.
  - Start-up: output peak 82 V, MOSFET peak 96 A. Checked in ngspice, not yet run in LTspice.
- Converter with gate driver (2026-12-24, file Half_Bridge_with_Gate_Driver.asc; the same driver is now an option in the simulator webpage): NCP51530B behavioural model embedded in the file, VCC 12 V, bootstrap MURS120 + 5 ohm + 1 uF, gate resistors 5 ohm. The driver part is not final.
  - Steady state at 98 / 110 / 130 V: bootstrap voltage 10.7 to 10.8 V, gate 10.7 V (high side) and 12 V (low side), dead time left at the gates 1.03 / 1.46 / 2.0 us, loss per MOSFET 5.1 / 5.0 / 4.6 W at about 100 C, 0.18 W from the 12 V supply.
  - Cold start problem: the bootstrap capacitor charges only while the low side is on, so the high side first switches at about 38 us and the magnetizing current peaks at 7.6 A, against 1.6 A with the capacitor already charged. A real core would probably saturate. 2.2 ohm with 0.47 uF cuts the peak to 3.8 A, and to about 2.4 A with a 1 ms soft start as well. Four low-side pulses before the bus voltage arrives avoid it (1.6 A).
  - Checked in ngspice, not yet run in LTspice. The webpage agrees within about 1 % on peak output voltage and peak magnetizing current.
  - Half_Bridge_Driver_Spot.asc (2026-12-24): the same circuit with the built-in driver removed, so the NCP51530B symbol can be placed by hand. The open wire ends match that symbol: left HIN, LIN, GND, LO; right VB, HO, HB, VCC (top to bottom), pins 48 units apart, box 224 x 208 units. Pin to net: VCC = vcc, HIN = hin, LIN = lin, GND = ground, VB = vb, HO = high_out, HB = switch, LO = low_op. If the symbol's model starts its 10 us high-side timer at t = 0, expect First_HO of about 10 us and Im_peak of about 2.9 A.
- Desktop simulator 2.0.0 (2026-12-24): replaces the webpage and desktop 1.0 for this project. MOSFET datasheet PDFs are read on the computer and turned into models. The calculations match version 1 on 17 recorded cases, including this 750 W design with all three shortlisted MOSFETs. New effects: body-diode drop and reverse-recovery loss (only when leakage inductance is set), junction temperature from the losses, controller duty and frequency limits (SG3525A, TL494 listed).
- Vin min and max
- Ripple, efficiency, thermal and size targets
- Rectifier choice, parts already on hand
- Which parasitics to focus on (leakage inductance, Coss, layout, transformer capacitance)

## Derived results (98 to 130 V in, 50 V / 15 A out, 100 kHz)
| Quantity | Relation | Result |
|---|---|---|
| Turns ratio n = Ns/Np | Vout + 1 V = Vin x n x D, at 98 V and D = 0.4 | 1.3 |
| Duty per switch | 51 / (n x Vin) | 0.40 at 98 V, 0.34 at 115 V, 0.30 at 130 V |
| Primary on-state current | n x (13.5 to 16.5 A) | 17.5 to 21.5 A |
| MOSFET RMS current | from the on-state current and D | 12.4 A at 98 V, 10.7 A at 130 V |
| Primary RMS current | sqrt(2) x MOSFET RMS | 17.5 A at 98 V, 15.2 A at 130 V |
| Average input current | from the on-state current and D | 7.8 A at 98 V, 5.9 A at 130 V |
| Rectifier reverse voltage (center tap) | n x Vin | 169 V at 130 V |
| Output inductor for 3 A p-p | worst case at 130 V | about 33 uH |
