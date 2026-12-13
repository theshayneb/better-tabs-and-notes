// Broken Link Repair's own tests (MIT), ported as they are; see NOTICE.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { editDistance, normalizeName, NoteCandidate, rankCandidates } from "../src/features/brokenLinks/links/similarity";

const note = (name: string, aliases: string[] = []): NoteCandidate => ({ path: `${name}.md`, name, aliases });

test("editDistance cuenta el intercambio de dos letras como un solo error", () => {
  assert.equal(editDistance("alxe", "alex"), 1);
  assert.equal(editDistance("laex", "alex"), 1);
  // `Axel` y `Alex` cambian dos letras que no son contiguas: son dos errores.
  assert.equal(editDistance("axel", "alex"), 2);
  assert.equal(editDistance("alex", "alex"), 0);
  assert.equal(editDistance("alex", "alexa"), 1);
  assert.equal(editDistance("alex", "alx"), 1);
  assert.equal(editDistance("alex", "olex"), 1);
  assert.equal(editDistance("", "abc"), 3);
  assert.equal(editDistance("kitten", "sitting"), 3);
});

test("normalizeName ignora mayúsculas, acentos y espacios sobrantes", () => {
  assert.equal(normalizeName("  Álex   Núñez "), "alex nunez");
});

test("rankCandidates pone primero la nota más parecida", () => {
  const result = rankCandidates("Axel", [note("Zorro"), note("Alex"), note("Alexandria"), note("Axe")]);
  assert.deepEqual(result.slice(0, 2).map((s) => s.candidate.name), ["Axe", "Alex"]);
  assert.equal(result[1].distance, 2);
  assert.equal(result[0].byAlias, false);
});

test("rankCandidates compara también con los aliases de propiedad", () => {
  const result = rankCandidates("Lord Alx", [note("Alejandro Magno", ["Lord Alex"])]);
  assert.equal(result.length, 1);
  assert.equal(result[0].matched, "Lord Alex");
  assert.equal(result[0].byAlias, true);
  assert.equal(result[0].distance, 1);
});

test("rankCandidates muestra todas las notas a una o dos letras, aunque sean más de cinco", () => {
  const candidates = ["Alex", "Alec", "Alez", "Aley", "Alev", "Aleb", "Alen"].map((n) => note(n));
  const result = rankCandidates("Axel", candidates);
  assert.equal(result.length, 7);
  assert.ok(result.every((s) => s.distance <= 2));
});

test("rankCandidates completa hasta cinco con las siguientes más parecidas", () => {
  const candidates = [
    note("Alex"), note("Alexander"), note("Maxwell"), note("Axelrod"), note("Axolote"),
    note("Excalibur"), note("Zzzzzzzzzzzz"),
  ];
  const result = rankCandidates("Axel", candidates);
  assert.equal(result[0].candidate.name, "Alex");
  assert.ok(result.length <= 5);
  assert.ok(result.some((s) => s.candidate.name === "Axelrod"));
  assert.ok(!result.some((s) => s.candidate.name === "Zzzzzzzzzzzz"));
});

test("rankCandidates propone la nota cuyo nombre está contenido en el roto", () => {
  const result = rankCandidates("Lord Alex de Erendis", [note("Alex"), note("Castillo")]);
  assert.deepEqual(result.map((s) => s.candidate.name), ["Alex"]);
});

test("rankCandidates no propone notas sin relación ni iguala nombres muy cortos", () => {
  assert.deepEqual(rankCandidates("Axel", [note("Montaña"), note("Río")]), []);
  assert.deepEqual(rankCandidates("Al", [note("Bo")]), []);
});

test("rankCandidates marca como probable errata solo lo muy parecido o contenido", () => {
  const result = rankCandidates("Axel", [note("Alex"), note("Axelrod"), note("Maxwell")]);
  const likely = Object.fromEntries(result.map((s) => [s.candidate.name, s.likely]));
  assert.deepEqual(likely, { Alex: true, Axelrod: true, Maxwell: false });
  assert.deepEqual(rankCandidates("Atraxia", [note("Alex"), note("Castillo")]).filter((s) => s.likely), []);
});

test("rankCandidates prefiere el alias cuando se parece más que el nombre", () => {
  const result = rankCandidates("Axel", [note("Alejandro", ["Alex"])]);
  assert.equal(result[0].matched, "Alex");
  assert.equal(result[0].byAlias, true);
  assert.equal(result[0].likely, true);
});

test("rankCandidates sugiere notas aún sin crear y no compara un destino consigo mismo", () => {
  const barov: NoteCandidate = { path: "Barov", name: "Barov", aliases: [], missing: true };
  const zarovich: NoteCandidate = { path: "Barov von Zarovich", name: "Barov von Zarovich", aliases: [], missing: true };
  const result = rankCandidates("Barov", [barov, zarovich, note("Castillo")], barov);
  assert.deepEqual(result.map((s) => s.candidate.name), ["Barov von Zarovich"]);
  assert.equal(result[0].likely, true);
  assert.equal(result[0].candidate.missing, true);
});

test("rankCandidates pone la nota que existe antes que la que no, a igual parecido", () => {
  const missing: NoteCandidate = { path: "Alec", name: "Alec", aliases: [], missing: true };
  const result = rankCandidates("Alex", [missing, note("Aleb")]);
  assert.deepEqual(result.map((s) => s.candidate.name), ["Aleb", "Alec"]);
});
