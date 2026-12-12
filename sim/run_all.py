import pandas as pd, json, subprocess, sys
rows=[]
for day in ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:
    for fl in [20,200,500,2000]:
        r=subprocess.run([sys.executable,'vop.py',f'bob/BoB_{day}_{fl}.csv',f'out/{day}_{fl}.json','--fleet',str(fl)],capture_output=True,text=True)
        s=json.loads(r.stdout.strip().splitlines()[-1]); s.update(day=day,fleet=fl); rows.append(s); print(day,fl,s['served_share'],flush=True)
pd.DataFrame(rows).to_csv('out/scenarios.csv',index=False); json.dump(rows,open('out/scenarios.json','w'))
