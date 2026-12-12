"""Generic myCityMOVES engine (v2): kiosk aggregation, ride-share pooling, fleet dispatch.

All six levers in the F26 final-project spec are parameters of `simulate`:
  walk_min   walk aggregation: kiosk cell side = walk_min x 0.1 mi (1 min -> 0.1 mi, 5 min -> 0.5 mi pixel,
             i.e. the walk from a cell edge to its kiosk at 3 mph)
  seats      vehicle capacity, 2..7
  circuity   ride-sharing inconvenience: each rider's in-vehicle miles <= (1 + circuity) x their direct miles, 0..0.30
  mph        constant vehicle speed on distance = 1.2 x Cartesian, 10..24 mph
  dwell_s    pickup and drop-off dwell per stop, 30..120 s
  window_min pickup time window (departure delay a group may wait for co-riders), 0..10 min

Trips carry exact origin/destination coordinates in local miles (x, y). A trip's kiosk is the center of the
cell containing its end. Pooling is the aTaxi kiosk method: at each origin kiosk, the earliest unassigned rider
opens a vehicle trip. Later riders leaving that kiosk inside the window join if a seat is free and the
nearest-first drop-off route keeps every rider within the circuity limit. The group leaves when full or when
the window closes. Dispatch: in time order, the vehicle able to reach the kiosk first takes the group, if it
gets there within MAX_LATE of the departure; otherwise the group is lost.
"""
import numpy as np, pandas as pd

MAX_LATE = 600.0
BASE = dict(walk_min=5, seats=4, circuity=0.2, mph=20, dwell_s=60, window_min=5)  # same as run2.BASE


def _cells(x, y, side):
    cx = np.floor(x / side); cy = np.floor(y / side)
    return cx, cy, (cx + 0.5) * side, (cy + 0.5) * side


def _road(ax, ay, bx, by):
    return 1.2 * np.hypot(bx - ax, by - ay)


def _route(ox, oy, dxs, dys):
    """Nearest-first drop-off order; returns order, miles to each rider's stop, total miles, number of stops."""
    left = list(range(len(dxs))); x, y = ox, oy; cum = 0.0; at = [0.0] * len(dxs); order = []; stops = 0
    while left:
        i = min(left, key=lambda k: (dxs[k] - x) ** 2 + (dys[k] - y) ** 2)
        step = _road(x, y, dxs[i], dys[i])
        if step > 1e-9:
            stops += 1
        cum += step; at[i] = cum; order.append(i); left.remove(i); x, y = dxs[i], dys[i]
    return order, at, cum, max(stops, 1)


def pool(book, p):
    side = p["walk_min"] * 0.1
    ocx, ocy, oxc, oyc = _cells(book.ox_mi.values, book.oy_mi.values, side)
    _, _, dxc, dyc = _cells(book.dx_mi.values, book.dy_mi.values, side)
    direct = np.maximum(_road(oxc, oyc, dxc, dyc), 0.25)
    b = pd.DataFrame({"okey": ocx * 100000 + ocy, "dep": book.dep.values, "oxc": oxc, "oyc": oyc, "dxc": dxc, "dyc": dyc,
                      "direct": direct, "i": np.arange(len(book))}).sort_values(["okey", "dep"])
    win = p["window_min"] * 60.0; seats = int(p["seats"]); lim = 1.0 + p["circuity"]
    rows = []; wait = np.zeros(len(book)); ride = np.zeros(len(book)); dmi = direct
    for _, g in b.groupby("okey", sort=False):
        dep = g.dep.values; dx = g.dxc.values; dy = g.dyc.values; dr = g.direct.values; idx = g.i.values
        ox, oy = g.oxc.values[0], g.oyc.values[0]
        used = np.zeros(len(g), bool)
        for a in range(len(g)):
            if used[a]:
                continue
            grp = [a]; used[a] = True
            j = a + 1
            while seats > 1 and j < len(g) and dep[j] <= dep[a] + win and len(grp) < seats:
                if not used[j]:
                    cand = grp + [j]
                    _, at, _, _ = _route(ox, oy, [dx[k] for k in cand], [dy[k] for k in cand])
                    if all(at[n] <= lim * dr[k] + 1e-9 for n, k in enumerate(cand)):
                        grp = cand; used[j] = True
                j += 1
            # the group leaves when the vehicle is full, otherwise when the window that the first rider opened closes
            # (a lone rider also waits out the window, because the operator cannot know nobody else will come)
            full = len(grp) == seats
            leave = dep[grp[-1]] if full else dep[a] + (win if seats > 1 else 0)
            leave = max(leave, dep[grp[-1]])
            order, at, tot, stops = _route(ox, oy, [dx[k] for k in grp], [dy[k] for k in grp])
            for n, k in enumerate(grp):
                wait[idx[k]] = leave - dep[k]; ride[idx[k]] = at[n]
            last = grp[order[-1]]
            dur = tot / p["mph"] * 3600 + (1 + stops) * p["dwell_s"]
            rows.append((leave, dep[a], ox, oy, dx[last], dy[last], tot, len(grp), float(sum(dr[k] for k in grp)), stops, dur,
                         tuple(int(idx[k]) for k in grp)))
    vt = pd.DataFrame(rows, columns=["t", "req", "ox", "oy", "ex", "ey", "loaded_mi", "riders", "direct_mi", "stops", "dur", "members"])
    return vt.sort_values("t", kind="stable").reset_index(drop=True), wait, ride, dmi


def dispatch(vt, fleet, p, seed=0):
    """Real-time dispatch: a vehicle is sent when the group's first rider requests (time `req`), never earlier.
    Vehicles start the day parked at kiosks drawn in proportion to where rides begin."""
    rng = np.random.default_rng(seed)
    start_k = rng.choice(len(vt), size=fleet, replace=len(vt) < fleet)
    px = vt.ox.values[start_k].astype(float); py = vt.oy.values[start_k].astype(float)
    free = np.zeros(fleet); mph = p["mph"]
    n = len(vt); served = np.zeros(n, bool); late = np.zeros(n); empty = np.zeros(n); start = np.full(n, np.nan); veh = np.full(n, -1)
    busy = np.zeros(fleet)
    T = vt.t.values; Q = vt.req.values; OX = vt.ox.values; OY = vt.oy.values; EX = vt.ex.values; EY = vt.ey.values; DUR = vt.dur.values
    order = np.argsort(Q, kind="stable")  # decide in the order requests arrive
    for i in order:
        d = _road(px, py, OX[i], OY[i]); drive = d / mph * 3600
        arrive = np.maximum(np.maximum(free, Q[i]) + drive, T[i])
        # earliest arrival wins; among vehicles that can all be there on time, send the nearest one
        cand = np.flatnonzero(arrive <= arrive.min() + 1e-9)
        v = int(cand[np.argmin(d[cand])])
        if arrive[v] - T[i] > MAX_LATE:
            continue
        served[i] = True; late[i] = arrive[v] - T[i]; empty[i] = d[v]; start[i] = arrive[v]; veh[i] = v
        free[v] = arrive[v] + DUR[i]; px[v] = EX[i]; py[v] = EY[i]; busy[v] += DUR[i] + drive[v]
    return served, late, empty, start, veh, busy


def simulate(book, fleet, p=None, detail=False):
    p = {**BASE, **(p or {})}
    vt, wait, ride, direct = pool(book, p)
    served, late, empty, start, veh, busy = dispatch(vt, fleet, p)
    s = vt[served]; pts = int(s.riders.sum())
    loaded = float(s.loaded_mi.sum()); emp = float(empty[served].sum()); pmt = float(s.direct_mi.sum())
    members = np.array([m for ms in s.members for m in ms], dtype=int)
    w = wait[members] + np.repeat(late[served], s.riders.values) if len(members) else np.array([0.0])
    circ = ride[members] / direct[members] if len(members) else np.array([1.0])
    res = dict(fleet=fleet, **p, book_trips=len(book), book_people=int(book.pid.nunique()),
               trips_served=pts, share_served=pts / max(len(book), 1), vehicle_trips=int(served.sum()),
               riders_per_departure=pts / max(int(served.sum()), 1),
               avo=pmt / max(loaded, 1e-9), avo_with_empty=pmt / max(loaded + emp, 1e-9),
               pmt=pmt, vmt=loaded + emp, empty_share=emp / max(loaded + emp, 1e-9),
               trips_per_veh=pts / fleet, vmt_per_veh=(loaded + emp) / fleet, busy_hr_per_veh=float(busy.mean() / 3600),
               wait_avg_min=float(np.mean(w) / 60), wait_p90_min=float(np.percentile(w, 90) / 60),
               circuity_avg=float(np.mean(circ)), circuity_p90=float(np.percentile(circ, 90)))
    if detail:
        return res, vt.assign(served=served, start=start, empty_mi=empty, late=late, veh=veh)
    return res
