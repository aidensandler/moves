# MercerMOVES and MontcoMOVES app (ORF 467 final project, Team 12)

A synthetic shared-ride service for the Lower Montgomery County ODD: Lower Merion, Upper Merion, Norristown, Colonial, Wissahickon,
Springfield, Cheltenham, Abington, Jenkintown and Upper Dublin school districts. Its TAM is 720,628 person-trips/day with both ends in the ODD and at least 0.5 mi.

## Three data sources
- **Team report (2020 MOVES data):** the report's 8 main Books of Business (Mercer and Montgomery; 2026/20, 2027/200, 2028/500 and 2030/2,000 cars).
  - Each is replayed from Skyler's engine at that stage's operator setting, so shares served, waits and AVO match Table S.1 exactly.
  - Built by `sim/report_scenarios.py`, which runs `sim/skyler_engine.py`, an unchanged copy of `build/engine.py`.
  - The 2020 data has no ages or genders, so cars are coloured by how many riders share them, and riders show their MOVES place names and P(AV).
- **HandyRides plans (v0.5.3):** Kornhauser's HandyRides tool run on each team BoB and on course sample BoBs (Mercer 1,000-trip sample; South Atlanta 1,000 and 5,000).
  - Each plan is HandyRides' own `VOP_LONG.csv` export, replayed in the app. Fleet sizes, service miles and empty miles match HandyRides' summary exactly.
  - Settings: the stage's operator seats, 5-minute walk, 20% inconvenience, constant 20 mph (Speed Profile off).
  - HandyRides sizes the fleet itself: it finds the smallest fleet that serves every ride-share group, which can exceed the planned fleet.
  - **Open a HandyRides plan** (left rail) loads any `VOP_LONG.csv` you export, with its BoB CSV optional, so new HandyRides runs can be viewed without rebuilding the site.
  - Results (smallest fleet serving every group; operator seats, 5-min walk, 20% inconvenience, 20 mph):

    | Book | Mercer | Montgomery |
    |---|---|---|
    | 2026 (planned 20 cars, 1,000 trips) | 16 | 31 |
    | 2027 (planned 200, 10,000 trips) | 238 | 237 |
    | 2028 (planned 500, 25,000 trips) | 610 | 723 |
    | 2030 (planned 2,000, 100,000 trips) | 3,067 | 3,098 |

    Course samples: Mercer BoB_1000CH_HR needs 47 cars; South Atlanta BoB_Atl_26k_1k needs 19 and BoB_Atl_26k_5k needs 70. (BoB_5000CH_HR stalls in HandyRides' fleet search and is left out.)
  - `sim/handyrides/run_handyrides.py` drives HandyRides headlessly. `sim/handyrides/package_hr.py` adds the exports to `web/public/data`.
- **2026 synthetic population:** the tiered children → seniors → commuters books for every day and fleet size, simulated with `sim/vop.py`. Age, gender and children-only filters work here.

## Pieces
- `sim/bob_tiers.py`: builds the Book of Business for each day (Mon–Sun) and fleet (20 / 200 / 500 / 2,000 cars, about 50 trips per car).
  Priority: (1) school children in need, (2) seniors in need, (3) workers with a regular in-ODD schedule, (4) everyone else.
  Each selected person uses the service for all of their TAM trips that day.
- `sim/vop.py`: groups riders into shared rides and dispatches the fleet, writing `out/<Day>_<fleet>.json` for the app.
  Parameters: `--cell` walk aggregation (mi), `--cap` capacity, `--circ` allowed extra ride distance, `--speed` mph, `--dwell` s, `--window` min, `--maxwait` min.
- `sim/run_all.py`: runs every day × fleet scenario and writes `out/scenarios.json`.
- `sim/sweep.py`: one-at-a-time sensitivity for one BoB, e.g. `python sweep.py bob/BoB_Mon_200.csv 200 sweep_Mon_200.csv`.
- `web/`: the Vite + React + MapLibre app. `web/public/data` holds the scenario JSON files.

## Run the app locally
```
cd web
npm install
npm run dev
```

## Deploy on Vercel
1. Push the `web` folder to a GitHub repository, or run `npx vercel` inside `web`.
2. In Vercel: Framework preset **Vite**, build command `npm run build`, output directory `dist`.
3. The scenario files in `public/data` (about 85 MB, already gzipped) are served as static files. If the deployment is too large for your plan, delete some `S_*_2000.jsonz` files and their entries in `index.json`.

## Regenerate the report scenarios
```
cd sim
python report_scenarios.py "<Skyler's Model outputs folder>/out" report_out   # grid_origin.json holds the engine's grid origin
python run_mercer.py                                                       # Mercer synthetic days (needs mercer_bob/)
```
Then copy `report_out/R_*.jsonz` into `web/public/data`, together with the gzipped synthetic outputs (`S_<county>_<Day>_<fleet>.jsonz`), and list everything in `web/public/data/index.json`.

## Regenerate data
```
cd sim
python bob_tiers.py   # needs the Montgomery MobilityIndex file and county trip zip (paths at top of file)
python run_all.py
cp out/*.json ../web/public/data/
```

## Notes
- Basemap: CARTO Positron vector tiles (free, attribution required). Swap `STYLE` in `src/components/MapView.tsx` for another MapLibre style if needed.
- Cars move in straight lines at constant speed between stops; distances are 1.2 × Cartesian, as in the course.
- "Call a ride" assigns your request to the nearest car that is empty now and can finish your ride before its next scheduled pickup.
  Children ride only with children; your ride appears in pink.
- Weekend BoBs reuse children's after-school activity trips, re-timed to start between 9 a.m. and 2 p.m., because the synthesis models only a weekday.
