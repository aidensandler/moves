/** Fix title-cased place names from the 2020 data: "Genuardi'S" -> "Genuardi's", "Group Llp" -> "Group LLP". */
const UPPER = new Set(['LLP', 'LLC', 'LP', 'PC', 'PA', 'NJ', 'USA', 'CVS', 'YMCA', 'YWCA', 'PNC', 'TD', 'UPS', 'IBM', 'BJ', 'ATT', 'AT&T', 'DMV', 'VA', 'MD', 'DDS', 'CPA', 'RN', 'II', 'III', 'IV', 'TV', 'ABC', 'NBC', 'CBS', 'FedEx'.toUpperCase(), 'HQ', 'PSEG', 'ETS', 'RWJ', 'TCNJ', 'HS', 'MS', 'ES', 'SHS', 'JHS']);
export function fixName(s: string): string {
  if (!s) return s;
  return s.replace(/'S\b/g, "'s").replace(/\b[A-Za-z&]+\b/g, w => (UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w));
}
