import json, subprocess, sys
rows=[]
for day in ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:
    for fl in [20,200,500,2000]:
        r=subprocess.run([sys.executable,'vop.py',f'mercer_bob/BoB_Mercer_{day}_{fl}.csv',f'mercer_out/{day}_{fl}.json','--fleet',str(fl)],capture_output=True,text=True)
        s=json.loads(r.stdout.strip().splitlines()[-1]); s.update(day=day,fleet=fl); rows.append(s); print(day,fl,s['served_share'],flush=True)
json.dump(rows,open('mercer_out/scenarios.json','w'))
