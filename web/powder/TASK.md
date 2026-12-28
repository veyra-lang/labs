# Edit one part of Last Light

Try a gentler practice route. Only in practice, reduce the penalty for missing a gate. After crossing outside an opening, retain three quarters of speed. Races and pilot runs keep their original penalty.

Edit **crossGate** in **last-light.vey**. Add a test comparing the same miss in both modes. Keep the existing five controls, slope layout, command encoding, recording verification and all original tests. Check a jump and a branch as well as a straight run. Use **node build.mjs --test** and then **node build.mjs**. Inspect the result in **index.html** at a phone width.

The simulation runs at sixty steps per second. Use the existing **mode**, **TRAIN**, **speed** and **gate** declarations. Keep the rule in Veyra. The browser only needs an updated explanation of the practice penalty in both languages.
