"""Turn the Team 12 report's main Books of Business into app replay files.

Re-runs Skyler's engine (skyler_engine.py, unchanged copy of build/engine.py) on each stage's main highest-need book
at that stage's operator setting from out/<city>/results.json, keeping who rides in each group, then rebuilds every
vehicle's day as empty and loaded legs in the app's format. Results reproduce Table S.1 of the report.
Usage: python report_scenarios.py <path to Skyler's out/ folder> <output dir>
"""
import sys, os, json, gzip, numpy as np, pandas as pd
import skyler_engine as E
GRID0 = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grid_origin.json')))

CENTER = {'mercer': (-74.6593, 40.3487), 'montgomery': (-75.2905, 40.0068)}
STAGE = {'mercer': {2026: 'Princeton core', 2027: 'Greater Princeton', 2028: 'Route 1 corridor', 2030: 'All of Mercer'},
         'montgomery': {2026: 'Ardmore core', 2027: 'Main Line and King of Prussia', 2028: 'Main Line to Norristown', 2030: 'Southeastern Montgomery'}}

def build(city, S, outroot):
    year, fleet = S['year'], S['fleet']; op = S['operator']
    p = {**E.BASE, **{k: op[k] for k in ['seats', 'window_min', 'dwell_s', 'mph', 'walk_min', 'circuity']}}
    lon0, lat0 = GRID0[city]  # the engine's local-mile grid is anchored at the mean trip origin (build/prep2.py)
    kx = 69.172*np.cos(np.radians(lat0)); ky = 69.0
    b = pd.read_csv(os.path.join(outroot, city, f'bob_{year}.csv')).reset_index(drop=True)
    b['ox_mi'] = (b.OLon-lon0)*kx; b['oy_mi'] = (b.OLat-lat0)*ky; b['dx_mi'] = (b.DLon-lon0)*kx; b['dy_mi'] = (b.DLat-lat0)*ky
    res, vt = E.simulate(b, fleet, p, detail=True)
    side = p['walk_min']*0.1; vel = p['mph']/3600.0; dw = p['dwell_s']
    _, _, oxc, oyc = E._cells(b.ox_mi.values, b.oy_mi.values, side); _, _, dxc, dyc = E._cells(b.dx_mi.values, b.dy_mi.values, side)
    ll = lambda x, y: (round(float(lat0+y/ky), 5), round(float(lon0+x/kx), 5))
    # replay dispatch exactly as the engine did (same seed, same request order) to recover empty legs
    rng = np.random.default_rng(0); start_k = rng.choice(len(vt), size=fleet, replace=len(vt) < fleet)
    px = vt.ox.values[start_k].astype(float); py = vt.oy.values[start_k].astype(float); free = np.zeros(fleet)
    n = len(b); pick = np.full(n, -1.0); drop = np.full(n, -1.0); veh_of = np.full(n, -1); legs = []
    for i in np.argsort(vt.req.values, kind='stable'):
        g = vt.iloc[i]
        if not g.served: continue
        v = int(g.veh); d = E._road(px[v], py[v], g.ox, g.oy); go = max(free[v], g.req)
        if d > 1e-6: legs.append([v, int(go), int(go+d/vel), *ll(px[v], py[v]), *ll(g.ox, g.oy), 0, []])
        t = g.start + dw; mem = list(g.members); x, y = g.ox, g.oy
        for m in mem: pick[m] = g.start; veh_of[m] = v
        order, at, tot, stops = E._route(g.ox, g.oy, [dxc[m] for m in mem], [dyc[m] for m in mem])
        onboard = list(mem)
        for k in order:
            m = mem[k]; step = E._road(x, y, dxc[m], dyc[m])
            if step > 1e-9:
                legs.append([v, int(t), int(t+step/vel), *ll(x, y), *ll(dxc[m], dyc[m]), 1, [int(r) for r in onboard]]); t += step/vel + dw
                x, y = dxc[m], dyc[m]
            drop[m] = t - dw; onboard.remove(m)
        free[v] = g.start + g.dur; px[v] = g.ex; py[v] = g.ey
    served = pick >= 0; wait = (pick[served] - b.dep.values[served])/60
    L = np.array([[l[1], l[2], len(l[8]), l[7]] for l in legs]); cap = int(p['seats'])
    busy = np.zeros(288, int)
    for v in range(fleet):
        s5 = set()
        for l in legs:
            pass
    vb = [set() for _ in range(288)]
    for l in legs:
        for s5 in range(int(l[1]//300), min(int(l[2]//300), 287)+1): vb[s5].add(l[0])
    occ = {str(k): float(((L[:, 1]-L[:, 0])*(L[:, 2] == k)).sum()/3600) for k in range(cap+1)}
    hr = lambda a: np.bincount((a//3600).astype(int) % 24, minlength=24).tolist()
    stats = dict(trips=n, served=int(served.sum()), unserved=int(n-served.sum()), served_share=round(float(res['share_served']), 4), groups=len(vt),
                 groups_served=int(vt.served.sum()), avo=round(float(res['riders_per_departure']), 3), trips_per_vehicle=round(float(res['trips_per_veh']), 1),
                 vehicle_miles_occupied=round(float(res['vmt']*(1-res['empty_share'])), 1), vehicle_miles_deadhead=round(float(res['vmt']*res['empty_share']), 1),
                 passenger_miles=round(float(res['pmt']), 1), deadhead_share=round(float(res['empty_share']), 4), avg_wait_min=round(float(res['wait_avg_min']), 2),
                 p95_wait_min=round(float(np.percentile(wait, 95)), 2) if len(wait) else 0, peak_vehicles_busy=int(max(len(s) for s in vb)),
                 vehicles_busy_5min=[len(s) for s in vb], hourly_requests=hr(b.dep.values), hourly_served=hr(b.dep.values[served]), occupancy_hours=occ,
                 by_tier={'0': dict(trips=n, served=int(served.sum()))},
                 report=dict(avo_all_miles=round(float(res['avo_with_empty']), 3), avo_loaded=round(float(res['avo']), 3), wait_p90_min=round(float(res['wait_p90_min']), 2)))
    trips = dict(name=[f'Person {int(x) % 1000000:06d}' for x in b.pid], age=[-1]*n, female=[-1]*n, tier=[0]*n, o=b.OName.fillna('').str.title().tolist(),
                 d=b.DName.fillna('').str.title().tolist(), school=['']*n, pav=b.p_av.round(3).tolist(), req=b.dep.astype(int).tolist(),
                 pick=np.round(pick).astype(int).tolist(), drop=np.round(drop).astype(int).tolist(), veh=veh_of.tolist(),
                 olat=[ll(x, y)[0] for x, y in zip(oxc, oyc)], olon=[ll(x, y)[1] for x, y in zip(oxc, oyc)],
                 dlat=[ll(x, y)[0] for x, y in zip(dxc, dyc)], dlon=[ll(x, y)[1] for x, y in zip(dxc, dyc)])
    meta = dict(fleet=fleet, source='report', city=city, year=year, stage=STAGE[city][year], center=list(CENTER[city]),
                params=dict(speed_mph=p['mph'], capacity=cap, circuity=p['circuity'], dwell_s=p['dwell_s'], window_min=p['window_min'], cell_mi=side, max_wait_min=E.MAX_LATE/60))
    return dict(meta=meta, stats=stats, trips=trips, legs=legs)

if __name__ == '__main__':
    outroot, dest = sys.argv[1], sys.argv[2]; os.makedirs(dest, exist_ok=True); rows = []
    for city in ['mercer', 'montgomery']:
        for S in json.load(open(os.path.join(outroot, city, 'results.json')))['stages']:
            sc = build(city, S, outroot)
            with gzip.open(os.path.join(dest, f"R_{city}_{S['year']}.jsonz"), 'wt', compresslevel=9) as f: json.dump(sc, f, separators=(',', ':'))
            s = sc['stats']; rows.append(dict(source='report', city=city, year=S['year'], stage=sc['meta']['stage'], fleet=S['fleet'],
                **{k: s[k] for k in ['trips', 'served', 'served_share', 'trips_per_vehicle', 'avo', 'avg_wait_min', 'deadhead_share']}, avo_all_miles=s['report']['avo_all_miles']))
            print(city, S['year'], 'served', s['served_share'], 'report', round(S['operator']['share_served'], 4), 'wait', s['avg_wait_min'], 'AVO all miles', s['report']['avo_all_miles'], 'legs', len(sc['legs']), flush=True)
    json.dump(rows, open(os.path.join(dest, 'report_scenarios.json'), 'w'), indent=1)
