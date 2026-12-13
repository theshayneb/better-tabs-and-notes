// Broken Link Repair's own snippet tests (MIT), ported as they are; see NOTICE.md.
// Its ignored-list tests are replaced: the lists are stored this plugin's way.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cleanList, pairKey, renamedPairs, splitPair } from "../src/features/brokenLinks/ignored";
import { noteNameFromPath, snippetAround } from "../src/features/brokenLinks/links/snippet";
import { newNotePath } from "../src/features/brokenLinks/links/parse";

test("snippetAround devuelve la línea del enlace con el enlace aparte", () => {
  const text = "Primera línea.\nVi a [[Axel]] en la plaza.\nÚltima.";
  const start = text.indexOf("[[Axel]]");
  assert.deepEqual(snippetAround(text, start, start + 8), {
    before: "Vi a ",
    match: "[[Axel]]",
    after: " en la plaza.",
  });
});

test("snippetAround recorta las líneas largas con puntos suspensivos", () => {
  const text = `${"a".repeat(50)} [[Axel]] ${"b".repeat(50)}`;
  const start = text.indexOf("[[Axel]]");
  const snippet = snippetAround(text, start, start + 8, 10);
  assert.equal(snippet.before, `…${"a".repeat(9)} `);
  assert.equal(snippet.after, ` ${"b".repeat(9)}…`);
});

test("noteNameFromPath quita carpetas y extensión", () => {
  assert.equal(noteNameFromPath("Campaña/Acto F/Ernst Larnak.md"), "Ernst Larnak");
  assert.equal(noteNameFromPath("Suelta.md"), "Suelta");
});

test("ignored suggestions are pairs of a broken target and a note", () => {
  assert.equal(pairKey("atraxia", "Ataxia.md"), "atraxia\nAtaxia.md");
  assert.deepEqual(splitPair("atraxia\nFolder/Ataxia.md"), { targetKey: "atraxia", notePath: "Folder/Ataxia.md" });
});

test("renamedPairs follows the note when it moves, and says when nothing changed", () => {
  const pairs = [pairKey("atraxia", "Ataxia.md"), pairKey("otro", "Ataxia.md"), pairKey("otro", "Zed.md")];
  assert.deepEqual(renamedPairs(pairs, "Ataxia.md", "Males/Ataxia.md"),
    [pairKey("atraxia", "Males/Ataxia.md"), pairKey("otro", "Males/Ataxia.md"), pairKey("otro", "Zed.md")]);
  assert.equal(renamedPairs(pairs, "Nada.md", "Algo.md"), null);
});

test("cleanList drops unexpected data and repeats", () => {
  assert.deepEqual(cleanList(undefined), []);
  assert.deepEqual(cleanList({ a: 1 }), []);
  assert.deepEqual(cleanList(["atraxia", 3, "", "atraxia", "zed"]), ["atraxia", "zed"]);
});

test("Create puts the note in the folder for new notes, or in the link's own folder", () => {
  assert.equal(newNotePath("Texas", "Inbox"), "Inbox/Texas.md");
  assert.equal(newNotePath("Texas", "/"), "Texas.md");
  assert.equal(newNotePath("Texas", ""), "Texas.md");
  assert.equal(newNotePath("The Warriors, pt. 2 (2027-06-03)", "Inbox/"), "Inbox/The Warriors, pt. 2 (2027-06-03).md");
  assert.equal(newNotePath("Projects/Texas", "Inbox"), "Projects/Texas.md");
  assert.equal(newNotePath("/Projects/Texas.md", "Inbox"), "Projects/Texas.md");
});
