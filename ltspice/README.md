# LTspice circuits

Keep all files in one folder, so that LTspice finds the model and the symbols of the gate driver.

| File | What it simulates |
| --- | --- |
| `Half_Bridge_Ideal.asc` | The converter with ideal switches, diodes and transformer. Open loop: the duty cycle follows from the input voltage |
| `Half_Bridge_Ideal_Transient.asc` | The same converter started from 0 V output, 3 ms long |
| `Half_Bridge_IPP200N25N3G.asc` | IPP200N25N3 G in both positions, 10 V gate drive through 5 Ω, everything else ideal. The MOSFET model comes from LTspice's own library and is embedded in the file |
| `Half_Bridge_with_Gate_Driver.asc` | Adds an NCP51530B gate driver on 12 V, with a bootstrap supply (MURS120, 5 Ω, 1 µF) and 5 Ω gate resistors. The driver model is embedded in the file |
| `Half_Bridge_Driver_Spot.asc` | The same circuit with an empty place for the driver symbol |
| `NCP51530_half_bridge_test.asc` | Test circuit for the driver model alone |
| `NCP51530.lib`, `NCP51530A.asy`, `NCP51530B.asy` | Behavioural model of the onsemi NCP51530A and B with their symbols, from datasheet Rev. 6. Typical values at 25 °C only |

The ideal circuit uses a turns ratio of 1:1.3, 100 µH magnetising inductance, a 27 µH output inductor, 47 µF at the output
and a 3.33 Ω load (15 A). The later circuits are developed from it.

## Results

These were obtained with ngspice. The circuits have not been run in LTspice itself yet.

| Steady state | 98 V in | 110 V in | 130 V in |
| --- | --- | --- | --- |
| Output inductor ripple, peak to peak (ideal circuit) | 2.0 A | 2.8 A | 3.8 A |
| MOSFET current, RMS (ideal circuit) | 12.2 A | 11.5 A | 10.7 A |
| MOSFET current, peak (ideal circuit) | 21.7 A | 22.2 A | 22.9 A |
| Rectifier reverse voltage (ideal circuit) | 128 V | 144 V | 170 V |
| Loss per MOSFET at about 100 °C, without driver | 5.0 W | 4.7 W | 4.4 W |
| Loss per MOSFET at about 100 °C, with driver | 5.1 W | 5.0 W | 4.6 W |

- The switching part of these losses is a lower bound, because the circuits contain no package or layout inductance.
- Started from 0 V at full duty cycle, the ideal converter overshoots to about 84.5 V after 113 µs and settles within 0.85 ms.
- The driver has no interlock and adds no dead time. The controller signals have to provide it.
- In a cold start the bootstrap capacitor charges only while the low side is on. The high side first switches at about 38 µs
  and the magnetising current peaks at 7.6 A, compared with 1.6 A when the capacitor is already charged.
