// Leg: [vehicle, t0, t1, lat0, lon0, lat1, lon1, kind (0 = empty, 1 = carrying riders), riderIndexes]
export type Leg = [number, number, number, number, number, number, number, number, number[]];
export interface Trips {
  pav?: number[];   // MOVES probability of taking an AV (report scenarios only)
  name: string[]; age: number[]; female: number[]; tier: number[]; o: string[]; d: string[]; school: string[];
  req: number[]; pick: number[]; drop: number[]; veh: number[]; olat: number[]; olon: number[]; dlat: number[]; dlon: number[];
}
export interface Stats {
  trips: number; served: number; unserved: number; served_share: number; groups: number; groups_served: number; avo: number;
  trips_per_vehicle: number; vehicle_miles_occupied: number; vehicle_miles_deadhead: number; passenger_miles: number; deadhead_share: number;
  avg_wait_min: number; p95_wait_min: number; peak_vehicles_busy: number; vehicles_busy_5min: number[]; hourly_requests: number[];
  hourly_served: number[]; occupancy_hours: Record<string, number>; by_tier: Record<string, { trips: number; served: number }>;
  report?: { avo_all_miles: number; avo_loaded: number; wait_p90_min: number };
  handyrides?: { planned_fleet: number | null };
}
export interface Scenario {
  stats: Stats; trips: Trips; legs: Leg[];
  meta: { fleet: number; source?: Source; city?: string; year?: number; stage?: string; center?: [number, number]; depotAt?: [number, number]; params: { speed_mph: number; capacity: number; circuity: number; dwell_s: number; window_min: number; cell_mi: number; max_wait_min: number } };
}
export interface ScenarioRow extends Omit<Stats, 'vehicles_busy_5min' | 'hourly_requests' | 'hourly_served' | 'occupancy_hours' | 'by_tier'> { day: string; fleet: number }
export type AgeGroup = 'all' | 'child' | 'adult' | 'senior';
export interface Filters { gender: 'any' | 'female' | 'male'; age: AgeGroup; childrenOnly: boolean; occMin: number; occMax: number; showIdle: boolean }
export interface VehicleState { v: number; lat: number; lon: number; riders: number[]; moving: boolean; leg: Leg | null; bearing?: number }
export const TIER: Record<number, string> = { 0: 'MOVES rider', 1: 'School child', 2: 'Senior', 3: 'Regular commuter', 4: 'Other resident', 9: 'You' };
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const FLEETS = [20, 200, 500, 2000];

export type Source = 'report' | 'synthetic' | 'handyrides';
export interface IndexEntry { id: string; source: Source; city: string; fleet: number; day?: string; year?: number; stage?: string; file: string;
  bob?: string; seats?: number; mph?: number; planned_fleet?: number; label?: string;
  trips: number; served_share: number; trips_per_vehicle: number; avo: number; avg_wait_min: number; deadhead_share: number; avo_all_miles?: number }
export interface DataIndex { cities: Record<string, { name: string; center: [number, number]; zoom: number }>; scenarios: IndexEntry[] }
export const SOURCE_LABEL: Record<Source, string> = { report: 'Team report (2020 MOVES data)', handyrides: 'HandyRides plans (v0.15.3)', synthetic: '2026 synthetic population' };
