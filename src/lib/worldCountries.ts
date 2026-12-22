// Every country and territory with an ISO 3166-1 alpha-2 code, named in English by the runtime (Intl.DisplayNames).
// Addresses store the name; country configurations (Platform → Countries) are matched to it by name or alias.

const CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

/** Plainer names where the runtime's are long or carry a qualifier. */
const PLAIN: Record<string, string> = {
  CD: 'Democratic Republic of the Congo', CG: 'Republic of the Congo', HK: 'Hong Kong', MO: 'Macao', MM: 'Myanmar',
  PS: 'Palestine', CI: "Côte d'Ivoire", UM: 'U.S. Outlying Islands', VI: 'U.S. Virgin Islands', BQ: 'Caribbean Netherlands',
};

let cache: { code: string; name: string }[] | undefined;

/** All countries, sorted by English name. */
export function worldCountries(): { code: string; name: string }[] {
  if (cache) return cache;
  let names: Intl.DisplayNames | undefined;
  try {
    names = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    names = undefined;
  }
  cache = CODES.map((code) => ({ code, name: PLAIN[code] ?? (names?.of(code) ?? code).replace(' & ', ' and ') }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return cache;
}
