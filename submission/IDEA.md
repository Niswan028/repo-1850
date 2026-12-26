# Village Speed Lab — place the slowdown before the crossing

**Theme:** Safer Speeds on Rural Roads and Highways.

**Problem.** On rural roads through Indian villages, a fast approach can reach a pedestrian crossing before a driver has enough distance to slow smoothly. A sign placed too close to the crossing may lower speed only after abrupt braking, which is especially concerning in mixed traffic with two-wheelers.

**Solution.** Village Speed Lab is an open, reproducible decision prototype. The current simulator compares no intervention, a late 30 km/h zone and a staged upstream advisory on a synthetic sample site. The dashboard reports crossing speeds and harsh braking with explicit model assumptions. A future site-specific version would take measured approach geometry and traffic mix as inputs.

**Novelty.** The focus is the placement and shape of the speed transition, not another camera or generic violation detector. It lets judges inspect the trade-off between lower crossing speed and difficult braking under the same traffic demand. The prototype is intentionally transparent and reproducible from the repository.

**Road users and place.** Village crossings on rural highways, with focus on motorcycle riders, pedestrians and mixed vehicle traffic. Pedestrian injury is the intended eventual safety outcome; the current simulator does not estimate it.

**Impact and evidence.** The supplied challenge brief says 70.8% of 2024 road deaths occurred in rural areas and overspeeding was linked to roughly 70% of crashes. In ten seeded synthetic runs, the late treatment averaged 30.17 km/h near the crossing and 56 vehicles with abrupt braking; the early advisory averaged 30.86 km/h and 2.2 vehicles with abrupt braking per run. The early advisory assumes full compliance. These outputs are not a measured crash reduction and should not be converted into lives saved.

**Feasibility.** The software runs today with open-source Eclipse SUMO and hosts as a static web dashboard. A practical pilot would require traffic counts, speed measurements, geometry, compliance observations and engineering approval. The eventual physical intervention could use reflective signs and markings, with cost estimated site by site.
