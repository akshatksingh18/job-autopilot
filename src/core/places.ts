// Which country a posting's location text names. One table feeds the score's US / elsewhere split and
// the finer country filter, so the two cannot disagree.

import type { Country } from "./types.ts";

export const UNITED_STATES = "United States";

/**
 * Countries the filter offers: [name, names and places that mean it anywhere, towns that also exist in the
 * United States]. The last group counts only when no state is given, so "Athens, GA" stays in Georgia.
 */
const PLACES: [name: string, sure: string, shared?: string][] = [
  ["United Kingdom", "united kingdom|uk|great britain|england|scotland|wales|northern ireland|london|edinburgh|cambridge, uk|glasgow|leeds|belfast|sheffield|cardiff|nottingham", "manchester|bristol|oxford|birmingham|liverpool"],
  ["Ireland", "ireland|galway|limerick", "dublin|cork"],
  ["Germany", "germany|deutschland|berlin|munich|munchen|hamburg|frankfurt|cologne|koln|stuttgart|dusseldorf|karlsruhe|leipzig|dresden|nuremberg|heidelberg|darmstadt|bonn|bavaria|baden wurttemberg"],
  ["Netherlands", "netherlands|amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|delft|leiden|groningen"],
  ["France", "france|toulouse|grenoble|bordeaux|nantes|lille|marseille|rennes|strasbourg|sophia antipolis|pays de la loire|ile de france", "paris|lyon|montpellier"],
  ["Switzerland", "switzerland|zurich|lausanne|basel|zug|lugano", "geneva|bern"],
  ["Spain", "spain|barcelona|malaga|seville|sevilla|bilbao|zaragoza", "madrid|valencia"],
  ["Portugal", "portugal|lisbon|lisboa|porto(?! alegre)|braga|coimbra"],
  ["Italy", "italy|milano|roma|turin|torino|bologna", "milan|rome|florence|naples"],
  ["Sweden", "sweden|stockholm|gothenburg|goteborg|malmo|uppsala|linkoping|borlange|umea|lund"],
  ["Denmark", "denmark|copenhagen|aarhus|odense"],
  ["Norway", "norway|oslo|trondheim|stavanger", "bergen"],
  ["Finland", "finland|helsinki|espoo|tampere"],
  ["Poland", "poland|krakow|wroclaw|gdansk|gdynia|poznan|katowice|lodz", "warsaw"],
  ["Austria", "austria|graz|linz|salzburg", "vienna"],
  ["Belgium", "belgium|brussels|ghent|leuven", "antwerp"],
  ["Czechia", "czechia|czech republic|czech|brno|ostrava", "prague"],
  ["Romania", "romania|bucharest|cluj|iasi|timisoara|brasov"],
  ["Canada", "canada|toronto|vancouver|montreal|ottawa|calgary|edmonton|winnipeg|saskatoon|mississauga|quebec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland", "ontario|waterloo|halifax|victoria"],
  ["Mexico", "mexico|cdmx|guadalajara|monterrey|queretaro|tijuana"],
  ["Brazil", "brazil|brasil|sao paulo|rio de janeiro|belo horizonte|curitiba|porto alegre|florianopolis|campinas|recife|sao jose dos campos"],
  ["Argentina", "argentina|buenos aires|rosario|mendoza"],
  ["Colombia", "colombia|bogota|medellin|barranquilla"],
  ["India", "india|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|gurgaon|gurugram|noida|chennai|kolkata|ahmedabad|kochi|jaipur|lucknow|surat|indore|coimbatore|chandigarh|thiruvananthapuram|trivandrum|nagpur|vadodara|bhubaneswar|visakhapatnam|mysore|mysuru|karnataka|maharashtra|telangana|tamil nadu|kerala|haryana|uttar pradesh|gujarat|west bengal"],
  ["Singapore", "singapore"],
  ["Japan", "japan|tokyo|osaka|kyoto|yokohama|nagoya|fukuoka"],
  ["South Korea", "south korea|korea|seoul|busan|pangyo"],
  ["Australia", "australia|sydney|brisbane|canberra|adelaide|new south wales|queensland|australian capital territory|perth,? wa", "melbourne|perth"],
  ["New Zealand", "new zealand|auckland|christchurch", "wellington"],
  ["Israel", "israel|tel aviv|haifa|jerusalem|herzliya"],
  ["United Arab Emirates", "united arab emirates|uae|dubai|abu dhabi|sharjah"],
  ["Hungary", "hungary|budapest"],
  ["Greece", "greece|thessaloniki", "athens"],
  ["Serbia", "serbia|belgrade|novi sad"],
  ["Croatia", "croatia|zagreb"],
  ["Bulgaria", "bulgaria|sofia|plovdiv"],
  ["Ukraine", "ukraine|kyiv|kiev|lviv|kharkiv"],
  ["Lithuania", "lithuania|vilnius|kaunas"],
  ["Latvia", "latvia|riga"],
  ["Estonia", "estonia|tallinn|tartu"],
  ["Slovakia", "slovakia|bratislava|kosice"],
  ["Slovenia", "slovenia|ljubljana"],
  ["Luxembourg", "luxembourg"],
  ["Iceland", "iceland|reykjavik|reykjanesbaer"],
  ["Cyprus", "cyprus|limassol|nicosia"],
  ["Malta", "malta|valletta"],
  ["Turkey", "turkey|turkiye|istanbul|ankara|izmir"],
  ["Saudi Arabia", "saudi arabia|riyadh|jeddah|dhahran"],
  ["Qatar", "qatar|doha"],
  ["Egypt", "egypt|giza", "cairo"],
  ["Nigeria", "nigeria|lagos|abuja"],
  ["Kenya", "kenya|nairobi"],
  ["South Africa", "south africa|cape town|johannesburg|pretoria|durban"],
  ["Pakistan", "pakistan|karachi|lahore|islamabad|rawalpindi"],
  ["Bangladesh", "bangladesh|dhaka"],
  ["Sri Lanka", "sri lanka|colombo"],
  ["Thailand", "thailand|bangkok"],
  ["Vietnam", "vietnam|viet nam|ho chi minh|hanoi|da nang"],
  ["Indonesia", "indonesia|jakarta|bali"],
  ["Malaysia", "malaysia|kuala lumpur|penang|selangor"],
  ["Philippines", "philippines|makati|cebu|taguig|quezon", "manila"],
  ["Taiwan", "taiwan|taipei|hsinchu"],
  ["Hong Kong", "hong kong"],
  ["China", "china|shanghai|beijing|shenzhen|guangzhou|hangzhou|chengdu|suzhou|nanjing|wuhan"],
  ["Chile", "chile|santiago"],
  ["Costa Rica", "costa rica|heredia"],
  ["Uruguay", "uruguay|montevideo"],
];

/** Countries too rare in postings to offer as a filter, still known to be outside the United States. */
const OTHER_COUNTRIES =
  "afghanistan|albania|algeria|andorra|angola|armenia|azerbaijan|bahamas|bahrain|barbados|belarus|belize|benin|bhutan|bolivia|bosnia|botswana|brunei|burkina faso|burundi|cambodia|cameroon|cape verde|chad|congo|cuba|djibouti|dominican republic|ecuador|el salvador|eritrea|eswatini|ethiopia|fiji|gabon|gambia|ghana|gibraltar|guatemala|guinea|guyana|haiti|honduras|iran|iraq|ivory coast|cote d'ivoire|jamaica|jordan|kazakhstan|kosovo|kuwait|kyrgyzstan|laos|lebanon|lesotho|liberia|libya|liechtenstein|macau|macedonia|madagascar|malawi|maldives|mali|mauritania|mauritius|moldova|monaco|mongolia|montenegro|morocco|mozambique|myanmar|namibia|nepal|nicaragua|niger|oman|palestine|panama|papua new guinea|paraguay|peru|russia|rwanda|san marino|senegal|seychelles|sierra leone|somalia|sudan|suriname|syria|tajikistan|tanzania|togo|trinidad|tunisia|turkmenistan|uganda|uzbekistan|venezuela|yemen|zambia|zimbabwe" +
  "|tbilisi|batumi|yerevan|baku|almaty|astana|pristina|sarajevo|skopje|tirana|podgorica|chisinau|minsk|tashkent|addis ababa|accra|kigali|kampala|dakar|casablanca|rabat|tunis|algiers|kathmandu|phnom penh|quito|guayaquil|la paz|asuncion|san salvador|guatemala city|santo domingo|amman|beirut|baghdad|muscat|manama";
/** Towns from those countries that share a name with one in the United States. */
const OTHER_SHARED = "lima|moscow";
/** Wider regions that leave the United States out. */
const REGIONS =
  "emea|apac|latam|europe|european union|european|eu|eea|dach|benelux|nordics?|baltics?|balkans|cee|mena|anz|asia|asia pacific|africa|middle east|latin america|south america|central america|caribbean|oceania|gcc";

const US_STATES =
  "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia|Puerto Rico";
const US_CITIES =
  "San Francisco|SF|DC|Bay Area|Silicon Valley|NYC|Seattle|Austin|Boston|Chicago|Los Angeles|Denver|Atlanta|Palo Alto|Mountain View|Menlo Park|Sunnyvale|Santa Clara|Cupertino|Fremont|Oakland|Berkeley|Emeryville|San Bruno|Foster City|Burlingame|Los Gatos|San Mateo|Redwood City|Cambridge, MA|Pittsburgh|Miami|Dallas|Houston|Philadelphia|Portland|Salt Lake City|Lehi|San Diego|Irvine|Costa Mesa|El Segundo|Santa Monica|Culver City|Pasadena|Santa Barbara|Sacramento|Raleigh|Phoenix|Scottsdale|Tempe|Tucson|Minneapolis|Detroit|Ann Arbor|Columbus|Cincinnati|Cleveland|Indianapolis|Milwaukee|Madison|Nashville|Charlotte|Arlington|Tysons|McLean|Reston|Herndon|Chantilly|Baltimore|Bellevue|Redmond|Kirkland|Boulder|Las Vegas|Tampa|Orlando|Fort Lauderdale|Coral Gables|Boca Raton|Brooklyn|Manhattan|Jersey City|Hoboken|Stamford|Norwalk|Concord|Plano|Frisco|Fort Worth|San Antonio|St\\.? Louis|Kansas City|New Orleans|Omaha|Boise|Albuquerque|Honolulu|Huntsville" +
  // Both share a name with a well-known place abroad.
  "|San Jose(?!,? (?:CR|Costa Rica))|Durham(?!,? (?:UK|England|United Kingdom))";
const US_CODES =
  "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
/** State codes that are no country's code too, so "Paris, TX" is certain while "Toronto, CA" is not. */
const SURE_CODE = /,\s*(?:AK|AZ|CT|DC|FL|HI|IA|KS|MA|MI|MN|MO|MS|NC|ND|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)\b/;

const words = (list: string, flags = "i") => new RegExp(String.raw`(?<![\w'])(?:${list})(?!\w)`, flags);
const OUTSIDE_US = /\b(?:non|outside|excluding|except|ex)(?:\s+of)?(?:\s+the)?\s+(?:US|USA|United States)\b/i;
// "US" is case-sensitive so "us" in prose does not count.
const US_ITSELF = /(?<!\w)(?:United States|USA|U\.S\.?(?:A\.?)?|Americas|North America|AMER)(?!\w)|(?<!(?:Latin|South|Central) )\bAmerica\b/i;
const US_PLACE = words(`${US_STATES}|${US_CITIES}`);
const US_CODE = new RegExp(String.raw`,\s*(?:${US_CODES})\b`);
const ABROAD = words(`${PLACES.map((p) => p[1]).join("|")}|${OTHER_COUNTRIES}|${REGIONS}`);
const COUNTRY_ONLY = words(`${PLACES.map((p) => p[0]).join("|")}|${OTHER_COUNTRIES}`, "gi");
const ABROAD_SHARED = words([...PLACES.flatMap((p) => p[2] ?? []), OTHER_SHARED].join("|"));
/** Canadian provinces and Australian states, as codes no US state uses. */
const PROVINCES: [string, RegExp][] = [
  ["Canada", /,\s*(?:BC|ON|QC|AB|NS|NB|MB|SK)\b/],
  ["Australia", /,?\s(?:NSW|VIC|QLD)\b/],
];
/** Japanese, Chinese and Korean writing. */
const ASIAN_SCRIPT = /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/;
const WORLDWIDE = /\b(?:anywhere|worldwide|global|globally|any location|international)\b/i;

/** Towns and regions known by name, for the filter box. */
export const TOWNS: readonly string[] = [
  ...US_CITIES.replaceAll("\\.?", ".").replace(/\(\?!(?:[^()]|\([^()]*\))*\)/g, "").split("|"),
  ...PLACES.flatMap(([name, sure, shared]) => `${sure}|${shared ?? ""}`.replace(/\(\?!.*?\)/g, "").split("|").filter((p) => p && p !== name.toLowerCase())),
].map((t) => t.toLowerCase());
export const COUNTRY_NAMES: readonly string[] = [UNITED_STATES, ...PLACES.map(([name]) => name)];
const MATCHERS = PLACES.map(([name, sure, shared]) => ({ name, itself: words(name), sure: words(sure), shared: shared ? words(shared) : undefined }));

/** "São Paulo" and "san-mateo" match their plain spellings. */
const plain = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(?<=[A-Za-z])-(?=[A-Za-z])/g, " ");

/** Georgia among several other countries is the country; anywhere else it is the state. */
function placesIn(locationText: string): { place: string; georgia: boolean }[] {
  const text = plain(locationText);
  const georgia = !/\bGeorgia\b/i.test(text) || new Set((text.match(COUNTRY_ONLY) ?? []).map((c) => c.toLowerCase())).size < 2;
  return text.split(/[;|]|\s+or\s+|\s\/\s/).map((place) => ({ place, georgia }));
}

/** Where one place is: its country as the score sees it, and whether that came from "anywhere". */
function readPlace(place: string, georgiaIsState: boolean): { at: Country; anywhere?: boolean } {
  if (OUTSIDE_US.test(place)) return { at: "other" };
  if (US_ITSELF.test(place) || /\bUS\b/.test(place)) return { at: "US" };
  // "New Mexico" is not Mexico, and "Perth, WA" is Western Australia.
  const abroad = ABROAD.test(place.replace(/\bnew mexico\b/gi, "")) || PROVINCES.some(([, re]) => re.test(place));
  if (SURE_CODE.test(place) && !/\bperth,? wa\b/i.test(place)) return { at: "US" };
  if (US_PLACE.test(place)) return { at: "US" };
  if (/\bGeorgia\b/i.test(place) && !/\b(?:tbilisi|batumi)\b/i.test(place)) return { at: georgiaIsState ? "US" : "other" };
  if (abroad) return { at: "other" }; // "Toronto, CA" is Canada, not California
  if (US_CODE.test(place)) return { at: "US" };
  if (ABROAD_SHARED.test(place) || ASIAN_SCRIPT.test(place)) return { at: "other" };
  return WORLDWIDE.test(place) ? { at: "US", anywhere: true } : { at: "unknown" };
}

/** US when any place in the list is there, elsewhere when every known one is abroad. */
export function inferCountry(locationText: string): Country {
  const at = placesIn(locationText).map((p) => readPlace(p.place, p.georgia));
  if (at.some((p) => p.at === "US" && !p.anywhere)) return "US";
  if (at.some((p) => p.at === "other")) return "other";
  return at.some((p) => p.anywhere) ? "US" : "unknown";
}

const seen = new Map<string, string[]>();

/** Every country a location names; empty when it names none that is known. */
export function countriesOf(locationText: string): string[] {
  const known = seen.get(locationText);
  if (known) return [...known];
  // Each place in a list is read by itself, so "London; New York" is in both countries.
  const all = new Set(placesIn(locationText).flatMap(({ place, georgia }) => countriesAt(place, georgia)));
  const found = COUNTRY_NAMES.filter((c) => all.has(c));
  if (seen.size > 20_000) seen.clear();
  seen.set(locationText, found);
  return [...found];
}

function countriesAt(place: string, georgiaIsState: boolean): string[] {
  const read = readPlace(place, georgiaIsState);
  const text = place.replace(/\bnew mexico\b/gi, "");
  // Beside a US match, a bare city name is not enough; the country itself has to be named.
  if (read.at === "US" && !read.anywhere) return [UNITED_STATES, ...MATCHERS.filter((m) => m.itself.test(text)).map((m) => m.name)];
  return MATCHERS.filter((m) => m.sure.test(text) || m.shared?.test(text) || PROVINCES.some(([name, re]) => name === m.name && re.test(place))).map((m) => m.name);
}
