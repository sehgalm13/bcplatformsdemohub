import assert from "node:assert/strict";
import { test } from "node:test";
import { cityPlace, confirmRorMatch, hospitalAsRor, hospitalIndex, matchHospital, prepareCountry, segments, spelledOut, trimIndex, withoutUnit, type HospitalRecord } from "../src/lib/hospital-match-model";

// Fictional hospitals. Each test is a pattern met (and once got wrong) while reading real matches by hand.
let n = 0;
const h = (cc: string, city: string, names: string[], at: [number, number] = [50, 10]): HospitalRecord => ({ id: `0fict${++n}`, n: names, city, cc, lat: at[0], lon: at[1] });
const match = (list: HospitalRecord[], name: string, city: string, country: string, geo?: { lat: number; lon: number }) => matchHospital({ name, city, country, geo }, hospitalIndex(list))?.n[0] ?? null;

const german = [
  h("DE", "Musterstadt", ["University Hospital Musterstadt", "Universitätsklinikum Musterstadt"]),
  h("DE", "Musterstadt", ["Krankenhaus Beispielberg"]),
  h("DE", "Musterstadt", ["Klinikum Musterstadt"]),
];
const de = (name: string, city = "Musterstadt") => match(german, name, city, "Germany");

test("one hospital under its spellings, departments and abbreviations", () => {
  for (const name of [
    "Universitaetsklinikum Musterstadt AöR",
    "Universitätsklinikum Musterstadt, Klinik für Hämatologie und Onkologie",
    "Musterstadt University Hospital",
    "Department of Neurology, University Hospital Musterstadt",
  ])
    assert.equal(de(name), "University Hospital Musterstadt", name);
  assert.equal(de("Beispielberg Krankenhaus - Innere Medizin"), "Krankenhaus Beispielberg");
  assert.equal(de("Klinikum Musterstadt gGmbH"), "Klinikum Musterstadt");
});

test("a doubtful match is not made", () => {
  // A practice, another city, another country, a name that says nothing.
  assert.equal(de("Praxis für Hämatologie Beispielberg"), null);
  assert.equal(de("Universitätsklinikum Musterstadt", "Anderstadt"), null);
  assert.equal(match(german, "University Hospital Musterstadt", "Musterstadt", "Austria"), null);
  assert.equal(de("Krankenhaus Beispielberg Süd"), null);
  assert.equal(de("Medizinisches Zentrum"), null);
  // Two hospitals fit: neither is taken.
  assert.equal(match([h("DE", "Musterstadt", ["Sankt Beispiel Krankenhaus"]), h("DE", "Musterstadt", ["Krankenhaus St. Beispiel"])], "Beispiel Hospital", "Musterstadt", "Germany"), null);
});

test("the subject and kind of a place must agree", () => {
  const es = [h("ES", "Ejemplo", ["Instituto Ejemplar de Oncología"]), h("ES", "Ejemplo", ["Hospital Infantil Ejemplar"])];
  assert.equal(match(es, "Hospital Ejemplar", "Ejemplo", "Spain"), null, "neither the institute nor the children's hospital");
  // A university is not a hospital that shares its name.
  assert.equal(match([h("CA", "Exampleville", ["Université Exemplaire"])], "Hôpital Exemplaire", "Exampleville", "Canada", { lat: 50, lon: 10 }), null);
});

test("who runs a hospital must agree", () => {
  const jp = [h("JP", "Reisho", ["Reisho Prefectural Central Hospital"]), h("JP", "Reisho", ["Reisho City Hospital"])];
  assert.equal(match(jp, "Reisho Medical University Hospital", "Reisho", "Japan"), null);
  assert.equal(match(jp, "Reisho National Hospital", "Reisho", "Japan"), null);
});

test("country words are not a hospital's place", () => {
  // "United" of a hospital's name is not the United States.
  const us = [h("US", "Exampleville", ["United Medical Center"])];
  assert.equal(match(us, "Exampleville Hospital Center", "Exampleville", "United States", { lat: 50, lon: 10 }), null);
  assert.equal(match(us, "United Medical Center", "Exampleville", "United States", { lat: 50, lon: 10 }), "United Medical Center");
});

test("cities of one name in the United States are told apart by their place", () => {
  const us = [h("US", "Exampleville", ["Exampleville Memorial Hospital"], [40, -90])];
  assert.equal(match(us, "Exampleville Memorial Hospital", "Exampleville", "United States", { lat: 40.1, lon: -90 }), "Exampleville Memorial Hospital");
  assert.equal(match(us, "Exampleville Memorial Hospital", "Exampleville", "United States", { lat: 44, lon: -120 }), null);
});

test("letters without a plain form and hospital words of other languages are read", () => {
  const pl = [h("PL", "Przykładów", ["Szpital Kliniczny Łukowy"]), h("PL", "Przykładów", ["Wojewódzki Szpital Zachodni"])];
  assert.equal(match(pl, "Szpital Kliniczny Lukowy", "Przykladow", "Poland"), "Szpital Kliniczny Łukowy");
  assert.equal(spelledOut("A.O.U. Esempio", "IT"), "Azienda Ospedaliera Universitaria Esempio");
  assert.equal(spelledOut("H.U. Ejemplo", "ES").replace(/\s+/g, " "), "Hospital Universitario Ejemplo");
  assert.equal(withoutUnit("Hospital Ejemplar Oncología"), "Hospital Ejemplar");
  assert.ok(segments("Example Trust - Example Hospital").length === 2);
});

test("a part that is exactly one hospital wins over the trust beside it", () => {
  const gb = [h("GB", "Exampleton", ["University Hospitals Exampleton NHS Trust"]), h("GB", "Exampleton", ["Sampleford Hospital"])];
  assert.equal(match(gb, "University Hospitals Exampleton NHS Trust - Sampleford Hospital", "Exampleton", "United Kingdom"), "Sampleford Hospital");
});

test("cityPlace: a city's place from the list, never in the United States", () => {
  const ix = hospitalIndex([...german, h("US", "Exampleville", ["Example Hospital"], [40, -90])]);
  assert.deepEqual(cityPlace({ name: "x", city: "Musterstadt", country: "Germany" }, ix), { lat: 50, lon: 10 });
  assert.equal(cityPlace({ name: "x", city: "Exampleville", country: "United States" }, ix), null);
  assert.equal(cityPlace({ name: "x", city: "Unbekannt", country: "Germany" }, ix), null);
});

test("confirmRorMatch refuses another place of the same campus", () => {
  const site = { name: "Hospital Universitario Ejemplar", city: "Ejemplo", country: "Spain" };
  const m = (name: string) => hospitalAsRor(h("ES", "Ejemplo", [name]));
  assert.equal(confirmRorMatch(site, m("Hospital Universitario Ejemplar")), true);
  assert.equal(confirmRorMatch(site, m("Instituto de Oncología Ejemplar")), false);
});

test("prepareCountry gives the server a chance to answer after every hospital, once per country", () => {
  const ix = hospitalIndex(german);
  assert.equal([...prepareCountry(ix, "DE")].length, 3);
  assert.equal([...prepareCountry(ix, "DE")].length, 0);
});

test("a part that names the hospital's own parent does not hide the hospital", () => {
  const kr = [{ ...h("KR", "Yesi", ["Sample Hospital"]), parent: "Exemplary University Health System" }, h("KR", "Yesi", ["Model Hospital"])];
  assert.equal(match(kr, "Sample Hospital, Exemplary University Health System", "Yesi", "South Korea"), "Sample Hospital");
  assert.equal(match(kr, "Model Hospital, Exemplary University Health System", "Yesi", "South Korea"), null, "not that hospital's parent");
  const both = [{ ...h("KR", "Yesi", ["Sample Children's Hospital"]), parent: "Model General Hospital" }, h("KR", "Yesi", ["Model General Hospital"])];
  assert.equal(match(both, "Model General Hospital / Sample Children's Hospital", "Yesi", "South Korea"), null, "two hospitals are named");
});

test("one city under its spellings, and hospital words written as one", () => {
  assert.equal(match([h("CH", "Saint Muster", ["Kantonsspital St. Muster"])], "Kantonsspital St. Muster", "Sankt Muster", "Switzerland"), "Kantonsspital St. Muster");
  assert.equal(match([h("DK", "Prøveby", ["Prøveby University Hospital"])], "Prøveby Universitetshospital", "Prøveby N", "Denmark"), "Prøveby University Hospital");
  assert.equal(match([h("JP", "Reisho", ["Reisho Mihon Cancer Center"])], "National Hospital Organization Reisho Mihon Cancer Center", "Reisho", "Japan"), "Reisho Mihon Cancer Center");
});

test("a city field with two places, and clinics listed without their hospital", () => {
  const jp = [h("JP", "Mihono", ["Mihono Red Cross Hospital"])];
  assert.equal(match(jp, "Reisho Red Cross Hospital", "Mihono, Reisho", "Japan"), null);
  assert.equal(match(jp, "Mihono Red Cross Hospital Internal Medicine", "Mihono, Reisho", "Japan"), "Mihono Red Cross Hospital");
  const de = [h("DE", "Musterstadt", ["Klinik und Poliklinik für Psychiatrie und Psychotherapie"]), h("DE", "Musterstadt", ["Universitätsklinikum Musterstadt"])];
  assert.equal(match(de, "Klinik für Psychiatrie", "Musterstadt", "Germany"), null);
  assert.equal(match(de, "Klinik für Psychiatrie und Psychotherapie, Universitätsklinikum Musterstadt", "Musterstadt", "Germany"), "Universitätsklinikum Musterstadt");
  const gb = [h("GB", "Samplewich", ["Royal Samplewich Hospital"])];
  assert.equal(match(gb, "C&W Hospital, Samplewich", "Samplewich", "United Kingdom"), null, "initials name another hospital");
});

test("the hospital that has exactly this name next door, and a record that contains another hospital's name", () => {
  const near = (city: string, n: string[], lat: number) => ({ ...h("JP", city, n), lat, lon: 140 });
  const jp = [near("Mihono", ["Mihono University Hospital"], 36), near("Reisho", ["Mihono Medical University Hospital"], 36.08), near("Mihono", ["St. Sample Medical Center"], 36), near("Reisho", ["St. Sample Hospital"], 36.08)];
  assert.equal(match(jp, "Mihono Medical University Hospital", "Mihono", "Japan"), "Mihono Medical University Hospital");
  assert.equal(match(jp, "St. Sample Hospital", "Mihono", "Japan"), null, "a common name next door stays open");
  const kin = [h("JP", "Mihono", ["Reidai University Hospital", "Reiki Hospital"])];
  assert.equal(match(kin, "National Reiki Central Hospital", "Mihono", "Japan"), null, "a national hospital is not the university's");
  const kr = [h("KR", "Yesi", ["Exemplary National University Hospital"]), h("KR", "Yesi", ["Yesi Medical Center", "Bongdong General Hospital"])];
  assert.equal(match(kr, "Exemplary National University Hospital Healthcare System Bongdong Center", "Yesi", "South Korea"), null);
});

test("prepared countries are let go of, oldest first, and prepared again when asked", () => {
  const ix = hospitalIndex([h("DE", "Musterstadt", ["Klinikum Musterstadt"]), h("FR", "Exempleville", ["Hôpital Exemple"]), h("IT", "Esempio", ["Ospedale Prova"])]);
  for (const cc of ["DE", "FR", "IT"]) for (const _ of prepareCountry(ix, cc)) void _;
  trimIndex(ix, 1);
  assert.deepEqual([...ix.built.keys()], ["IT"]);
  assert.equal(matchHospital({ name: "Klinikum Musterstadt", city: "Musterstadt", country: "Germany", geo: null }, ix)?.n[0], "Klinikum Musterstadt");
});

test("a large city keeps its hospitals when ROR files one far away under its name, and local city names are places", () => {
  const at = (n: string, lat: number) => ({ ...h("DE", "Munich", [n]), lat, lon: 11.6 });
  const city = [...Array.from({ length: 9 }, (_, i) => at(`Klinik Beispiel${"abcdefghi"[i]}`, 48.1)), at("Klinik Fernort", 49.2)];
  assert.equal(match(city, "Klinik Beispielc", "München", "Germany"), "Klinik Beispielc");
  assert.equal(match(city, "Klinik Fernort", "München", "Germany"), null, "the one far away is not the city's");
  assert.equal(match(city.slice(6), "Klinik Beispielh", "München", "Germany"), null, "few hospitals: which town is meant stays open");
  assert.equal(match([at("München Klinik", 48.1)], "Klinikum der Universität München", "Munich", "Germany"), null, "the university's hospital is not the city's");
});
