// Broken Link Repair's own tests (MIT), ported as they are; see NOTICE.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { isNoteTarget, splitLinktext, targetKey, targetName } from "../src/features/brokenLinks/links/parse";
import { collectBrokenTargets, RawLink } from "../src/features/brokenLinks/links/scan";

const link = (target: string, original = `[[${target}]]`): RawLink => ({
  link: target,
  original,
  position: { start: 0, end: original.length },
});

/** Solo existen las notas `Alex` y `Mapa`. */
const resolves = (linkpath: string) => ["alex", "mapa"].includes(targetKey(linkpath));

test("splitLinktext separa la nota de la sección", () => {
  assert.deepEqual(splitLinktext("Axel#Sección"), { path: "Axel", subpath: "#Sección" });
  assert.deepEqual(splitLinktext("Axel"), { path: "Axel", subpath: "" });
  assert.deepEqual(splitLinktext("#Sección"), { path: "", subpath: "#Sección" });
});

test("isNoteTarget distingue notas de adjuntos", () => {
  assert.equal(isNoteTarget("Axel"), true);
  assert.equal(isNoteTarget("Axel.md"), true);
  assert.equal(isNoteTarget("Dr. Extraño"), true);
  assert.equal(isNoteTarget("Versión 1.2"), true);
  assert.equal(isNoteTarget("retrato.PNG"), false);
  assert.equal(isNoteTarget("reglas.pdf"), false);
  assert.equal(isNoteTarget("Sr.Smith"), true);
  assert.equal(isNoteTarget("../Gente/Axel"), true);
});

test("isNoteTarget descarta archivos de código y carpetas ocultas", () => {
  assert.equal(isNoteTarget("../src/map/hover.ts"), false);
  assert.equal(isNoteTarget("docs/datos.json"), false);
  assert.equal(isNoteTarget(".obsidian/plugins/broken-link-repair/CLAUDE"), false);
  assert.equal(isNoteTarget(".obsidian/plugins/strakes-ttrpg/CLAUDE.md"), false);
});

test("targetName y targetKey quitan carpeta y extensión", () => {
  assert.equal(targetName("Gente/Axel.md"), "Axel");
  assert.equal(targetKey("Gente/Axel.md"), "gente/axel");
});

test("collectBrokenTargets agrupa las apariciones por destino", () => {
  const targets = collectBrokenTargets(
    [
      { path: "b.md", links: [link("Axel"), link("Alex"), link("axel#Historia")] },
      { path: "a.md", links: [link("Axel", "[[Axel|el tipo]]"), link("Zed")] },
    ],
    resolves,
  );
  assert.deepEqual(targets.map((t) => t.name), ["Axel", "Zed"]);
  const axel = targets[0];
  assert.equal(axel.key, "axel");
  assert.equal(axel.occurrences.length, 3);
  assert.deepEqual(axel.sourcePaths, ["a.md", "b.md"]);
  assert.equal(axel.occurrences[0].sourcePath, "b.md");
});

test("collectBrokenTargets separa el mismo nombre en carpetas distintas", () => {
  const targets = collectBrokenTargets(
    [{ path: "a.md", links: [link("Axel"), link("Gente/Axel")] }],
    resolves,
  );
  assert.deepEqual(targets.map((t) => t.key), ["axel", "gente/axel"]);
});

test("collectBrokenTargets ignora secciones propias, adjuntos y enlaces que sí resuelven", () => {
  const targets = collectBrokenTargets(
    [{ path: "a.md", links: [link("#Sección"), link("retrato.png"), link("Mapa#Norte"), link("Alex.md")] }],
    resolves,
  );
  assert.deepEqual(targets, []);
});

test("collectBrokenTargets incluye los enlaces de propiedades y los markdown", () => {
  const targets = collectBrokenTargets(
    [{
      path: "a.md",
      links: [
        { link: "Axel", original: "[[Axel]]", frontmatterKey: "pariente" },
        link("Axel.md", "[el tipo](Axel.md)"),
      ],
    }],
    resolves,
  );
  assert.equal(targets.length, 1);
  assert.equal(targets[0].name, "Axel");
  assert.equal(targets[0].occurrences[0].frontmatterKey, "pariente");
});
