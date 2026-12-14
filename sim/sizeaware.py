"""Size-aware fleet planning and cost per trip for every fleet option.
Rides (groups) and their times come from the report engine's 7-seat plan at the operator setting (the fewest 7-seat vehicles
serving 95% of trips; same as sim/mixfleet.py). Rides are assigned in time order to the cheapest suitable vehicle
(enough seats, free and able to reach the pickup in time; ties to the nearest). A new vehicle is bought only when none can;
its size follows a purchasing rule. Several rules are tried and each is priced with the report's cost model
(fares/costmodel.py); single-size fleets come from sim/mixfleet.json."""
import json, os, sys, numpy as np, pandas as pd
sys.path.insert(0, '/home/claude/fares'); import costmodel as M
import skyler_engine as E
SKY = sys.argv[1]; OUT = sys.argv[2]
TARGET = 0.95
GRID0 = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grid_origin.json')))
def book(city, year):   # same as sim/mixfleet.py
    lon0, lat0 = GRID0[city]; kx = 69.172 * np.cos(np.radians(lat0)); ky = 69.0
    b = pd.read_csv(os.path.join(SKY, city, f'bob_{year}.csv')).reset_index(drop=True)
    b['ox_mi'] = (b.OLon - lon0) * kx; b['oy_mi'] = (b.OLat - lat0) * ky; b['dx_mi'] = (b.DLon - lon0) * kx; b['dy_mi'] = (b.DLat - lat0) * ky
    return b
FM = json.load(open('mixfleet.json'))
RULES = {'smallest model that fits': {1: 2, 2: 2, 3: 5, 4: 5, 5: 5, 6: 6, 7: 7}, '5-seat minimum': {1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 7, 7: 7},
         '2- and 7-seat only': {1: 2, 2: 2, 3: 7, 4: 7, 5: 7, 6: 7, 7: 7}, 'all 7-seat (same chaining)': {k: 7 for k in range(1, 8)}}
PRICE_ORDER = {2: 0, 5: 1, 6: 2, 7: 3}
def plan(vt, p, rule):
    vel = p['mph'] / 3600.0; dw = p['dwell_s']
    s = vt[vt.served].sort_values('start'); cap = np.zeros(0, int); free = np.zeros(0); x = np.zeros(0); y = np.zeros(0); vmt = np.zeros(0)
    for st, du, ox, oy, ex, ey, r, lm in zip(s.start.values, s.dur.values, s.ox.values, s.oy.values, s.ex.values, s.ey.values, s.riders.values, s.loaded_mi.values):
        ok = cap >= r
        if ok.any():
            d = 1.2 * np.hypot(x - ox, y - oy)   # road miles, as the engine (1.2 x straight line)
            feas = ok & (free + dw + d / vel <= st)
            if feas.any():
                score = np.where(feas, np.vectorize(PRICE_ORDER.get)(cap) * 1e6 + d, np.inf); v = int(np.argmin(score))
                vmt[v] += d[v] + lm; free[v] = st + du; x[v] = ex; y[v] = ey; continue
        cap = np.append(cap, rule[int(r)]); free = np.append(free, st + du); x = np.append(x, ex); y = np.append(y, ey); vmt = np.append(vmt, lm)
    counts = {int(k): int((cap == k).sum()) for k in [7, 6, 5, 2]}; vm = {int(k): float(vmt[cap == k].sum()) for k in [7, 6, 5, 2]}
    return counts, vm
rows = []
for c in ['mercer', 'montgomery']:
    R = {S['year']: S for S in json.load(open(os.path.join(SKY, c, 'results.json')))['stages']}
    for fr in [r for r in FM['rows'] if r['city'] == c]:
        y = fr['year']; S = R[y]; op = S['operator']; b = book(c, y); people = int(b.pid.nunique()); kio = S['kiosks_half_mile']
        p = {**E.BASE, **{k: op[k] for k in ['window_min', 'dwell_s', 'mph', 'walk_min', 'circuity']}, 'seats': 7}
        n7 = fr['models']['7']['fleet']; res, vt = E.simulate(b, n7, p, detail=True); served = int(res['trips_served'])
        out = dict(city=c, year=y, planned=fr['planned'], trips=len(b), people=people, kiosks=kio, options=[])
        for k in ['7', '6', '5', '2']:   # single-size fleets (each with its own grouping and fleet from mixfleet)
            m = fr['models'][k]; srv = round(m['served'] * len(b)); _, tot, cpt, be = M.cost(y, {int(k): m['fleet']}, {int(k): m['vmt']}, srv, people, kio)
            out['options'].append(dict(name=f'All {k}-seat' + (' (robotaxi)' if k == '2' else ''), vehicles={k: m['fleet']}, fleet=m['fleet'], capital=round(sum(m['fleet'] * M.A[y]['vehicle_price'] * M.RATIO[int(k)] for _ in [0])),
                                       annual=round(tot), cost_per_trip=round(cpt, 2), break_even=round(be, 2), served=m['served'], avo=m['avo'], rideshare=m['rideshare']))
        # right-sized mixed (from mixfleet): per-mile costs at the fleet-weighted size ratio
        mx = fr['mixed']; mix = {int(k): v for k, v in mx['mix'].items()}; w = sum(v * M.RATIO[s] for s, v in mix.items()) / max(sum(mix.values()), 1)
        _, tot, cpt, be = M.cost(y, mix, {7: mx['vmt'] * w}, round(mx['served'] * len(b)), people, kio)
        out['options'].append(dict(name='Mixed, right-sized 7-seat plan', vehicles={str(s): v for s, v in mix.items() if v}, fleet=sum(mix.values()), capital=round(sum(v * M.A[y]['vehicle_price'] * M.RATIO[s] for s, v in mix.items())),
                                   annual=round(tot), cost_per_trip=round(cpt, 2), break_even=round(be, 2), served=mx['served'], avo=mx['avo'], rideshare=mx['rideshare']))
        # size-aware plans under each purchasing rule
        for rn, rule in RULES.items():
            counts, vm = plan(vt, p, rule); loaded = float(vt[vt.served].loaded_mi.sum()); vmt = sum(vm.values())
            _, tot, cpt, be = M.cost(y, {s: v for s, v in counts.items() if v}, {s: v for s, v in vm.items() if v}, served, people, kio)
            out['options'].append(dict(name=f'Size-aware: {rn}', vehicles={str(s): v for s, v in counts.items() if v}, fleet=sum(counts.values()), capital=round(sum(v * M.A[y]['vehicle_price'] * M.RATIO[s] for s, v in counts.items())),
                                       annual=round(tot), cost_per_trip=round(cpt, 2), break_even=round(be, 2), served=round(served / len(b), 4),
                                       avo=round(float(vt[vt.served].direct_mi.sum()) / max(vmt, 1e-9), 3), rideshare=fr['models']['7']['rideshare']))
        best = min(out['options'], key=lambda o: o['cost_per_trip']); out['best'] = best['name']
        rows.append(out); print(c, y, 'best:', best['name'], best['vehicles'], f"${best['break_even']}", '| all-7:', next(o['break_even'] for o in out['options'] if o['name'] == 'All 7-seat'), flush=True)
        json.dump(dict(target=TARGET, ratio=M.RATIO, rows=rows), open(OUT, 'w'), indent=1)
print('DONE', flush=True)
