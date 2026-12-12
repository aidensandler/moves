"""One-at-a-time sensitivity of a BoB to the handout's operating parameters."""
import sys, json, pandas as pd
from vop import run
bob, fleet, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
B = pd.read_csv(bob); base = dict(speed=18.0, cap=4, circ=0.2, dwell=60, window=5, cell=0.25, max_wait=15)
grid = dict(cell=[0.05, 0.1, 0.25], cap=[2, 3, 4, 5, 6, 7], circ=[0.0, 0.1, 0.2, 0.3], speed=[10.0, 14.0, 18.0, 24.0], dwell=[30, 60, 120], window=[0, 5, 10])
rows = []
for k, vals in grid.items():
    for v in vals:
        p = dict(base); p[k] = v; s = run(B, fleet, **p)['stats']
        rows.append(dict(parameter=k, value=v, **{x: s[x] for x in ['served_share', 'trips_per_vehicle', 'avo', 'avg_wait_min', 'deadhead_share']})); print(rows[-1], flush=True)
pd.DataFrame(rows).to_csv(out, index=False)
