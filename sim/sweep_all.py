"""Performance vs. each operating parameter (one at a time), for every fleet and several BoBs."""
import json, pandas as pd, time
from vop import run
BASE = dict(speed=18.0, cap=4, circ=0.2, dwell=60, window=5, cell=0.25, max_wait=15)
GRID = dict(cell=[0.05, 0.10, 0.15, 0.20, 0.25],            # 1- to 5-minute walk at 3 mph
            cap=[2, 3, 4, 5, 6, 7], circ=[0.0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30],
            speed=[10.0, 12.0, 14.0, 16.0, 18.0, 20.0, 22.0, 24.0], dwell=[30, 60, 90, 120], window=[0, 2, 4, 6, 8, 10])
DAYS = ['Mon', 'Wed', 'Fri', 'Sat']; rows = []; T0 = time.time()
for fl in [20, 200, 500, 2000]:
    for day in DAYS:
        B = pd.read_csv(f'bob/BoB_{day}_{fl}.csv')
        for k, vals in GRID.items():
            for v in vals:
                p = dict(BASE); p[k] = v; s = run(B, fl, stats_only=True, **p)['stats']
                rows.append(dict(fleet=fl, day=day, parameter=k, value=v, **{x: s[x] for x in ['served_share', 'trips_per_vehicle', 'avo', 'avg_wait_min', 'p95_wait_min', 'deadhead_share', 'served', 'trips']}))
        pd.DataFrame(rows).to_csv('sweep_all.csv', index=False); print(fl, day, round(time.time()-T0), flush=True)
json.dump(rows, open('sweep_all.json', 'w'))
print('DONE', flush=True)
