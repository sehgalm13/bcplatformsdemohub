import { cityKeyOf, citySpellings, countryCode, distanceKm, normaliseName, oneEditApart, ROR_NEAR_KM, sameCity, SAME_PLACE_KM, type RorMatch, type Site } from "./site-intel-model";

/**
 * Which hospital a registry's site record names, decided against ROR's own list of healthcare
 * organisations (pure; the list is read by `hospital-index.ts`). One rule above all: when a match is
 * doubtful, it is not made and the row stays on its own.
 *
 * A record is a hospital in the list only when
 * - it is in the same country and the same city, and not a namesake city's ("Springfield": within
 *   SAME_PLACE_KM when both places are known), or within ROR_NEAR_KM with the same identifying words;
 * - every word that identifies it is in ONE of the hospital's names, and every word that identifies
 *   the hospital under that name is in the record ("Hospital Sant Pau" is not "Hospital Sant Pau i
 *   Santa Tecla"; "Vivantes Klinikum Am Urban" is not "Vivantes Klinikum");
 * - they are the same kind: a practice, an outpatient centre or a research institute is not the
 *   hospital it carries the name of, and a specialty in the hospital's name (heart, cancer, children)
 *   must be in the record's;
 * - a name with no identifying word ("Universitätsklinikum Leipzig") is the city's only university
 *   hospital, or is written the same;
 * - exactly one hospital fits.
 */

/** One healthcare organisation of ROR (data CC0), as the stored copy keeps it. */
export interface HospitalRecord {
  /** ROR id without the address. */
  id: string;
  /** ROR's display name first, then its other names. */
  n: string[];
  city: string;
  /** ISO country code. */
  cc: string;
  lat?: number;
  lon?: number;
  parent?: string;
}

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

/** Says "a hospital" in the languages of the registries; never identifies which one. */
const HOSPITAL_WORDS = words(
  "hospital hospitals hosp klinikum klinika kliniken klinik klinikk klinikken klinikker clinic clinics clinica clinicas clinico clinicos clinici clinique cliniques krankenhaus krankenhaeuser spital " +
    "hopital hopitaux hospitalier hospitaliere hospitaliers hospitalario hospitalaria hospitalar hospitalari ospedale ospedali ospedaliera ospedaliero " +
    "policlinico policlinica policlinic polyclinic ziekenhuis ziekenhuizen gasthuis sjukhus sjukhuset lasarett lasarettet sygehus sykehus sykehuset sairaala " +
    "szpital szpitala nemocnice nemocnica bolnica bolnisnica korhaz haigla ligonine slimnica infirmary chu chru chr chd ch hop hus umc " +
    "kliniczny klinicni klinicky klinicki kliniczne hospitalet spitalul hastanesi hastane byouin",
);
/** Says a hospital only together with "centre": "Medical Center", not "Medical University". */
const MEDICAL_WORDS = words("medisch medizinisch medizinisches medical medico medica medicale medicum");
/** Says "of a university". */
const UNIVERSITY_WORDS = words(
  "university universitaet universitat universitaets universite universitaire universitaires universitario universitaria universitari universitaris universita universitair " +
    "universitaire universiteit univ uniklinik universitetssjukhus universitetssjukhuset universitetshospital universitetshospitalet universitetssykehus universitetssykehuset " +
    "universitaetsklinikum universitaetsklinik universitaetskliniken universitaetsklinken universitaetsmedizin universitatsklinikum universitatsklinik universitatsmedizin universitaetsspital universitatsspital " +
    "academic academisch akademiska akademisches uniwersytecki uniwersytetu uniwersyteckie fakultni fakultna univerzitni univerzitna univerzitetni universiteto egyetemi yliopistollinen ulikooli tartu_ universitare teaching umc chu chru",
);
/** Words that carry no information about which hospital it is. */
const FILLER_WORDS = words(
  "centre center centro centri centrum centru central zentrum zentral zentrale health healthcare care science sciences general generale allgemeines allgemeine regional regionale regionaal regionalny provincial provinciale municipal " +
    "comunale staedtisches staedtische stadt city district national state public hsc hospice foundation fundacion fundacio fondazione fondation stiftung irccs trust nhs system systems services service board " +
    "azienda ente istituti complejo complexo complex complesso campus standort site location group gruppe grupo gruppo groupe groupement konzern company " +
    "saint sankt santa santo sant san ste sainte sao sveti doctor doctora doctors prof professor and und et y e i en of the for de del della dello dei di da do dos das du la le les los las el il lo der die den dem des das am an im in zu zur zum bei " +
    "van het een voor met aan w we ve im pw nr i z na pod o samodzielny publiczny zoz sp spzoz wojewodzki specjalistyczny wojewodztwa nad gemeinnuetzige gemeinnutzige betriebsgesellschaft holding verbund " +
    "prefectural prefecture ctr ins cli cub hub aphp aphm ap hp hcl aouc ppds edog wojewodzkie istituto istituti institut institute instituto institutet instytut ustav aou aou ao asst gh hgu hgug hu hcu hub inst fund med national nazionale nacional nationales the a o hf rhf fhf ab oyj spolka limited incorporated corp corporation co ltda eireli st",
);
/** States and regions: they name a place, so on their own they never carry a match between a university's hospital and another. */
const REGION_WORDS = words(
  "alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota " +
    "mississippi missouri montana nebraska nevada hampshire jersey mexico carolina dakota ohio oklahoma oregon pennsylvania rhode tennessee texas utah vermont virginia washington wisconsin wyoming " +
    "ontario quebec alberta manitoba saskatchewan british columbia nova scotia brunswick newfoundland queensland victoria wales tasmania north south east west northern southern eastern western american america",
);
/** What a word says about the kind of hospital, so "General Hospital X" and "Hospital General X" read alike and "X Clinic" and "X Hospital" do not. */
const KIND_WORDS: [Set<string>, string][] = [
  [words("clinic clinics clinica clinicas clinique cliniques klinik kliniken klinikk klinikken klinika"), "clinic"],
  [words("klinikum"), "klinikum"],
  [words("institut institute instituto istituto istituti institutet instytut ustav inst"), "institute"],
  [words("general generale generales allgemeines allgemeine"), "general"],
  [words("regional regionale regionaal regionalny"), "regional"],
  [words("city municipal comunale staedtisches staedtische citizens communal"), "city"],
  [words("county district provincial provinciale prefectural"), "county"],
  [words("national nationale nacional nationales state"), "national"],
  [words("central centrale zentral"), "central"],
];
const NOTHING_WORDS = words("irccs fondazione fundacion fundacio fondation foundation stiftung san santa santo sant saint sankt centre center centro centrum zentrum inst fund aou aouc asst aphp aphm ap hp hcl ppds dei an am zu zum zur au aux al the of and und et y e i de del della dello di da do dos das du la le les los las el il lo der die den dem des in van het w im for a");
/** Departments and specialties: they may follow a hospital's name, but in a hospital's own name they must agree. */
const SPECIALTY: [RegExp, string][] = [
  [/^(onkolog|oncolog|onco$|cancer|cancro|krebs|tumor|kanker|carcinom|onkol|haemato|hemato|ematolog|haemat|hamato|leukaem|lymphom)/, "cancer"],
  [/^(cardio|kardio|cardiac|heart|herz|cuore|coeur|hart$|cardiovasc|herzzentrum)/, "heart"],
  [/^(pneumo|pulmo|lung|lungen|thorax|thorac|torac|broncho|respirat|chest|poumon|longziekt)/, "lung"],
  [/^(kinder|child|pediatr|paediatr|paed|pediatric|infantil|enfant|bambin|barn|neonat)/, "children"],
  [/^(frauen|gynaek|gynak|gynec|ginec|gynaec|obstet|geburt|maternit|materno|women|woman|mujer|matern|donna|perinat|fetal|breast|mamma|brust)/, "women"],
  [/^(psychiat|psichiat|mental|nerven|psycho)/, "mind"],
  [/^(neuro|nevro|brain|stroke|epilep)/, "brain"],
  [/^(orthop|ortop|traum|unfall|spine|rheum|reuma|rhumat|ruma)/, "bone"],
  [/^(ophthal|oftalm|augen|eye|ojo|oculis)/, "eye"],
  [/^(diabet|endocrin|endokrin|metabol|nutri|stoffwechsel)/, "metabolism"],
  [/^(dermat|haut|skin|allerg)/, "skin"],
  [/^(radiolog|radiother|radioonk|radioonc|strahlen|radiat|nuklear|nuclear|imaging|radium)/, "radiation"],
  [/^(gastro|hepat|digest|proctol|endoscop)/, "digestive"],
  [/^(nephro|nefro|kidney|renal|dialys)/, "kidney"],
  [/^(urolog)/, "urology"],
  [/^(chirurg|surger|surgical|cirug|viszeral)/, "surgery"],
  [/^(infect|infekt|infecc|malattie|hiv|tropen|tropical|mikrobiol|microbiol|virolog)/, "infection"],
  [/^(rehab|reha$|palliat|geriatr)/, "rehab"],
  [/^(dental|dentist|zahn|stomatolog|odonto)/, "dental"],
  [/^(transfus|blood|blut|sang$|sangre|sangue|bloed|immunolog|haemothera)/, "blood"],
  [/^(innere|interne|interna|intern|internal|internistisch|inwendige|medicine|medizin|medizinische|medizinischen|medicina|medecine|medicin|geneeskunde|med|disease|diseases|krankheiten|erkrankungen|maladies|enfermedades|transplant|stammzell|bone|marrow|stem|cell|translational|clinical|klinische|klinischer|allgemeinmedizin|station|ward)$/, "department"],
];
/** Says a unit within a hospital; never identifies it. */
const UNIT_WORDS = words(
  "department departments dept dpt division section abteilung abt bereich fachbereich servicio servizio servicios serv service unit unite unidad unidade unita uoc uo poliklinik ambulanz sektion schwerpunkt afdeling oddzial oddeleni klinika kliniki area " +
    "i ii iii iv v vi vii floor building haus gebaeude room level director chair lehrstuhl fuer fur",
);
/** A place of its own, whatever hospital's name it carries: a practice, an outpatient centre. */
const PRACTICE = /(praxis|praxen|\bmvz\b|versorgungszentrum|versorgungszentren|tagesklinik|ambulatorium|ambulatoria|ambulatorni|ambulance\b|ordinace|ordination|przychodnia|gabinet|poradnia|berufsausuebung|\bpractice\b|physicians|associates|\bgp\b|surgery\b|surgeries|consultorio|cabinet|huisarts|\bpllc\b|\bpc\b|\bpa\b|\bllp\b|apotheke|pharmacy|laboratory|laboratoire|laboratorio|\blabor\b)/;
/** Runs studies rather than treating: a research institute or a trial-site company. */
const RESEARCH = /(research|forschung|recherche|investigac|investigacio|ricerca|ricerche|recerca|onderzoek|badan|badawcz|vyzkum|studien|study|studies|\btrials?\b|\btrial\b|biomedic|biobank|innovat|\bidibell\b|\bidibaps\b|\binserm\b)/;
const INSTITUTE = /\b(institut|institute|instituto|istituto|institutet|instytut|intezet|ustav)\b/;
const SCHOOL = /\b(school|college|faculty|fakultaet|fakultat|faculte|facultad|facolta|hochschule|universities)\b/;

/** A group, trust or health system rather than one hospital of it. */
const GROUP = /\b(health|healthcare|system|systems|group|gruppe|network|organization|organisation|trust|hospitals|services|holding|medicine|verbund|kliniken|division)\b/;
const ONE_HOSPITAL = /\b(hospital|infirmary|clinic|centre|center|klinikum|krankenhaus|centrum|ziekenhuis|sjukhus|szpital|nemocnice)\b/;
const GROUP_ALWAYS = /\b(hospital (organi[sz]ation|group|system|network)|health system|healthcare system|health network|holding)$|\bfoundation\b(?! trust)/;
const isGroup = (plain: string) => GROUP_ALWAYS.test(plain) || (GROUP.test(plain) && !ONE_HOSPITAL.test(plain));
/** In these countries "clinic" is one word for a hospital ("Universitätsklinik"); elsewhere a clinic is another place than the hospital. */
const CLINIC_IS_HOSPITAL = new Set(["DE", "AT", "CH", "LU", "LI", "PL", "CZ", "SK", "HR", "RS", "SI", "BA", "TR", "UA", "RU", "BG"]);
const CLINIC = /\b(clinic|clinics|clinica|clinicas|clinique|cliniques)\b/;
const NOT_ONLY_CLINIC = /(hospit|hopit|osped|krankenhaus|ziekenhuis|medical cent|universi|academi|umc|chu\b)/;

const COMPOUND = /^(.{4,}?)(s?krankenhaus|s?krankenhaeuser|s?klinikum|s?kliniken|s?klinik|s?hospital|s?hospitalet|s?spital|s?ziekenhuis|s?gasthuis|s?sjukhuset|s?sjukhus|s?sykehuset|s?sykehus|s?sygehus|umc|stift)$/;
/** ä/ae, ö/oe, ü/ue alike, after `normaliseName`. */
const fold = (t: string) => t.replace(/([aou])e/g, "$1");

export interface NameParts {
  /** The words that say which hospital it is. */
  ids: string[];
  /** Specialties named ("cancer", "heart"). */
  spec: Set<string>;
  hospital: boolean;
  university: boolean;
  practice: boolean;
  research: boolean;
  institute: boolean;
  school: boolean;
  /** One department listed on its own ("Universitätsklinik für Chirurgie Wien"): only its full name matches it. */
  unit: boolean;
  /** A group or trust, not one hospital. */
  group: boolean;
  /** "clinic" (only a clinic), "hospital" (says hospital, not clinic) or "". */
  type: "clinic" | "hospital" | "";
  /** City and country words in the name. */
  place: string[];
  /** Its identifying word is the university's ("CHU de Québec-Université Laval"). */
  nounUniversity: boolean;
  /** The whole name, evened out. */
  whole: string;
  /** The words as kinds, sorted: "general hospital place". Decides names without an identifying word. */
  kinds: string;
}

const folded = (s: string) => fold(normaliseName(s)).replace(/ and /g, " ").replace(/\bcentre\b/g, "center").replace(/ s(?= |$)/g, "s").trim();
const HOSPITAL_F = new Set([...HOSPITAL_WORDS].map(fold));
const UNIVERSITY_F = new Set([...UNIVERSITY_WORDS].map(fold));
const FILLER_F = new Set([...FILLER_WORDS].map(fold));
const UNIT_F = new Set([...UNIT_WORDS].map(fold));
const SPECIALTY_F = SPECIALTY.map(([re, k]) => [re, k] as const);

/** A name taken apart: the words that identify the hospital, and what kind of place it is. `places` are the city and country words. */
export function nameParts(name: string, places: Set<string>): NameParts {
  const plain = normaliseName(name);
  const ids = new Set<string>();
  const spec = new Set<string>();
  let hospital = false;
  let university = false;
  const kinds = new Set<string>();
  const place = new Set<string>();
  // "(CNUH)", "(BIDMC)": the hospital's own acronym in brackets says nothing new.
  const bracketed = new Set([...name.matchAll(/\(([A-Z][A-Za-z]{0,3}[A-Z]{1,4})\)/g)].map((m) => m[1].toLowerCase()));
  // "C&W Hospital, London": initials that say which hospital, though not in words we can compare.
  for (const m of name.matchAll(/\b([A-Z]) ?& ?([A-Z])\b/g)) ids.add(`${m[1]}&${m[2]}`.toLowerCase());
  for (const raw of plain.split(" ")) {
    if (!raw || bracketed.has(raw)) continue;
    const kind = KIND_WORDS.find(([w]) => w.has(raw))?.[1];
    if (kind) kinds.add(kind);
    if (MEDICAL_WORDS.has(raw)) continue;
    const take = (t0: string) => {
      const t = fold(t0);
      if (!t || (t.length < 2 && !/\d/.test(t))) return;
      const h = HOSPITAL_F.has(t);
      const u = UNIVERSITY_F.has(t);
      if (h) hospital = true;
      if (u) university = true;
      if (/^uniklinik|^universitatsklini|^universitatsmedizin|^universitatsspital|^universitets[sh]/.test(t)) hospital = university = true;
      if (h && !kind) kinds.add("hospital");
      if (u || /^univ/.test(t)) kinds.add("university");
      if (h || u) return;
      if (/^univ/.test(t)) {
        university = true;
        return;
      }
      if (places.has(t) || (t.length >= 6 && [...places].some((p) => (p.length >= 8 && t.length >= 8 && oneEditApart(t, p)) || (p.length >= 5 && t.length - p.length <= 3 && t.startsWith(p))))) {
        kinds.add("place");
        place.add(t);
        return;
      }
      if (!kind && FILLER_F.has(t) && !NOTHING_WORDS.has(t0)) kinds.add(t);
      if (FILLER_F.has(t) || UNIT_F.has(t)) return;
      const s = SPECIALTY_F.find(([re]) => re.test(t0) || re.test(t));
      if (s) {
        // "Kinderklinik", "Frauenklinik", "Lungenklinik" also say hospital.
        if (COMPOUND.test(t0)) hospital = true;
        if (s[1] !== "department") spec.add(s[1]);
        return;
      }
      const c = t0.match(COMPOUND);
      if (c) {
        hospital = true;
        if (c[2] === "umc") university = true;
        take(c[1]);
        return;
      }
      ids.add(t);
    };
    take(raw);
  }
  if (/\b(medical|medisch|medizinisch(es)?|medico|medicale?) (cent(er|re|rum|ro)|zentrum)\b/.test(plain)) {
    hospital = true;
    kinds.add("hospital");
  }
  const clinic = CLINIC.test(plain);
  const notOnly = NOT_ONLY_CLINIC.test(plain);
  return {
    ids: [...ids],
    spec,
    unit: /\b((?:poli)?klinik|universit\w*klinik|abteilung|department|service) (fuer|fur|of|de|d)\b/.test(plain),
    group: isGroup(plain),
    type: clinic && !notOnly ? "clinic" : !clinic && hospital ? "hospital" : "",
    place: [...place],
    nounUniversity: /\b(universite|universidad|universita|universitat) ((de|di|du|d|degli|studi) )*\p{L}{4,}/u.test(plain),
    hospital,
    university,
    practice: PRACTICE.test(plain),
    research: RESEARCH.test(plain),
    institute: INSTITUTE.test(plain),
    school: SCHOOL.test(plain) || (university && !hospital && /\bmed/.test(plain)),
    whole: folded(name.replace(/\(([A-Z][A-Za-z]{0,3}[A-Z]{1,4})\)/g, " ")).replace(/^the /, ""),
    kinds: [...kinds].sort().join(" "),
  };
}

const sameWord = (a: string, b: string) => a === b || (a.length >= 7 && b.length >= 7 && oneEditApart(a, b));
const allIn = (want: string[], have: string[]) => want.every((t) => have.some((h) => sameWord(t, h)));
const sameIds = (a: string[], b: string[]) => allIn(a, b) && allIn(b, a);

interface IndexedHospital {
  rec: HospitalRecord;
  names: NameParts[];
  /** Its names of one word ("VHIO", "MSK"): beside its full name they say nothing new. */
  short: Set<string>;
}
const shortNames = (names: NameParts[]) => new Set(names.filter((n) => !n.whole.includes(" ")).map((n) => n.whole));
/** The record's identifying words without the hospital's own acronym, unless nothing else is left. */
const without = (ids: string[], short: Set<string>) => {
  const rest = ids.filter((t) => !short.has(t));
  return rest.length ? rest : ids;
};
interface CountryIndex {
  byCity: Map<string, IndexedHospital[]>;
  /** Hospitals by whole name, for namesakes in other cities. */
  byWhole: Map<string, Set<HospitalRecord>>;
  /** By whole degree of latitude and longitude, for the search nearby. */
  byCell: Map<string, IndexedHospital[]>;
  /** What was found for a city's name, kept: a search asks about the same cities again and again. */
  cities: Map<string, { hits: IndexedHospital[]; ambiguous: boolean; places: Set<string> }>;
}
export interface HospitalIndex {
  countries: Map<string, HospitalRecord[]>;
  built: Map<string, CountryIndex>;
  /** Answers kept: every filter or page of a result asks for the same rows again. */
  answers: Map<string, HospitalRecord | null>;
}

/** Groups the list by country; each country is prepared the first time a search needs it. */
export function hospitalIndex(records: HospitalRecord[]): HospitalIndex {
  const countries = new Map<string, HospitalRecord[]>();
  for (const r of records) {
    const l = countries.get(r.cc);
    if (l) l.push(r);
    else countries.set(r.cc, [r]);
  }
  return { countries, built: new Map(), answers: new Map() };
}

/** Country-name words that are not places on their own: the "United" of "United Medical Center" is not the United States. */
const COUNTRY_NOISE = words("united states kingdom republic south north new the");
const placeWords = (city: string, country: string) =>
  new Set(
    [
      ...[city, city.replace(/\(.*?\)/g, " "), cityKeyOf(city), ...citySpellings(city)].flatMap((s) => normaliseName(s).split(" ")),
      ...normaliseName(country).split(" ").filter((t) => !COUNTRY_NOISE.has(t)),
    ]
      .map(fold)
      .filter((t) => t.length >= 3),
  );

const cell = (lat: number, lon: number) => `${Math.floor(lat)}|${Math.floor(lon)}`;

function countryIndex(ix: HospitalIndex, cc: string): CountryIndex {
  const hit = ix.built.get(cc);
  if (hit) return hit;
  for (const _ of prepareCountry(ix, cc));
  return ix.built.get(cc)!;
}

/** Lets go of the countries prepared first until at most `keep` hospitals stay prepared (the whole list takes about 25 MB). */
export function trimIndex(ix: HospitalIndex, keep = 5_000): void {
  // A large search's answers are not asked for again: its institutions are kept whole (6 MB for 17,000 rows).
  if (ix.answers.size > keep) ix.answers.clear();
  const size = (cc: string) => ix.countries.get(cc)?.length ?? 0;
  let total = [...ix.built.keys()].reduce((n, cc) => n + size(cc), 0);
  for (const cc of [...ix.built.keys()]) {
    if (total <= keep || ix.built.size === 1) return;
    ix.built.delete(cc);
    total -= size(cc);
  }
}

/** Prepares a country's hospitals step by step (the United States take a while), so a server can answer others in between. */
export function* prepareCountry(ix: HospitalIndex, cc: string): Generator<void> {
  if (ix.built.has(cc)) return;
  const byCity = new Map<string, IndexedHospital[]>();
  const byCell = new Map<string, IndexedHospital[]>();
  const byWhole = new Map<string, Set<HospitalRecord>>();
  const add = (m: Map<string, IndexedHospital[]>, k: string, h: IndexedHospital) => {
    const l = m.get(k);
    if (l) l.push(h);
    else m.set(k, [h]);
  };
  const country = new Intl.DisplayNames(["en"], { type: "region" }).of(cc) ?? "";
  for (const rec of ix.countries.get(cc) ?? []) {
    const places = placeWords(rec.city, country);
    const names = rec.n.map((n) => nameParts(cc === "JP" ? spelledOut(n, cc) : n, places));
    // "Klinik und Poliklinik für Psychiatrie und Psychotherapie": a clinic of some hospital in the city, which its name does not say.
    if (names.every((n) => n.unit && !n.place.length)) continue;
    const h = { rec, names, short: shortNames(names) };
    for (const n of h.names) byWhole.set(n.whole, (byWhole.get(n.whole) ?? new Set<HospitalRecord>()).add(rec));
    add(byCity, cityKeyOf(rec.city).split(" ")[0] ?? "", h);
    if (rec.lat !== undefined && rec.lon !== undefined) add(byCell, cell(rec.lat, rec.lon), h);
    yield;
  }
  ix.built.set(cc, { byCity, byCell, byWhole, cities: new Map() });
}

const UNIT_AFTER =
  /[\s\-–,]+(?:(?:servicio|service|serv\.?|departamento|department|dept\.?|dpt\.?|abteilung|abt\.?|unidad|unit[aé]?|u\.?o\.?c?\.?|s\.?c\.?|division|afdeling|klinik f(?:ü|ue|u)?r?\.?|clinic (?:for|of)|clinica di|medizinische klinik|med\.? klinik|poliklinik)\s.*|(?:oncolog(?:ia|ía|ie|y)|onkologie|h(?:a|ä|ae)matologie|hematolog(?:ia|ía|y)|ematologia|reumatolog(?:ia|ía|ie)|rheumatology|cardiology|pneumologie|neumolog[ií]a)(?:\s+(?:medica|médica|medicale|médicale|department|dept|e|y|and|&|und|ed)\b.*)?)$/iu;
const UNIT_BEFORE = /^(?:service|servicio|department|dept\.?|dpt|division|unit[aàé]?|clinica|u\.?o\.?)\b.{0,60}?\b(?:of|de|del|du|des|di|at|da|della|dell)\b[\s']+(?:l[a']?\s*['’]?)?(?=(?:hospital|h[oô]pital|chu\b|chru\b|ospedale|policlinico|university hosp|centre hosp|clinique))/iu;
/** A name without the unit written into it ("Hospital Clínico San Carlos Oncología"), or the name itself. */
export function withoutUnit(name: string): string {
  const a = name.replace(UNIT_BEFORE, "");
  const b = a.replace(UNIT_AFTER, "");
  // Only when a hospital is still named, and not cut at "Hospital de": then the specialty is the name.
  return /\p{L}{3}.*\s\p{L}{3}/u.test(b) && !/\b(de|di|del|of|für|fuer|the|d|la|and|und|y|e|et)['’\s]*$/iu.test(b) && /(hosp|h[oô]pital|osped|klinik|clinic|cliniq|chu\b|chru\b|spital|krankenhaus|ziekenhuis|medi[sc]\w* cent|polic|universi)/iu.test(b) ? b : a;
}

/** The parts of a record's name between separators ("Hospital de X; Servicio de Oncología"). */
export const segments = (name: string) =>
  name
    .split(/\s*[;:|/([\])]+\s*|\s+[-–—]+\s*|\s*[-–—]+\s+|,\s+/)
    .map((s) => s.trim())
    .filter((s) => /\p{L}{2}/u.test(s));

/** The same kind of place, and the specialties of the hospital's own name are in the record's. */
function kindAgrees(row: NameParts, org: NameParts, clinicIsHospital: boolean): boolean {
  if (row.practice !== org.practice || row.research !== org.research) return false;
  if (row.institute !== org.institute || row.school !== org.school) return false;
  if (row.group !== org.group) return false;
  // "ThedaCare Appleton Medical Center" is one hospital of ThedaCare.
  if (row.hospital && !org.hospital && !org.spec.size && row.place.length && !org.place.length && org.ids.length < 2) return false;
  // "Hôpital Laval" is not the "Université Laval", nor its hospital.
  if (!row.university && org.nounUniversity) return false;
  if (row.hospital && org.university && !org.hospital) return false;
  if (!clinicIsHospital && ((row.type === "clinic" && org.type === "hospital") || (row.type === "hospital" && org.type === "clinic"))) return false;
  for (const s of org.spec) if (!row.spec.has(s)) return false;
  return true;
}

/** Who runs it, as the name says: a university's hospital is not the prefecture's ("Iwate Medical University Hospital" and "Iwate Prefectural Central Hospital"). */
const LEVELS = ["city", "county", "national", "central"];
const levelsOf = (n: NameParts) => n.kinds.split(" ").filter((k) => LEVELS.includes(k));
const runsAgree = (row: NameParts, names: NameParts[]) => {
  const levels = (n: NameParts) => levelsOf(n).length > 0;
  if (row.university && !names.some((n) => n.university)) return names.some((n) => !levels(n));
  // "National Kinki Central Hospital" is not Kindai (formerly Kinki) University Hospital, though one of its names leaves "university" out.
  if (!row.university && levels(row) && names[0].university && !names.some((n) => levelsOf(n).some((k) => levelsOf(row).includes(k)))) return false;
  // "Fukuoka National Hospital" and "Fukuoka City Hospital".
  const own = levelsOf(row).filter((k) => k !== "central");
  return !own.length || names.some((n) => { const l = levelsOf(n).filter((k) => k !== "central"); return !l.length || l.some((k) => own.includes(k)); });
};

/** Every place word of one name is somewhere in the other ("Kaiser Permanente Downey" is not the one in Baldwin Park). */
const placesAgree = (a: NameParts, b: NameParts) => a.place.every((p) => b.whole.split(" ").some((w) => sameWord(w, p)));

const kmApart = (a: HospitalRecord, b: HospitalRecord) => (a.lat !== undefined && a.lon !== undefined && b.lat !== undefined && b.lon !== undefined ? distanceKm({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon }) : Infinity);

/** Both names carry a place, and not the same one: "Suwa Red Cross Hospital" (city "Nagano, Suwa") and "Nagano Red Cross Hospital". */
const placesDiffer = (a: NameParts, b: NameParts) => {
  if (!a.place.length || !b.place.length) return false;
  const keys = b.place.map(cityKeyOf);
  return !a.place.some((p) => keys.some((k) => k === cityKeyOf(p) || k.startsWith(p) || p.startsWith(k) || sameWord(k, p)));
};

function fits(row: NameParts, h: IndexedHospital, cityHospitals: IndexedHospital[], nearby = false): "whole" | "words" | null {
  const cih = CLINIC_IS_HOSPITAL.has(h.rec.cc);
  // "Praxis für Hämatologie und Onkologie" is any of them.
  const says = row.ids.length > 0 || row.place.length > 0 || !row.practice;
  if (says && row.whole.length >= 3 && h.names.some((n, i) => n.whole === row.whole && (i === 0 || !row.university || row.hospital))) return "whole";
  // From here on the record must say what it is.
  if (!row.hospital && !row.university && !row.institute && !row.spec.size && row.ids.length < 2) return null;
  // "Yale University" as a site is not taken for the hospital group that carries its name.
  if (row.university && !row.hospital) return null;
  // A chain's name alone may be any of its offices in the city.
  if (!row.hospital && /^kaiser permanente\b/.test(row.whole)) return null;
  const isUniversityHospital = (x: IndexedHospital) => x.names.some((n) => n.university && n.hospital && !n.practice && !n.research);
  const ids = row.ids;
  const bare = without(row.ids, h.short);
  const same = (n: NameParts) => n.ids.length > 0 && (sameIds(ids, n.ids) || sameIds(bare, n.ids));
  const kinds = (k: string) => k.split(" ").filter((x) => x && x !== "place").join(" ");
  for (const n of h.names) {
    // "Memorial Sloan Kettering" names its cancer centre: two or more identifying words, all of them, and no other kind of
    // place. "Queen Mary" or "British of Columbia" may as well be the university.
    if (!nearby && !n.university && !ids.some((t) => REGION_WORDS.has(t)) && !/^(queens?|kings?|imperial|trinity) /.test(row.whole) && !row.hospital && !row.practice && !row.research && !row.school && !row.group && ids.length >= 2 && !row.spec.size && [...n.spec].every((x) => x === "cancer") && !n.research && !n.institute && same(n)) return "words";
    if (n.unit || placesDiffer(row, n) || !kindAgrees(row, n, cih)) continue;
    if (nearby && !(placesAgree(row, n) && placesAgree(n, row))) continue;
    // A specialty the record names in its own (only) part must be the hospital's, unless a department follows the name.
    if (ids.length) {
      if (same(n)) {
        if (!runsAgree(row, h.names)) continue;
        if ([...row.spec].some((s) => !n.spec.has(s))) continue;
        // "University of California Los Angeles Medical Center" is not "California Hospital".
        if (ids.every((t) => REGION_WORDS.has(t)) && (!row.kinds || row.university !== n.university || row.kinds !== n.kinds)) continue;
        return "words";
      }
    } else if (!n.ids.length && row.university && row.hospital && n.university && n.hospital) {
      if ([...row.spec].some((s) => !n.spec.has(s))) continue;
      if (cityHospitals.filter(isUniversityHospital).length === 1) return "words";
    } else if (!n.ids.length && !nearby && kinds(row.kinds) === kinds(n.kinds) && (kinds(row.kinds).includes(" ") || (row.spec.size && kinds(row.kinds) !== "institute") || (row.place.length && n.place.length)) && kinds(row.kinds) && [...row.spec].every((s) => n.spec.has(s))) return "words";
  }
  return null;
}

/** Not a namesake city: within SAME_PLACE_KM when both places are known ("Springfield" in Illinois and in Massachusetts). */
const samePlace = (geo: SiteName["geo"], h: { lat?: number; lon?: number }) => !geo || h.lat === undefined || h.lon === undefined || distanceKm(geo, { lat: h.lat, lon: h.lon }) <= SAME_PLACE_KM;

/** Beyond this, a hospital in a neighbouring town must carry the record's exact name ("Maria Hilf" in Mönchengladbach is not the one in Krefeld). */
const NEXT_TOWN_KM = 12;

export interface SiteName {
  name: string;
  city: string;
  country: string;
  geo?: { lat: number; lon: number } | null;
}

const ES_LIKE = new Set(["ES", "PT", "AR", "MX", "CL", "CO", "PE", "BR", "UY"]);
/** Registry abbreviations written out, where a country's records use them ("H.U. Vall d'Hebron", "A.O.U. Careggi"). */
export function spelledOut(name: string, cc: string): string {
  if (ES_LIKE.has(cc))
    return name
      .replace(/\bH\.?\s?G\.?\s?U\.?(?=\s)/g, "Hospital General Universitario")
      .replace(/\bH\.?\s?C\.?\s?U\.?(?=\s)/g, "Hospital Clinico Universitario")
      .replace(/\bH\.?\s?U\.?(?=\s|\p{Lu}\p{Ll})/gu, "Hospital Universitario ")
      .replace(/\bC\.?\s?H\.?\s?U\.?(?=\s)/g, "Complejo Hospitalario Universitario")
      .replace(/\bC\.\s?H\.?(?=\s)/g, "Complejo Hospitalario")
      .replace(/^H\.\s?(?=\p{L})/u, "Hospital ");
  // The organisation that runs Japan's national hospitals, before the hospital's own name.
  if (cc === "JP") return name.replace(/^(?:National Hospital Organi[sz]ation|NHO)[\s,]+(?=\S+\s)/i, "");
  if (cc === "IT") return name.replace(/\bA\.?\s?O\.?\s?U\.?(?=\s)/g, "Azienda Ospedaliera Universitaria").replace(/\bA\.?\s?O\.?(?=\s)/g, "Azienda Ospedaliera");
  return name;
}

/** Whether a city's name also belongs to a place far away: always possible in the United States and Canada, elsewhere when the list itself shows it. */
function ambiguousCity(cc: string, hits: IndexedHospital[]): boolean {
  if (cc === "US" || cc === "CA") return true;
  const g = hits.filter((h) => h.rec.lat !== undefined && h.rec.lon !== undefined).map((h) => ({ lat: h.rec.lat!, lon: h.rec.lon! }));
  return g.some((x) => distanceKm(g[0], x) > SAME_PLACE_KM);
}

function cityIn(city: string, country: string, cc: string, c: CountryIndex) {
  const known = c.cities.get(city);
  if (known) return known;
  const hits = city ? (c.byCity.get(cityKeyOf(city).split(" ")[0] ?? "") ?? []).filter((h) => sameCity(h.rec.city, city)) : [];
  const found = { hits, ambiguous: ambiguousCity(cc, hits), places: placeWords(city, country) };
  if (c.cities.size >= 5_000) c.cities.clear();
  c.cities.set(city, found);
  return found;
}

/** The hospitals of a site's city. A registry's own coordinates decide only between cities of one name (some place "Genova" elsewhere). */
function hospitalsIn(site: SiteName, cc: string, c: CountryIndex): IndexedHospital[] {
  const { hits, ambiguous } = cityIn(site.city, site.country, cc, c);
  if (!hits.length || !ambiguous) return hits;
  // Without coordinates, "Springfield" could be any of them unless the hospitals listed are in one place; a large
  // city keeps its own when ROR files a few others under its name (Vic and "Barcelona", 62 km apart).
  if (!site.geo) {
    const placed = hits.filter((h) => h.rec.lat !== undefined && h.rec.lon !== undefined);
    if (!placed.length) return [];
    const middle = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1];
    const centre = { lat: middle(placed.map((h) => h.rec.lat!)), lon: middle(placed.map((h) => h.rec.lon!)) };
    const there = hits.filter((h) => samePlace(centre, h.rec));
    return there.length === hits.length || (cc !== "US" && cc !== "CA" && there.length >= 8 && there.length >= hits.length * 0.8) ? there : [];
  }
  return hits.filter((h) => samePlace(site.geo, h.rec));
}

/**
 * Where a site's city is, from the hospitals listed there: registries place some cities wrongly ("Roma" and
 * "Genova" near Rovigo). Not for the United States and Canada, where many cities share a name and the
 * registry's own coordinates tell them apart; null when the list has no hospital there or knows two such cities.
 */
export function cityPlace(site: SiteName, ix: HospitalIndex): { lat: number; lon: number } | null {
  const cc = countryCode(site.country);
  if (!cc || cc === "US" || cc === "CA" || !site.city || !ix.countries.has(cc)) return null;
  const key = cityKeyOf(site.city);
  const hits = hospitalsIn({ ...site, geo: null }, cc, countryIndex(ix, cc)).filter((h) => h.rec.lat !== undefined && h.rec.lon !== undefined && cityKeyOf(h.rec.city) === key);
  return hits.length && !ambiguousCity(cc, hits) ? { lat: hits[0].rec.lat!, lon: hits[0].rec.lon! } : null;
}

/** The hospital in ROR's list a site record names, or null when none fits or more than one does. */
export function matchHospital(site: SiteName, ix: HospitalIndex): HospitalRecord | null {
  const cc = countryCode(site.country);
  if (!cc || !ix.countries.has(cc)) return null;
  const key = `${cc}|${site.city}|${site.geo ? `${site.geo.lat},${site.geo.lon}` : ""}|${site.name}`;
  const known = ix.answers.get(key);
  if (known !== undefined) return known;
  if (ix.answers.size >= 20_000) ix.answers.clear();
  const found = decide(site, cc, ix);
  ix.answers.set(key, found);
  return found;
}

function decide(site: SiteName, cc: string, ix: HospitalIndex): HospitalRecord | null {
  const c = countryIndex(ix, cc);
  const here = hospitalsIn(site, cc, c);
  // ROR files some hospitals under a neighbouring town: those close by.
  let around: { h: IndexedHospital; km: number }[] | null = null;
  const nearby = () => {
    if (around) return around;
    around = [];
    if (!site.geo) return around;
    const { lat, lon } = site.geo;
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1])
        for (const h of c.byCell.get(cell(lat + a, lon + b)) ?? []) {
          // A degree of latitude is 111 km: most are ruled out without measuring.
          if (Math.abs(h.rec.lat! - lat) * 111 > ROR_NEAR_KM + 1 || here.includes(h)) continue;
          const km = distanceKm({ lat, lon }, { lat: h.rec.lat!, lon: h.rec.lon! });
          if (km <= ROR_NEAR_KM) around.push({ h, km });
        }
    return around;
  };
  if (!here.length && !nearby().length) return null;
  const { places } = cityIn(site.city, site.country, cc, c);
  const name = spelledOut(site.name, cc);
  const parsed = new Map<string, NameParts>();
  const partsOf = (x: string) => {
    let p = parsed.get(x);
    if (!p) parsed.set(x, (p = nameParts(x, places)));
    return p;
  };
  const one = (parts: NameParts, whole = true): HospitalRecord | "several" | null => {
    let found = here.map((h) => ({ h, how: fits(parts, h, here) })).filter((x) => x.how);
    if (found.some((x) => x.how === "whole")) found = found.filter((x) => x.how === "whole");
    if (!found.length && site.geo && parts.hospital && parts.ids.length >= 2) {
      // In a neighbouring town: the same identifying words.
      found = nearby()
        .map(({ h, km }) => ({ h, km, how: fits(parts, h, [], true) }))
        .filter((x) => x.how && (x.km <= NEXT_TOWN_KM || (whole && x.how === "whole")));
    }
    if (found.length > 1 && parts.place.length) {
      // "Yangsan Pusan National University Hospital": of two that fit, the one that carries the city in its name.
      const placed = found.filter(({ h }) => h.names.some((n) => n.place.length && placesAgree(parts, n) && placesAgree(n, parts) && sameIds(parts.ids, n.ids)));
      if (placed.length === 1) found = placed;
    }
    if (found.length > 1) return "several";
    if (!found.length) return null;
    const { h, how } = found[0];
    // "Kindai University Hospital" filed under Sakai: another hospital has exactly this name, and the one in
    // Sakai carries the city in its own. Which one is meant stays open.
    if (how === "words" && parts.ids.length && !parts.place.length && c.byWhole.has(parts.whole) && !h.names.some((n) => !n.place.length && allIn(parts.ids, n.ids) && allIn(n.ids, parts.ids))) return "several";
    if (how === "words") {
      // "Kanazawa Medical University Hospital" filed under Kanazawa is the one in Kahoku, not Kanazawa University Hospital.
      // Next door and with a name of its own it is that hospital; otherwise ("St. Mary's Hospital") it stays open.
      const namesakes = parts.hospital ? [...(c.byWhole.get(parts.whole) ?? [])].filter((x) => x !== h.rec && kmApart(x, h.rec) <= 50) : [];
      if (namesakes.length === 1 && kmApart(namesakes[0], h.rec) <= 15 && (parts.university || parts.ids.length >= 2)) return namesakes[0];
      if (namesakes.length) return "several";
      // "Hawaii Cancer Care Inc-Liliha", "Seoul National University Hospital Healthcare System Gangnam Center": the record
      // contains another hospital's whole name, and the rest does not name this one as a hospital.
      const inside = (x: IndexedHospital) => x.names.map((n) => n.whole).filter((w) => w.length >= 12 && w.includes(" ") && ` ${parts.whole} `.includes(` ${w} `)).sort((a, b) => b.length - a.length)[0] ?? "";
      const own = inside(h).length;
      for (const x of here) {
        const other = x === h ? "" : inside(x);
        if (other.length <= own) continue;
        const rest = partsOf(` ${parts.whole} `.replace(` ${other} `, " ").trim());
        if (!rest.hospital || !h.names.some((n) => n.ids.length && allIn(n.ids, rest.ids))) return "several";
      }
    }
    return h.rec;
  };
  // "University of Southampton NHS Foundation Trust, Southampton General Hospital", "Vancouver General Hospital/UBC":
  // a part that is exactly one hospital's name says more than the trust or university beside it.
  const exact = new Set(
    segments(name)
      .map(partsOf)
      .filter((p) => p.hospital && !p.group && (p.ids.length || (p.place.length && !p.university)))
      .flatMap((p) => here.filter((h) => h.names.some((n) => n.whole === p.whole && !n.group && !/\btrust\b/.test(n.whole))).map((h) => h.rec)),
  );
  for (const x of new Set([name, withoutUnit(name)])) {
    const parts = partsOf(x);
    const direct = one(parts, segments(x).length < 2);
    if (direct === "several") return null;
    // "Healthcare System Gangnam Center, Seoul National University Hospital": the word that decided comes from a part
    // that is no hospital, beside a part that is another one.
    if (direct && parts.ids.length) {
      const read = segments(x).map(partsOf);
      const other = read.filter((p) => !p.ids.length && p.hospital).map((p) => one(p, false));
      if (read.filter((p) => p.ids.length).every((p) => !p.hospital) && other.some((o) => o && o !== "several" && o.id !== direct.id)) return null;
    }
    if (direct) return exact.size === 1 && !direct.n.some((n) => folded(n) === folded(x)) ? [...exact][0] : direct;
  }
  // "Universitätsklinikum X, Klinik für Onkologie": one part names the hospital, the others only a unit in it.
  const parts = segments(name);
  if (parts.length < 2) return null;
  const read = parts.map(partsOf);
  const hits = new Map<string, HospitalRecord>();
  for (let i = 0; i < read.length; i++) {
    const p = read[i];
    if (!p.hospital && !p.university) continue;
    // Any other part that names something of its own leaves it open which place is meant.
    const others = read.filter((o, j) => j !== i && (o.ids.length || (o.type === "hospital" && o.spec.size && !o.unit) || o.practice || o.research || o.institute || o.school));
    const hit = one(p, false);
    // "Severance Hospital, Yonsei University Health System": the other part is the hospital's own parent.
    const parent = hit && hit !== "several" && hit.parent ? folded(hit.parent) : "";
    // Not when a slash puts it beside a parent that is no hospital group: then the record names two ("Rhode Island Hospital / Hasbro Children's Hospital").
    if (others.length && (!parent || !others.every((o) => o.whole === parent) || (/\//.test(name) && others.some((o) => !o.group)))) continue;
    if (hit === "several") return null;
    if (hit) hits.set(hit.id, hit);
  }
  return hits.size === 1 ? [...hits.values()][0] : null;
}

/** A hospital in the list as a ROR match, as the rest of the tool uses it. */
export const hospitalAsRor = (h: HospitalRecord): RorMatch => ({
  id: `https://ror.org/${h.id}`,
  name: h.n[0],
  city: h.city,
  score: 1,
  ...(h.parent ? { parent: h.parent } : {}),
  ...(h.lat !== undefined && h.lon !== undefined ? { lat: h.lat, lon: h.lon } : {}),
  names: h.n,
});

const orgAsHospital = (m: RorMatch, cc: string): HospitalRecord => ({
  id: m.id,
  n: m.names?.length ? m.names : [m.name],
  city: m.city,
  cc,
  ...(m.lat !== undefined && m.lon !== undefined ? { lat: m.lat, lon: m.lon } : {}),
});

/**
 * Checks a match ROR's own affiliation search proposed (`acceptRorMatch`) by the same standard, because its
 * score alone took University Hospitals Cleveland for Cleveland Clinic and Vall d'Hebron University Hospital
 * for the Institute of Oncology on its campus. ROR's score is evidence too, so words the record leaves out
 * are allowed ("Gustave Roussy" for "Institut Gustave Roussy"); another kind of place, a specialty the record
 * does not name, or a name without any identifying word that is not the same kind of hospital are not.
 */
export function confirmRorMatch(site: SiteName, m: RorMatch): boolean {
  const cc = countryCode(site.country);
  if ((cc === "US" || cc === "CA") && !samePlace(site.geo, m)) return false;
  const name = spelledOut(site.name, cc);
  const places = placeWords(site.city, site.country);
  for (const p of placeWords(m.city, site.country)) places.add(p);
  const names = (m.names?.length ? m.names : [m.name]).map((n) => nameParts(cc === "JP" ? spelledOut(n, cc) : n, places));
  const short = shortNames(names);
  const parts = segments(name).map((x) => nameParts(x, places));
  // One part names the hospital and no other part names anything of its own: "Chi Mei Medical Center, Liouying" is a branch.
  const named = parts.length > 1 ? parts.filter((p, i) => (p.hospital || p.institute) && p.ids.length && !parts.some((o, j) => j !== i && (o.ids.length || o.practice || o.research))) : [];
  // "Emory University/Children's Healthcare of Atlanta": a university beside a hospital, and either may be the site.
  if (/\//.test(name) && names.every((n) => !n.hospital) && parts.some((p) => p.university && !p.hospital) && parts.some((p) => !p.university || p.hospital) && parts.some((p) => p.hospital || (!p.university && p.spec.size && !p.unit))) return false;
  return [nameParts(name, places), nameParts(withoutUnit(name), places), ...named].some((row) => confirms(row, names, short, CLINIC_IS_HOSPITAL.has(cc)));
}

function confirms(row: NameParts, names: NameParts[], short: Set<string>, clinicIsHospital: boolean): boolean {
  if (names.some((n) => n.whole === row.whole)) return true;
  const ids = without(row.ids, short);
  return names.some((n) => {
    if (!row.hospital && !row.practice && !row.research && !row.group && ids.length >= 2 && !row.spec.size && !n.research && !n.institute && sameIds(ids, n.ids)) return true;
    if (n.unit || (n.university && !n.hospital && !n.institute && (row.institute || row.hospital))) return false;
    if (row.practice !== n.practice || row.research !== n.research || row.group !== n.group || (n.institute && !row.institute)) return false;
    if (!clinicIsHospital && row.type && n.type && row.type !== n.type) return false;
    for (const s of n.spec) if (!row.spec.has(s)) return false;
    if (!ids.length || ids.every((t) => REGION_WORDS.has(t)))
      return row.kinds === n.kinds || (row.university && row.hospital && n.university && n.hospital && allIn(ids, n.ids) && allIn(n.ids, ids));
    return allIn(ids, n.ids);
  });
}

/**
 * Matches a row against the organisations already matched in the same search (universities and institutes are
 * not in the hospital list), by the same rules and without a request. `known` leaves out those every row was
 * compared with already.
 */
export function matchedOrganisations(sites: Site[], matches: Map<string, RorMatch>, known?: (id: string) => boolean): (s: Site) => RorMatch | null {
  const byId = new Map<string, RorMatch>();
  const records: HospitalRecord[] = [];
  for (const s of sites) {
    const m = matches.get(s.key);
    const cc = m && countryCode(s.country);
    if (!m || !cc || byId.has(m.id) || known?.(m.id)) continue;
    byId.set(m.id, m);
    records.push(orgAsHospital(m, cc));
  }
  const ix = hospitalIndex(records);
  return (s) => {
    const hit = s.alias?.ror ? null : matchHospital(s, ix);
    return hit && { ...byId.get(hit.id)!, score: 0 };
  };
}

/** The matches with every row `matchedOrganisations` recognises added. */
export function matchByRorNames(sites: Site[], matches: Map<string, RorMatch>): Map<string, RorMatch> {
  const match = matchedOrganisations(sites, matches);
  const out = new Map(matches);
  for (const s of sites) {
    const m = out.has(s.key) ? null : match(s);
    if (m) out.set(s.key, m);
  }
  return out;
}
