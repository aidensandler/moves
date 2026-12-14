"""The report's cost model (Skyler's build/finance.py), applied to any fleet: capital + per-vehicle + per-mile + fixed costs.
Per-vehicle-size scaling (an assumption): vehicle price and per-mile energy and maintenance scale with RATIO; per-vehicle
insurance, cleaning, depot, telecom, remote operations and attendants do not."""
CRF5 = 0.08 * 1.08 ** 5 / (1.08 ** 5 - 1); CRF10 = 0.08 * 1.08 ** 10 / (1.08 ** 10 - 1); SERVICE_DAYS = 310; PAYMENT = 0.03
A = {2026: dict(vehicle_price=120_000, attendant=True, ops_ratio=10, ga=750_000), 2027: dict(vehicle_price=80_000, attendant=False, ops_ratio=15, ga=2_000_000),
     2028: dict(vehicle_price=55_000, attendant=False, ops_ratio=30, ga=3_500_000), 2030: dict(vehicle_price=35_000, attendant=False, ops_ratio=50, ga=7_000_000)}
C = dict(insurance_yr=5_000, energy_mi=0.054, maint_mi=0.08, clean_day=12, depot_day=6, telecom_day=4, attendant_hr=28, service_hr=18, operator_hr=40,
         kiosk_cost=10_000, kiosk_upkeep_day=1, mkt_nominal_person_yr=15, software_trip=0.10)
RATIO = {7: 1.00, 6: 0.93, 5: 0.85, 2: 0.60}
def cost(year, vehicles, vmt_by_size, trips_served, book_people, kiosks, mkt_mult=2.0):
    """vehicles: {seats: count}; vmt_by_size: {seats: daily vehicle-miles}. Returns (lines, annual total, cost per trip, break-even fare)."""
    a = A[year]; n = sum(vehicles.values())
    lines = {
        'vehicles (capital)': sum(k * a['vehicle_price'] * RATIO[s] for s, k in vehicles.items()) * CRF5,
        'insurance': n * C['insurance_yr'],
        'energy': sum(v * C['energy_mi'] * RATIO[s] for s, v in vmt_by_size.items()) * SERVICE_DAYS,
        'maintenance and tires': sum(v * C['maint_mi'] * RATIO[s] for s, v in vmt_by_size.items()) * SERVICE_DAYS,
        'cleaning, depot, telecom': n * (C['clean_day'] + C['depot_day'] + C['telecom_day']) * 365,
        'onboard attendants': (n * C['service_hr'] * C['attendant_hr'] * SERVICE_DAYS) if a['attendant'] else 0.0,
        'remote operations': (n / a['ops_ratio']) * C['service_hr'] * C['operator_hr'] * 365,
        'kiosks': kiosks * (C['kiosk_cost'] * CRF10 + C['kiosk_upkeep_day'] * 365),
        'marketing and recruiting': book_people * C['mkt_nominal_person_yr'] * mkt_mult,
        'software and customer service': trips_served * SERVICE_DAYS * C['software_trip'],
        'overhead (G&A)': a['ga']}
    total = sum(lines.values()); trips_yr = trips_served * SERVICE_DAYS
    return lines, total, total / trips_yr, total / trips_yr / (1 - PAYMENT)
