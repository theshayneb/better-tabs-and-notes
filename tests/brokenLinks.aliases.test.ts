// Broken Link Repair's own tests (MIT), ported as they are; see NOTICE.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { aliasKey, AliasUse, buildAliasEntries, mismatchedVariants, missingAliases } from "../src/features/brokenLinks/aliases/entries";
import { linkDisplayText, rewriteLinkDisplay } from "../src/features/brokenLinks/links/rewrite";

const use = (text: string, sourcePath = "a.md"): AliasUse => ({
  text,
  sourcePath,
  link: "Alex",
  original: `[[Alex|${text}]]`,
  position: { start: 0, end: 0 },
});

test("linkDisplayText lee el texto propio de un enlace", () => {
  assert.equal(linkDisplayText("[[Alex|el herrero]]"), "el herrero");
  assert.equal(linkDisplayText("[[Alex#Historia|el herrero]]"), "el herrero");
  assert.equal(linkDisplayText("[[Alex\\|el herrero]]"), "el herrero");
  assert.equal(linkDisplayText("[el herrero](Alex.md)"), "el herrero");
  assert.equal(linkDisplayText("[[Alex]]"), null);
  assert.equal(linkDisplayText("[[Alex| ]]"), null);
  assert.equal(linkDisplayText("![[Alex|300]]"), null);
  assert.equal(linkDisplayText("![retrato](Alex.md)"), null);
});

test("rewriteLinkDisplay cambia solo el texto visible", () => {
  assert.equal(rewriteLinkDisplay("[[Alex|Lord alex]]", "Lord Alex"), "[[Alex|Lord Alex]]");
  assert.equal(rewriteLinkDisplay("[[Gente/Alex#Historia|Lord alex]]", "Lord Alex"), "[[Gente/Alex#Historia|Lord Alex]]");
  assert.equal(rewriteLinkDisplay("[[Alex\\|Lord alex]]", "Lord Alex"), "[[Alex\\|Lord Alex]]");
  assert.equal(rewriteLinkDisplay("[Lord alex](Alex.md#Historia)", "Lord Alex"), "[Lord Alex](Alex.md#Historia)");
  assert.equal(rewriteLinkDisplay("[[Alex]]", "Lord Alex"), null);
  assert.equal(rewriteLinkDisplay("![[Alex|300]]", "Lord Alex"), null);
});

test("aliasKey ignora mayúsculas y espacios sobrantes", () => {
  assert.equal(aliasKey("  Lord   ALEX "), "lord alex");
});

test("buildAliasEntries une los aliases de la propiedad con los usados en enlaces", () => {
  const entries = buildAliasEntries("Alex", ["Lord Alex", "El Rey"], [
    use("Lord Alex"), use("el herrero"), use("el herrero", "b.md"), use("Alex"), use("alex"),
  ]);
  assert.deepEqual(
    entries.map((entry) => [entry.label, entry.inProperty, entry.count]),
    [["el herrero", false, 2], ["Lord Alex", true, 1], ["El Rey", true, 0]],
  );
  assert.deepEqual(missingAliases(entries).map((entry) => entry.label), ["el herrero"]);
});

test("buildAliasEntries agrupa las formas con distintas mayúsculas de un alias de la propiedad", () => {
  const entries = buildAliasEntries("Alex", ["Lord Alex"], [use("Lord alex"), use("Lord Alex"), use("LORD ALEX"), use("Lord alex")]);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].label, "Lord Alex");
  assert.equal(entries[0].count, 4);
  assert.deepEqual(
    mismatchedVariants(entries[0]).map((variant) => [variant.text, variant.uses.length]),
    [["Lord alex", 2], ["LORD ALEX", 1]],
  );
});

test("buildAliasEntries muestra la forma más usada cuando el alias no está en la propiedad", () => {
  const entries = buildAliasEntries("Alex", [], [use("El herrero"), use("el herrero"), use("el herrero")]);
  assert.equal(entries[0].label, "el herrero");
  assert.equal(entries[0].inProperty, false);
  assert.deepEqual(entries[0].variants.map((variant) => variant.text), ["el herrero", "El herrero"]);
});
