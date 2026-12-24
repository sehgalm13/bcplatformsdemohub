import assert from "node:assert/strict";
import { test } from "node:test";
import { cityPlace, confirmRorMatch, hospitalAsRor, hospitalIndex, matchHospital, prepareCountry, segments, spelledOut, withoutUnit, type HospitalRecord } from "../src/lib/hospital-match-model";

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
