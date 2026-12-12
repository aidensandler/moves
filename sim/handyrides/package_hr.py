"""Gzip each HandyRides VOP_LONG export and its BoB into web/public/data and list them in index.json."""
import gzip, json, os, re, shutil
import sys
# usage: python package_hr.py <team '1 Books of Business' folder> <course VOP sample folder>; run from this folder after run_handyrides.py
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'web', 'public', 'data')
BOB, PROF = sys.argv[1], sys.argv[2]
STAGE = {'Mercer': {2026: ('Princeton core', 20), 2027: ('Greater Princeton', 200), 2028: ('Route 1 corridor', 500), 2030: ('All of Mercer', 2000)},
         'Montgomery': {2026: ('Ardmore core', 20), 2027: ('Main Line and King of Prussia', 200), 2028: ('Main Line to Norristown', 500), 2030: ('Southeastern Montgomery', 2000)}}
plans = []
for c in ['Mercer', 'Montgomery']:
    for y, (st, fl) in STAGE[c].items():
        plans.append(dict(pre=f'out/team_{c}_{y}', bob=f'{BOB}/BoB_{c}_{y}_{fl}.csv', city=c.lower(), seats=4 if (c, y) == ('Mercer', 2026) else 7, planned=fl,
                          label=f'Team BoB {y}: {st} (planned {fl:,} cars)', order=y))
for f, city, lab, fl in [('BoB_1000CH_HR_10_23_25', 'mercer', 'Course sample BoB_1000CH_HR (1,000 trips)', 20), ('BoB_5000CH_HR_10_23_25', 'mercer', 'Course sample BoB_5000CH_HR (5,000 trips)', 100),
                         ('BoB_Atl_26k_1k', 'atlanta', 'Course sample BoB_Atl_26k_1k (South Atlanta, 1,000 trips)', 20), ('BoB_Atl_26k_5k', 'atlanta', 'Course sample BoB_Atl_26k_5k (South Atlanta, 5,000 trips)', 100)]:
    short = {'BoB_1000CH_HR_10_23_25': 'Mercer_1000CH', 'BoB_5000CH_HR_10_23_25': 'Mercer_5000CH', 'BoB_Atl_26k_1k': 'Atlanta_26k_1k', 'BoB_Atl_26k_5k': 'Atlanta_26k_5k'}[f]
    plans.append(dict(pre=f'out/prof_{short}', bob=f'{PROF}/{f}.csv', city=city, seats=4, planned=fl, label=lab, order=9000 + fl))
idx = json.load(open(f'{D}/index.json')); idx['scenarios'] = [s for s in idx['scenarios'] if s['source'] != 'handyrides']
idx['cities'].setdefault('atlanta', dict(name='Atlanta, GA (course sample)', center=[-84.42, 33.70], zoom=11.5))
for p in plans:
    vop = p['pre'] + '_VOP_LONG.csv'
    if not os.path.exists(vop): print('skip (not run yet)', vop); continue
    name = os.path.basename(p['pre'])
    for src, dst in [(vop, f'H_{name}_VOP_LONG.csvz'), (p['bob'], f'H_{name}_BoB.csvz')]:
        with open(src, 'rb') as a, gzip.open(f'{D}/{dst}', 'wb', compresslevel=9) as g: shutil.copyfileobj(a, g)
    txt = open(p['pre'] + '_summary.txt').read(); m = re.search(r'N=([\d,]+)\. Empty miles=([\d,]+)\. Served=([\d.]+)%', txt)
    fleet = int(m.group(1).replace(',', ''))
    idx['scenarios'].append(dict(id=f'H_{name}', source='handyrides', city=p['city'], fleet=fleet, file=f'H_{name}_VOP_LONG.csvz', bob=f'H_{name}_BoB.csvz',
        seats=p['seats'], mph=20, planned_fleet=p['planned'], label=p['label'] + f': HandyRides {fleet:,} cars', order=p['order'],
        trips=sum(1 for _ in open(p['bob'])) - 1, served_share=float(m.group(3)) / 100, trips_per_vehicle=0, avo=0, avg_wait_min=0, deadhead_share=0))
    print('added', name, fleet)
hs = sorted([s for s in idx['scenarios'] if s['source'] == 'handyrides'], key=lambda s: (s['city'], s['order']))
idx['scenarios'] = [s for s in idx['scenarios'] if s['source'] != 'handyrides'] + hs
json.dump(idx, open(f'{D}/index.json', 'w'), indent=1)
