"""Report figures: performance vs. each operating parameter, for every fleet; baseline comparison; ODD map."""
import pandas as pd, numpy as np, json, glob, gzip, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 9, 'axes.spines.top': False, 'axes.spines.right': False})
D = pd.read_csv('sweep_all.csv'); OUT = 'figs'; import os; os.makedirs(OUT, exist_ok=True)
PL = {'cell': ('Walk aggregation (min walk)', lambda v: v/0.05), 'cap': ('Vehicle capacity (seats)', lambda v: v), 'circ': ('Ride-sharing circuity (%)', lambda v: v*100),
      'speed': ('Vehicle speed (mph)', lambda v: v), 'dwell': ('Pickup/drop-off dwell (s)', lambda v: v), 'window': ('Pickup time window (min)', lambda v: v)}
ME = {'served_share': ('Trips served (%)', 100), 'avo': ('Riders per shared ride (AVO)', 1), 'avg_wait_min': ('Average wait (min)', 1), 'deadhead_share': ('Empty driving (%)', 100)}
COL = {'Mon': '#E0A800', 'Wed': '#1F8A8A', 'Fri': '#3D4E9A', 'Sat': '#D6336C'}
for fl in [20, 200, 500, 2000]:
    fig, axs = plt.subplots(4, 6, figsize=(17, 10.5), sharey='row')
    for j, (p, (pl, fx)) in enumerate(PL.items()):
        for i, (m, (ml, sc)) in enumerate(ME.items()):
            ax = axs[i, j]
            for d in ['Mon', 'Wed', 'Fri', 'Sat']:
                s = D[(D.fleet == fl) & (D.parameter == p) & (D.day == d)].sort_values('value')
                ax.plot(fx(s.value), s[m]*sc, marker='o', ms=3, lw=1.6, color=COL[d], label=f'{d} BoB')
            if i == 3: ax.set_xlabel(pl)
            if j == 0: ax.set_ylabel(ml)
            ax.grid(color='#e6e6e6', lw=.6)
    axs[0, 0].legend(frameon=False, fontsize=8)
    n = int(D[(D.fleet == fl) & (D.day == 'Mon')].trips.iloc[0])
    fig.suptitle(f'Performance vs. operating parameters: {fl:,}-vehicle fleet (Monday BoB: {n:,} trips)', x=0.01, ha='left', fontsize=13, fontweight='bold')
    fig.text(0.01, 0.955, 'Each column varies one parameter; all others stay at the defaults (5-min walk, 4 seats, 20% circuity, 18 mph, 60 s dwell, 5-min window).', fontsize=9, color='#444')
    plt.tight_layout(rect=(0, 0, 1, 0.94)); plt.savefig(f'{OUT}/sensitivity_{fl}.png', dpi=150); plt.close()
# fleet comparison at the defaults
S = pd.read_csv('out/scenarios.csv')
fig, axs = plt.subplots(1, 4, figsize=(15, 3.6))
for ax, (m, (ml, sc)) in zip(axs, ME.items()):
    for k, d in enumerate(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']):
        s = S[S.day == d].sort_values('fleet'); ax.plot(range(4), s[m]*sc, marker='o', lw=1.2, alpha=.85, label=d)
    ax.set_xticks(range(4)); ax.set_xticklabels(['20', '200', '500', '2,000']); ax.set_xlabel('Fleet size'); ax.set_title(ml, loc='left', fontsize=10); ax.grid(color='#e6e6e6', lw=.6)
axs[0].legend(frameon=False, fontsize=7, ncol=2)
plt.tight_layout(); plt.savefig(f'{OUT}/fleet_comparison_defaults.png', dpi=150); plt.close()
# hourly demand vs served for each fleet (Monday)
fig, axs = plt.subplots(1, 4, figsize=(15, 3.4), sharey=False)
for ax, fl in zip(axs, [20, 200, 500, 2000]):
    st = json.load(gzip.open(f'../web/public/data/Mon_{fl}.jsonz'))['stats']; h = np.arange(24)
    ax.bar(h, st['hourly_requests'], color='#C9D1DB', label='Requested'); ax.bar(h, st['hourly_served'], color='#E0A800', label='Served')
    ax.set_title(f'{fl:,} vehicles', loc='left', fontsize=10); ax.set_xticks(range(0, 24, 3)); ax.set_xlabel('Hour of day')
axs[0].set_ylabel('Trips'); axs[0].legend(frameon=False, fontsize=8)
plt.tight_layout(); plt.savefig(f'{OUT}/hourly_requested_vs_served_Mon.png', dpi=150); plt.close()
# ODD map with Monday 2,000-car BoB origins by tier
pm = pd.read_pickle('pix_district.pkl'); ODD = ['Lower Merion SD', 'Upper Merion Area SD', 'Norristown Area SD', 'Colonial SD', 'Wissahickon SD', 'Springfield Township SD', 'Cheltenham SD', 'Abington SD', 'Jenkintown SD', 'Upper Dublin SD']
X = pm.index//1000; Y = pm.index % 1000; ino = pm.isin(ODD).values
B = pd.read_csv('bob/BoB_Mon_2000.csv'); bx = np.floor(138.348*(B.oLon+97.5)*np.cos(np.radians(B.oLat))); by = np.floor(138.348*(B.oLat-37))
fig, ax = plt.subplots(figsize=(8, 6.4)); ax.scatter(X[~ino], Y[~ino], s=8, marker='s', c='#eeeeee', lw=0); ax.scatter(X[ino], Y[ino], s=8, marker='s', c='#dde6f0', lw=0)
TC = {1: ('#E0A800', 'School children'), 2: ('#1F8A8A', 'Seniors'), 3: ('#3D4E9A', 'Regular commuters')}
for t, (c, l) in TC.items():
    g = pd.DataFrame({'x': bx[B.Tier == t], 'y': by[B.Tier == t]}).value_counts().reset_index(name='n')
    ax.scatter(g.x+.5, g.y+.5, s=g.n*.6, c=c, alpha=.55, lw=0, label=f'{l} ({(B.Tier == t).sum():,} trips)')
ax.set_aspect('equal'); ax.set_xticks([]); ax.set_yticks([]); ax.legend(loc='upper left', fontsize=8, frameon=True)
ax.set_title('Lower Montgomery ODD (blue) and Monday 2,000-vehicle BoB trip origins', loc='left', fontsize=11, fontweight='bold')
plt.tight_layout(); plt.savefig(f'{OUT}/odd_map_bob2000.png', dpi=150); plt.close()
print('figures done')
