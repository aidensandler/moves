"""Vehicle Operating Plan (VOP) simulator for a Book-of-Business.

1. Walk aggregation: every origin/destination is snapped to the centre of a square cell (side = cell_mi).
2. Ride-sharing groups (nGT): trips leaving the same origin cell within `window_min` minutes share a vehicle
   if capacity allows and every rider's in-vehicle distance <= (1 + circuity) x their direct distance.
   Children (under 18) only ride with children; adults only with adults.
3. Dispatch: groups in departure order are given to the vehicle that can reach the pickup soonest.
   If no vehicle arrives within `max_wait_min`, the group is not served.
Distances are 1.2 x Cartesian miles at constant `speed_mph`.

Usage: python vop.py BoB.csv out.json [--speed 18 --cap 4 --circ 0.2 --dwell 60 --window 5 --cell 0.25 --fleet 20]
"""
import argparse, json, numpy as np, pandas as pd

MI_LAT, MI_LON = 69.0, 53.0   # miles per degree near 40 N


def run(bob, fleet, speed=18.0, cap=4, circ=0.20, dwell=60, window=5, cell=0.25, max_wait=15, seed=1, stats_only=False):
    rng = np.random.default_rng(seed)
    B = bob.reset_index(drop=True).copy(); n = len(B)
    lat0, lon0 = 40.0, -75.3
    def snap(la, lo):
        gx = np.floor((lo-lon0)*MI_LON/cell); gy = np.floor((la-lat0)*MI_LAT/cell)
        return gx.astype(np.int64), gy.astype(np.int64), lat0+(gy+.5)*cell/MI_LAT, lon0+(gx+.5)*cell/MI_LON
    ogx, ogy, B['pLat'], B['pLon'] = snap(B.oLat.values, B.oLon.values)
    _, _, B['xLat'], B['xLon'] = snap(B.dLat.values, B.dLon.values)
    B['ocell'] = ogx*100000+ogy
    dist = lambda a, b, c, d: 1.2*np.hypot((c-a)*MI_LAT, (d-b)*MI_LON)
    B['direct'] = np.maximum(dist(B.pLat, B.pLon, B.xLat, B.xLon), 0.05)
    B['child'] = B.Age < 18
    vel = speed/3600.0   # miles per second
    # ---------- 1. ride-sharing groups ----------
    XL, XO, PL, PO, DIR = B.xLat.values, B.xLon.values, B.pLat.values, B.pLon.values, B.direct.values
    OC, CH, OT = B.ocell.values, B.child.values, B.oTime.values
    order = np.lexsort((OT, CH, OC))
    def feasible(members):
        o = members[0]; pl, po = PL[o], PO[o]
        seq = sorted(members, key=lambda r: (XL[r]-pl)**2*MI_LAT**2+(XO[r]-po)**2*MI_LON**2)
        cum = 0.0; la, lo = pl, po
        for r in seq:
            cum += 1.2*np.hypot((XL[r]-la)*MI_LAT, (XO[r]-lo)*MI_LON); la, lo = XL[r], XO[r]
            if cum > (1+circ)*DIR[r] + 1e-9: return None
        return seq
    groups = []; cur = None
    for i in order:
        if cur and OC[i] == OC[cur['m'][0]] and CH[i] == CH[cur['m'][0]] and OT[i] <= cur['t0']+window*60 and len(cur['m']) < cap:
            seq = feasible(cur['m']+[i])
            if seq is not None:
                cur['m'].append(i); cur['seq'] = seq; continue
        if cur: groups.append(cur)
        cur = {'m': [i], 't0': OT[i], 'seq': [i]}
    if cur: groups.append(cur)
    for g in groups: g['dep'] = max(OT[m] for m in g['m'])
    groups.sort(key=lambda g: g['dep'])
    # ---------- 2. dispatch ----------
    first = groups[:max(fleet, 1)]
    start = rng.choice(len(first), fleet, replace=len(first) < fleet)
    vlat = np.array([PL[first[s]['m'][0]] for s in start]); vlon = np.array([PO[first[s]['m'][0]] for s in start])
    vfree = np.zeros(fleet)
    legs = []; pick = np.full(n, -1.0); drop = np.full(n, -1.0); veh_of = np.full(n, -1); served = np.zeros(n, bool)
    vm_occ = np.zeros(fleet); vm_dead = np.zeros(fleet); pm = 0.0; ngroups_served = 0
    for g in groups:
        o = g['m'][0]; tdep = g['dep']; pla, plo = PL[o], PO[o]
        dh = 1.2*np.hypot((pla-vlat)*MI_LAT, (plo-vlon)*MI_LON); earliest = vfree + dh/vel
        v = int(np.argmin(earliest + 1e-3*dh))
        if earliest[v] > tdep + max_wait*60: continue
        tpick = max(earliest[v], tdep)
        leave = max(vfree[v], tpick - dh[v]/vel)
        if dh[v] > 0.01:
            legs.append([v, int(leave), int(leave+dh[v]/vel), round(float(vlat[v]), 5), round(float(vlon[v]), 5), round(float(pla), 5), round(float(plo), 5), 0, []])
            vm_dead[v] += dh[v]
        t = tpick + dwell; la, lo = pla, plo; onboard = list(g['seq'])
        for m in g['m']: pick[m] = tpick; veh_of[m] = v; served[m] = True
        for r in g['seq']:
            d = 1.2*np.hypot((XL[r]-la)*MI_LAT, (XO[r]-lo)*MI_LON); t1 = t + d/vel
            legs.append([v, int(t), int(t1), round(float(la), 5), round(float(lo), 5), round(float(XL[r]), 5), round(float(XO[r]), 5), 1, [int(x) for x in onboard]])
            vm_occ[v] += d; pm += d*len(onboard); drop[r] = t1; onboard.remove(r); t = t1 + dwell; la, lo = XL[r], XO[r]
        vfree[v] = t; vlat[v] = la; vlon[v] = lo; ngroups_served += 1
    # ---------- stats ----------
    wait = (pick[served]-B.oTime.values[served])/60
    hr_req = np.bincount((B.oTime.values//3600).astype(int), minlength=24); hr_srv = np.bincount((B.oTime.values[served]//3600).astype(int), minlength=24)
    L = np.array([[l[1], l[2], len(l[8])] for l in legs]) if legs else np.zeros((0, 3))
    occ_time = {str(k): float(((L[:, 1]-L[:, 0])*(L[:, 2] == k)).sum()/3600) for k in range(cap+1)} if len(L) else {}
    busy = np.zeros(288)
    for l in legs:
        busy[int(l[1]//300) % 288:int(l[2]//300) % 288+1] += 0  # placeholder for shape
    vb = {}
    for l in legs:
        for s in range(int(l[1]//300), min(int(l[2]//300), 287)+1): vb.setdefault(s, set()).add(l[0])
    busy = [len(vb.get(s, ())) for s in range(288)]
    tiers = B.Tier.values
    stats = dict(trips=int(n), served=int(served.sum()), unserved=int(n-served.sum()), served_share=round(served.mean(), 4), groups=len(groups), groups_served=ngroups_served,
                 avo=round(served.sum()/max(ngroups_served, 1), 3), trips_per_vehicle=round(served.sum()/fleet, 1),
                 vehicle_miles_occupied=round(vm_occ.sum(), 1), vehicle_miles_deadhead=round(vm_dead.sum(), 1), passenger_miles=round(pm, 1),
                 deadhead_share=round(vm_dead.sum()/max(vm_occ.sum()+vm_dead.sum(), 1e-9), 4), avg_wait_min=round(float(wait.mean()), 2) if len(wait) else 0,
                 p95_wait_min=round(float(np.percentile(wait, 95)), 2) if len(wait) else 0, peak_vehicles_busy=int(max(busy)), vehicles_busy_5min=busy,
                 hourly_requests=hr_req.tolist(), hourly_served=hr_srv.tolist(), occupancy_hours=occ_time,
                 by_tier={str(t): dict(trips=int((tiers == t).sum()), served=int((served & (tiers == t)).sum())) for t in (1, 2, 3, 4)})
    if stats_only: return dict(stats=stats)
    trips = dict(name=(B.FirstName.str.title()+' '+B.LastName.str.title()).tolist(), age=B.Age.astype(int).tolist(), female=B.Female.astype(bool).astype(int).tolist(),
                 tier=B.Tier.astype(int).tolist(), o=B.oPurpose.tolist(), d=B.dPurpose.tolist(), school=B.WorkSchoolName.fillna('').tolist(),
                 req=B.oTime.astype(int).tolist(), pick=np.round(pick).astype(int).tolist(), drop=np.round(drop).astype(int).tolist(), veh=veh_of.tolist(),
                 olat=B.pLat.round(5).tolist(), olon=B.pLon.round(5).tolist(), dlat=B.xLat.round(5).tolist(), dlon=B.xLon.round(5).tolist())
    return dict(stats=stats, trips=trips, legs=legs)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('bob'); ap.add_argument('out')
    for k, v in dict(speed=18.0, cap=4, circ=0.2, dwell=60, window=5, cell=0.25, fleet=20, maxwait=15).items(): ap.add_argument('--'+k, type=type(v), default=v)
    a = ap.parse_args(); B = pd.read_csv(a.bob)
    R = run(B, a.fleet, a.speed, a.cap, a.circ, a.dwell, a.window, a.cell, a.maxwait)
    R['meta'] = dict(params=dict(speed_mph=a.speed, capacity=a.cap, circuity=a.circ, dwell_s=a.dwell, window_min=a.window, cell_mi=a.cell, max_wait_min=a.maxwait), fleet=a.fleet)
    R['trips']['name'] = [n if isinstance(n, str) else f'Rider {i + 1}' for i, n in enumerate(R['trips']['name'])]
    json.dump(R, open(a.out, 'w'), separators=(',', ':'), allow_nan=False)   # strict JSON: browsers reject NaN
    print(json.dumps({k: v for k, v in R['stats'].items() if not isinstance(v, (list, dict))}))
