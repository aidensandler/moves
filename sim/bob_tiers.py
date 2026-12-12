"""Tiered Book-of-Business for the Lower Montgomery ODD.
Priority: 1 school children in need -> 2 seniors in need -> 3 workers with a regular in-ODD schedule -> 4 everyone else.
Each selected person uses the service for ALL of their TAM trips that day (both ends in ODD, GC >= 0.5 mi)."""
import pandas as pd, numpy as np, zipfile, json, os, sys
OUT = 'bob'; os.makedirs(OUT, exist_ok=True)
MI = '/home/claude/fp/Montgomery/Montgomery_MobilityIndex.csv'
TRIPS = '/mnt/user-data/outputs/PA_counties/MontgomeryPA_42091_2026.zip'
ODD = ['Lower Merion SD', 'Upper Merion Area SD', 'Norristown Area SD', 'Colonial SD', 'Wissahickon SD', 'Springfield Township SD',
       'Cheltenham SD', 'Abington SD', 'Jenkintown SD', 'Upper Dublin SD']
FLEET = {20: 1000, 200: 10000, 500: 25000, 2000: 100000}
DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
TIER_NAME = {1: 'School child', 2: 'Senior', 3: 'Regular commuter', 4: 'Other resident'}

def px(lat, lon):
    return (np.floor(138.348*(lon+97.5)*np.cos(np.radians(lat))).astype(np.int64), np.floor(138.348*(lat-37)).astype(np.int64))

pm = pd.read_pickle('pix_district.pkl'); oddpx = set(pm.index[pm.isin(ODD)])
P = pd.read_csv(MI, low_memory=False)
z = zipfile.ZipFile(TRIPS); T = pd.read_csv(z.open([n for n in z.namelist() if 'trip' in n][0]))
ox, oy = px(T.oLat.values, T.oLon.values); dx, dy = px(T.dLat.values, T.dLon.values)
la1, lo1, la2, lo2 = map(np.radians, (T.oLat.values, T.oLon.values, T.dLat.values, T.dLon.values))
T['GC'] = 2*3958.8*np.arcsin(np.sqrt(np.sin((la2-la1)/2)**2 + np.cos(la1)*np.cos(la2)*np.sin((lo2-lo1)/2)**2))
T = T[pd.Series(ox*1000+oy).isin(oddpx).values & pd.Series(dx*1000+dy).isin(oddpx).values & (T.GC >= 0.5).values].copy()
# ---- household context ----
H = P.groupby('HouseholdID').agg(size=('PersonID', 'size'), adults=('Age', lambda a: (a >= 18).sum()), under65=('Age', lambda a: ((a >= 18) & (a < 65)).sum()),
                                 athome=('WorkerTypeIndex', lambda w: (w == 6).sum()), autos=('Autos', 'first'), dec=('IncomeDecile', 'first'))
P = P.merge(H, left_on='HouseholdID', right_index=True)
P = P[(P.HomeXPixel*1000+P.HomeYPixel).isin(oddpx)].copy()
sd = np.hypot((P.WorkSchoolLat-P.HomeLat)*69, (P.WorkSchoolLon-P.HomeLon)*53).fillna(0)
child = P.WorkerTypeIndex.isin([0, 1, 2])
need_child = 2.0*(P.athome == 0)+3.0*(P.autos == 0)+1.5*((P.autos > 0) & (P.autos < P.adults))+np.select([sd > 2, sd > 1], [2.0, 1.0], 0)+1.0*(P.Age <= 10)+1.0*(P.dec <= 3)
need_senior = 3.0*(P.autos == 0)+2.0*(P.Age >= 75)+1.5*(P['size'] == 1)+1.0*(P.under65 == 0)+1.0*(P.dec <= 3)
wpx = px(P.WorkSchoolLat.fillna(0).values, P.WorkSchoolLon.fillna(0).values); work_in = pd.Series(wpx[0]*1000+wpx[1]).isin(oddpx).values
P['Tier'] = 4
P.loc[(P.WorkerTypeIndex == 5) & work_in, 'Tier'] = 3
P.loc[(P.Age >= 65) & (need_senior >= 3), 'Tier'] = 2
P.loc[child & (need_child >= 4), 'Tier'] = 1
P['Need'] = np.select([P.Tier == 1, P.Tier == 2], [need_child, need_senior], 0.0)
keep = ['PersonID', 'HouseholdID', 'FirstName', 'LastName', 'Age', 'Female', 'WorkerTypeIndex', 'WorkerType', 'WorkSchoolName', 'Tier', 'Need']
T = T.merge(P[keep], on='PersonID')
T['schoolwork'] = (T.oPurpose == 'W') | (T.dPurpose == 'W')
print('TAM trips by Montco residents:', len(T), T.groupby('Tier').size().to_dict(), flush=True)
summ = []
for di, day in enumerate(DAYS):
    rng = np.random.default_rng(4670+di); wkd = day in ('Sat', 'Sun')
    pool = T.copy()
    if wkd:   # no school or work: drop those legs; re-time children's activity tours to start 9 a.m.-2 p.m.
        pool = pool[~(pool.schoolwork & pool.WorkerTypeIndex.isin([0, 1, 2, 5]))].copy()
        kid = pool.Tier.eq(1) | pool.WorkerTypeIndex.isin([0, 1, 2])
        first = pool.groupby('PersonID').oTime.transform('min'); sh = pool.PersonID.map(pd.Series(rng.uniform(9*3600, 14*3600, P.PersonID.max()+1)))
        pool.loc[kid, 'Est_dTime'] = (pool.Est_dTime-first+sh)[kid].astype(int); pool.loc[kid, 'oTime'] = (pool.oTime-first+sh)[kid].clip(0, 86399).astype(int)
    else:     # ~6% of people skip the service on any weekday
        pool = pool[~pool.PersonID.isin(P.PersonID[rng.random(len(P)) < .06])]
    per = pool.groupby('PersonID').agg(n=('PersonID', 'size'), tier=('Tier', 'first'), need=('Need', 'first'))
    per['key'] = -per.tier*100 + per.need + rng.gumbel(0, .5, len(per))   # tier first, then need, slightly different each day
    per = per.sort_values('key', ascending=False); cum = per.n.cumsum()
    for fl, tg in FLEET.items():
        k = int(np.searchsorted(cum.values, tg))+1; sel = set(per.index[:k])
        B = pool[pool.PersonID.isin(sel)].sort_values('oTime').reset_index(drop=True)
        B.insert(0, 'BoB_TripID', np.arange(1, len(B)+1))
        B['TierName'] = B.Tier.map(TIER_NAME)
        B[['BoB_TripID', 'PersonID', 'HouseholdID', 'FirstName', 'LastName', 'Age', 'Female', 'Tier', 'TierName', 'Need', 'WorkerType', 'WorkSchoolName',
           'oPurpose', 'dPurpose', 'oLat', 'oLon', 'oTime', 'dLat', 'dLon', 'Est_dTime', 'GC']].rename(columns={'GC': 'GCDistance'}).to_csv(f'{OUT}/BoB_{day}_{fl}.csv', index=False)
        tc = B.groupby('Tier').size()
        summ.append(dict(Day=day, Fleet=fl, Target=tg, Trips=len(B), Riders=B.PersonID.nunique(), **{f'Trips_T{t}': int(tc.get(t, 0)) for t in (1, 2, 3, 4)},
                         MeanGC=round(B.GC.mean(), 2), Shortfall=bool(len(B) < tg)))
    print(day, flush=True)
S = pd.DataFrame(summ); S.to_csv(f'{OUT}/BoB_summary.csv', index=False); print(S.to_string())
