# Village Speed Lab — Two-Minute Live Demo Script

Use the live deployed site: **https://niswan028.github.io/repo-1850/**

- **0:00–0:15 · Hook & Placement Question**  
  Show the top screen immediately.  
  *“On rural highways through Indian villages, placing a 30 km/h sign too close to a crossing forces sharp braking in mixed traffic. Village Speed Lab lets a road engineer test where that slowdown should begin before installing signs.”*

- **0:15–0:40 · Live Synchronized Animation**  
  Point to the three stacked lanes running on the **exact same vehicle arrivals**:  
  *“Top lane: no treatment — vehicles pass at ~79 km/h. Middle lane: late 45 m zone — brake lights flash red as riders slam below −3 m/s². Bottom lane: early staged advisory — smooth deceleration starting at 160 m.”*  
  Click **SUMO Parity (100%)** preset briefly so judges see the clean contrast (`0.0` abrupt braking early vs. `44.9` late in the browser exploratory model).

- **0:40–1:05 · Move the Advisory Start & Compliance**  
  Drag **Advisory start distance** down from `160 m` to `80 m` and click **Run Simulation**.  
  *“Watch required deceleration turn red at 3.54 m/s², the advisory marker slide toward the crossing, and abrupt braking jump sharply in both the cards and the speed-vs-distance plot.”*  
  Then mention partial compliance: drag compliance to **50%** (or note the default `80%` preset) to show that **non-compliant drivers keep p85 elevated** even with early signage.

- **1:05–1:25 · Candidate Sweep & Report Export**  
  Scroll to **Compare Candidate Advisory Start Distances**. Point out the abrupt-braking cliff below `~140–160 m`, click **Use 200 m**, then click **Export PDF / Report**.  
  *“An engineer gets a printable report with inputs, charts, trade-offs, limitations, and a field-validation checklist — no fake ‘safe to deploy’ badge.”*

- **1:25–1:45 · Separate Verified SUMO Benchmark**  
  Scroll to the blue **Verified Eclipse SUMO Benchmark** section.  
  *“We never mix browser calculations with SUMO output. Our audited 10-seed Eclipse SUMO 1.29.0 snapshot shows late 45 m averages 56.4 abrupt-braking vehicles (24.5 motorcycles), versus 0.6 early at 100% compliance — and click the 50% and 0% compliance tabs to see the real limit when drivers ignore signs.”*

- **1:45–2:00 · Honesty & Next Step**  
  *“These are synthetic simulation proxies — we do not claim lives saved or crash reduction. Next step: calibrate one real village crossing with a road authority before any physical pilot. Everything reproduces from `main` on GitHub.”*
