"""Fleet by vehicle size. For each team book and seat count (7, 6, 5, 2), the report's engine (skyler_engine) at the
operator setting finds the smallest fleet serving at least TARGET of trips (binary search). The mixed fleet takes the
7-seat plan and gives each vehicle the smallest model that fits the largest group it carries, so service is unchanged.
Start-up cost = vehicles x price; 7-seat prices follow the report's cost model (build/finance.py)."""
import json, os, sys, numpy as np, pandas as pd
import skyler_engine as E
OUT = sys.argv[1]; SKY = sys.argv[2]   # Skyler's model outputs folder (out/)
TARGET = 0.95
GRID0 = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grid_origin.json')))
PRICE7 = {2026: 120_000, 2027: 80_000, 2028: 55_000, 2030: 35_000}
RATIO = {7: 1.00, 6: 0.93, 5: 0.85, 2: 0.60}   # price relative to the 7-seat vehicle (assumption)
def book(city, year):
    lon0, lat0 = GRID0[city]; kx = 69.172 * np.cos(np.radians(lat0)); ky = 69.0
    b = pd.read_csv(os.path.join(SKY, city, f'bob_{year}.csv')).reset_index(drop=True)
    b['ox_mi'] = (b.OLon - lon0) * kx; b['oy_mi'] = (b.OLat - lat0) * ky; b['dx_mi'] = (b.DLon - lon0) * kx; b['dy_mi'] = (b.DLat - lat0) * ky
    return b
def stats(res, vt):
    s = vt[vt.served]; riders = int(s.riders.sum()); shared = int(s.riders[s.riders >= 2].sum())
    return dict(fleet=res['fleet'], served=round(res['share_served'], 4), avo=round(res['avo_with_empty'], 3), avo_loaded=round(res['avo'], 3),
                riders_per_ride=round(res['riders_per_departure'], 3), rideshare=round(shared / max(riders, 1), 4), wait=round(res['wait_avg_min'], 2),
                empty_share=round(res['empty_share'], 4), vmt=round(res['vmt']))
def min_fleet(b, p, start):
    lo, hi = 1, max(2, start)
    while E.simulate(b, hi, p)['share_served'] < TARGET: lo, hi = hi, hi * 2
    while hi - lo > max(1, hi // 200):   # 0.5% resolution on big fleets
        mid = (lo + hi) // 2
        if E.simulate(b, mid, p)['share_served'] >= TARGET: hi = mid
        else: lo = mid
    return hi
rows = []
for city in ['mercer', 'montgomery']:
    R = json.load(open(os.path.join(SKY, city, 'results.json')))
    for S in R['stages']:
        y = S['year']; op = S['operator']; b = book(city, y)
        base = {**E.BASE, **{k: op[k] for k in ['seats', 'window_min', 'dwell_s', 'mph', 'walk_min', 'circuity']}}
        out = dict(city=city, year=y, planned=S['fleet'], trips=len(b), models={})
        for seats in [7, 6, 5, 2]:
            p = {**base, 'seats': seats}; n = min_fleet(b, p, S['fleet'])
            res, vt = E.simulate(b, n, p, detail=True); st = stats(res, vt)
            st['price'] = int(PRICE7[y] * RATIO[seats]); st['cost'] = st['price'] * n; out['models'][str(seats)] = st
            if seats == 7:   # right-size each vehicle of the 7-seat plan to the largest group it carries
                mx = vt[vt.served].groupby('veh').riders.max()
                cls = mx.apply(lambda r: 2 if r <= 2 else 5 if r <= 5 else 6 if r <= 6 else 7)
                mix = {str(c): int((cls == c).sum()) for c in [7, 6, 5, 2]}; idle = n - int(len(mx)); mix['2'] += idle   # unused vehicles: smallest model
                out['mixed'] = dict(fleet=n, mix=mix, cost=int(sum(mix[k] * PRICE7[y] * RATIO[int(k)] for k in mix)), **{k: st[k] for k in ['served', 'avo', 'avo_loaded', 'riders_per_ride', 'rideshare', 'wait', 'empty_share', 'vmt']})
            print(city, y, f'{seats}-seat', n, 'vehicles', st['served'], 'AVO', st['avo'], 'share', st['rideshare'], flush=True)
        rows.append(out); json.dump(dict(target=TARGET, price7=PRICE7, ratio=RATIO, rows=rows), open(OUT, 'w'), indent=1)
print('DONE', flush=True)
