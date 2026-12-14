"""Run Kornhauser's HandyRides (v0.5.3) headlessly on a BoB CSV and save its VOP_LONG.csv export and summary text.
CDN libraries (PapaParse, Leaflet, SheetJS) are served from local npm copies; map tiles are not needed.
Usage: python run_handyrides.py BoB.csv out_prefix --cap 7 --walk 5 --circ 20 --mph 20 --fleet 20
"""
import argparse, os, time, re
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.environ.get('HANDYRIDES_HTML', os.path.join(HERE, 'HandyRides_v0.5.3.html'))
LIB = {'papaparse': 'libs/papaparse-5.4.1/papaparse.min.js', 'leaflet.js': 'libs/leaflet-1.9.4/dist/leaflet.js',
       'leaflet.css': 'libs/leaflet-1.9.4/dist/leaflet.css', 'xlsx': 'libs/xlsx-0.18.5/dist/xlsx.full.min.js'}

def route(r):
    u = r.request.url
    for k, f in LIB.items():
        if k in u: return r.fulfill(path=os.path.join(HERE, f))
    if u.startswith('file://'): return r.continue_()
    return r.abort()

TXT = "e=>[...e.shadowRoot.children].filter(c=>c.tagName!=='STYLE'&&c.tagName!=='LINK').map(c=>c.innerText||'').join('\\n')"
def run(bob, prefix, cap, walk, circ, mph, fleet, log=print, maxs=3600):
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1500, 'height': 1000}, accept_downloads=True)
        pg = ctx.new_page(); pg.set_default_timeout(0); pg.route('**/*', route); pg.on('dialog', lambda d: d.accept())
        pg.goto('file://' + APP); pg.wait_for_timeout(2500)
        B = pg.locator('#bob'); V = pg.locator('#vop')
        # Speed Profile: ON (v0.15.3 default, as in the team's runs) unless SPEED_PROFILE=off
        if os.environ.get('SPEED_PROFILE', 'on') == 'off':
            pg.locator('#spEnabled').first.evaluate("e=>{if(e.checked)e.click()}")
            pg.locator('#spApply').first.evaluate("e=>e.click()"); pg.wait_for_timeout(500)
        log('loaded app'); B.locator('#file').set_input_files(bob); pg.wait_for_timeout(1500); log('loaded BoB')
        for k, v in [('cap', cap), ('walk', walk), ('circ', circ), ('mph', mph)]:
            B.locator('#'+k).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}", str(v))
        B.locator('#hrAll').evaluate('e=>setTimeout(()=>e.click(),0)')
        t0 = time.time()
        while True:
            txt = B.evaluate(TXT)
            if re.search(r'nGT: \d+ groups', txt) and not B.locator('#hrTransfer').evaluate('e=>e.disabled'): break
            pg.wait_for_timeout(1000)
            if time.time()-t0 > maxs: raise TimeoutError('grouping too long: '+txt[-300:])
        btxt = B.evaluate(TXT); log('grouping', round(time.time()-t0), 's', re.search(r'nGT: [^;]*;[^.]*', btxt).group(0))
        B.locator('#hrTransfer').evaluate('e=>e.click()'); pg.wait_for_timeout(2000)
        for k, v in [('mph', mph), ('numVeh', fleet)]:
            V.locator('#'+k).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}", str(v))
        # "Reduce empty miles" is OFF (Prof. Kornhauser advised against it); set REDUCE=on to use it
        if V.locator('#reduceEmpty').count():
            want = os.environ.get('REDUCE', 'off') == 'on'
            V.locator('#reduceEmpty').evaluate("(e,w)=>{if(e.checked!==w){e.click()}}", want)
        V.locator('#btnBuild').evaluate('e=>setTimeout(()=>e.click(),0)')
        # finished when HandyRides reports the built plan (also shown when the empty-mile step stops at its time limit)
        while 'Built VOP: N=' not in V.evaluate(TXT) and 'Done.' not in V.evaluate(TXT):
            pg.wait_for_timeout(2000)
            if time.time()-t0 > maxs: raise TimeoutError('VOP search too long')
        vtxt = V.evaluate(TXT); log('vop', round(time.time()-t0), 's')
        with pg.expect_download() as dl: V.locator('#btnExportLong').evaluate('e=>e.click()')
        dl.value.save_as(prefix + '_VOP_LONG.csv')
        open(prefix + '_summary.txt', 'w').write('=== BOB ===\n' + btxt + '\n=== VOP ===\n' + vtxt)
        b.close()
    return vtxt

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('bob'); ap.add_argument('prefix')
    for k, v in dict(cap=7, walk=5, circ=20, mph=20, fleet=20).items(): ap.add_argument('--'+k, type=int, default=v)
    a = ap.parse_args(); t = run(a.bob, a.prefix, a.cap, a.walk, a.circ, a.mph, a.fleet, log=lambda *x: print(*x, flush=True))
    m = re.search(r'Done\.[^\n]*?Served=[\d.]+%', t); print(m.group(0) if m else t[:400])
