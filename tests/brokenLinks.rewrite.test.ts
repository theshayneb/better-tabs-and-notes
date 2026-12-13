// Broken Link Repair's own tests (MIT), ported as they are; see NOTICE.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { applyEdits, replaceInValue, rewriteLinkTarget, targetFromGeneratedLink, withAlias } from "../src/features/brokenLinks/links/rewrite";

const target = { wiki: "Alex", markdown: "Alex.md" };
const nested = { wiki: "Gente/Alex Rey", markdown: "Gente/Alex Rey.md" };

test("rewriteLinkTarget cambia el destino de un wikilink", () => {
  assert.equal(rewriteLinkTarget("[[Axel]]", target), "[[Alex]]");
  assert.equal(rewriteLinkTarget("[[Carpeta/Axel]]", target), "[[Alex]]");
  assert.equal(rewriteLinkTarget("[[Axel]]", nested), "[[Gente/Alex Rey]]");
});

test("rewriteLinkTarget conserva sección, bloque, texto visible y embed", () => {
  assert.equal(rewriteLinkTarget("[[Axel#Sección]]", target), "[[Alex#Sección]]");
  assert.equal(rewriteLinkTarget("[[Axel#^bloque]]", target), "[[Alex#^bloque]]");
  assert.equal(rewriteLinkTarget("[[Axel|el tipo]]", target), "[[Alex|el tipo]]");
  assert.equal(rewriteLinkTarget("[[Axel#Sección|el tipo]]", target), "[[Alex#Sección|el tipo]]");
  assert.equal(rewriteLinkTarget("![[Axel]]", target), "![[Alex]]");
  assert.equal(rewriteLinkTarget("![[Axel#Sección|300]]", target), "![[Alex#Sección|300]]");
});

test("rewriteLinkTarget respeta la barra escapada de los enlaces dentro de tablas", () => {
  assert.equal(rewriteLinkTarget("[[Axel\\|el tipo]]", target), "[[Alex\\|el tipo]]");
});

test("rewriteLinkTarget cambia el destino de un enlace markdown", () => {
  assert.equal(rewriteLinkTarget("[el tipo](Axel.md)", target), "[el tipo](Alex.md)");
  assert.equal(rewriteLinkTarget("[el tipo](Axel)", target), "[el tipo](Alex.md)");
  assert.equal(rewriteLinkTarget("[el tipo](Axel%20Rey.md#Sección)", nested), "[el tipo](Gente/Alex%20Rey.md#Sección)");
  assert.equal(rewriteLinkTarget("[el tipo](<Axel Rey.md>)", nested), "[el tipo](<Gente/Alex Rey.md>)");
  assert.equal(rewriteLinkTarget('[el tipo](Axel.md "título")', target), '[el tipo](Alex.md "título")');
  assert.equal(rewriteLinkTarget("![](Axel.md)", target), "![](Alex.md)");
  assert.equal(rewriteLinkTarget("[a [b] c](Axel_(uno).md)", target), "[a [b] c](Alex.md)");
});

test("rewriteLinkTarget devuelve null si el texto no es un enlace", () => {
  assert.equal(rewriteLinkTarget("Axel", target), null);
  assert.equal(rewriteLinkTarget("[[Axel", target), null);
});

test("applyEdits aplica todos los cambios aunque lleguen desordenados", () => {
  const text = "Vi a [[Axel]] y luego a [[Axel|él]].";
  const first = text.indexOf("[[Axel]]");
  const second = text.indexOf("[[Axel|él]]");
  const result = applyEdits(text, [
    { start: first, end: first + 8, expected: "[[Axel]]", replacement: "[[Alex]]" },
    { start: second, end: second + 11, expected: "[[Axel|él]]", replacement: "[[Alex|él]]" },
  ]);
  assert.equal(result.text, "Vi a [[Alex]] y luego a [[Alex|él]].");
  assert.equal(result.applied, 2);
  assert.equal(result.skipped, 0);
});

test("applyEdits salta el cambio cuando el texto ya no coincide", () => {
  const text = "Antes [[Otro]] y [[Axel]].";
  const result = applyEdits(text, [
    { start: 6, end: 14, expected: "[[Axel]]", replacement: "[[Alex]]" },
    { start: 17, end: 25, expected: "[[Axel]]", replacement: "[[Alex]]" },
    { start: 90, end: 98, expected: "[[Axel]]", replacement: "[[Alex]]" },
  ]);
  assert.equal(result.text, "Antes [[Otro]] y [[Alex]].");
  assert.equal(result.applied, 1);
  assert.equal(result.skipped, 2);
});

test("targetFromGeneratedLink lee el destino de un enlace generado por Obsidian", () => {
  assert.deepEqual(targetFromGeneratedLink("[[Alex]]"), { wiki: "Alex", markdown: "Alex.md" });
  assert.deepEqual(targetFromGeneratedLink("[[Gente/Alex Rey|Alex Rey]]"), { wiki: "Gente/Alex Rey", markdown: "Gente/Alex Rey.md" });
  assert.deepEqual(targetFromGeneratedLink("[Alex Rey](Gente/Alex%20Rey.md)"), { wiki: "Gente/Alex Rey", markdown: "Gente/Alex Rey.md" });
  assert.deepEqual(targetFromGeneratedLink("[Alex](../Alex.md)"), { wiki: "../Alex", markdown: "../Alex.md" });
  assert.equal(targetFromGeneratedLink("Alex"), null);
});

test("replaceInValue sustituye el enlace en textos, listas y objetos", () => {
  assert.deepEqual(replaceInValue("[[Axel]]", "[[Axel]]", "[[Alex]]"), { value: "[[Alex]]", count: 1 });
  assert.deepEqual(
    replaceInValue(["[[Axel]]", "[[Zed]]", "ver [[Axel]] y [[Axel]]"], "[[Axel]]", "[[Alex]]"),
    { value: ["[[Alex]]", "[[Zed]]", "ver [[Alex]] y [[Alex]]"], count: 3 },
  );
  assert.deepEqual(
    replaceInValue({ jefe: "[[Axel]]", edad: 30 }, "[[Axel]]", "[[Alex]]"),
    { value: { jefe: "[[Alex]]", edad: 30 }, count: 1 },
  );
  assert.deepEqual(replaceInValue(null, "[[Axel]]", "[[Alex]]"), { value: null, count: 0 });
});

test("withAlias añade el alias a lo que haya en la propiedad", () => {
  assert.deepEqual(withAlias(undefined, "Axel"), ["Axel"]);
  assert.deepEqual(withAlias(null, "Axel"), ["Axel"]);
  assert.deepEqual(withAlias("Lord Alex", "Axel"), ["Lord Alex", "Axel"]);
  assert.deepEqual(withAlias(["Lord Alex"], " Axel "), ["Lord Alex", "Axel"]);
  assert.equal(withAlias(["Lord Alex", "axel"], "Axel"), null);
  assert.equal(withAlias(["Lord Alex"], "  "), null);
});

test("rewriteLinkTarget puede conservar el nombre antiguo como texto visible", () => {
  const zarovich = { wiki: "Barov von Zarovich", markdown: "Barov von Zarovich.md" };
  const keep = { keepText: true };
  assert.equal(rewriteLinkTarget("[[Barov]]", zarovich, keep), "[[Barov von Zarovich|Barov]]");
  assert.equal(rewriteLinkTarget("[[Gente/Barov]]", zarovich, keep), "[[Barov von Zarovich|Barov]]");
  // Con texto propio, sección o embed, el enlace se deja como estaba.
  assert.equal(rewriteLinkTarget("[[Barov|el conde]]", zarovich, keep), "[[Barov von Zarovich|el conde]]");
  assert.equal(rewriteLinkTarget("[[Barov#Historia]]", zarovich, keep), "[[Barov von Zarovich#Historia]]");
  assert.equal(rewriteLinkTarget("![[Barov]]", zarovich, keep), "![[Barov von Zarovich]]");
  assert.equal(rewriteLinkTarget("[Barov](Barov.md)", zarovich, keep), "[Barov](Barov%20von%20Zarovich.md)");
  // En una tabla la barra va escapada.
  assert.equal(
    rewriteLinkTarget("[[Barov]]", zarovich, { keepText: true, escapePipe: true }),
    "[[Barov von Zarovich\\|Barov]]",
  );
  // Sin la opción, queda el enlace a secas.
  assert.equal(rewriteLinkTarget("[[Barov]]", zarovich), "[[Barov von Zarovich]]");
});
