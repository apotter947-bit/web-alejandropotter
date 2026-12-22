#!/usr/bin/env node
/**
 * Elimina una nota publicada en js/data-novedades.js a partir de su slug exacto,
 * valida la integridad del archivo y actualiza el cache-busting HTML.
 * Uso (GitHub Actions workflow_dispatch o CLI): DELETE_SLUG="mi-slug" node scripts/delete-novedad.mjs
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getArgentinaNow,
  loadNovedades,
  saveNovedades,
  updateNovedadesCacheBusting,
} from "./novedades-store.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_NOVEDADES_PATH = path.join(ROOT_DIR, "js", "data-novedades.js");

async function main() {
  const targetSlug = (process.env.DELETE_SLUG || process.argv[2] || "").trim();
  if (!targetSlug) {
    throw new Error("Debe indicarse DELETE_SLUG (slug exacto de la nota a eliminar).");
  }

  const current = await loadNovedades(DATA_NOVEDADES_PATH);
  const match = current.find((item) => item.slug === targetSlug);

  if (!match) {
    const available = current.map((n) => `  - ${n.slug} (${n.fecha}) "${n.titulo}"`).join("\n");
    throw new Error(
      `No se encontró ninguna nota con slug "${targetSlug}".\nSlugs disponibles:\n${available}`
    );
  }

  const nextList = current.filter((item) => item.slug !== targetSlug);
  await saveNovedades(DATA_NOVEDADES_PATH, nextList);

  const now = getArgentinaNow();
  const htmlUpdated = await updateNovedadesCacheBusting(ROOT_DIR, now.versionTag);

  console.log(`[OK] Nota eliminada: "${match.titulo}" (${match.slug}, fecha ${match.fecha}).`);
  console.log(
    `[OK] Notas restantes: ${nextList.length}. Cache-busting HTML: ${htmlUpdated.join(", ") || "sin cambios"}.`
  );
}

main().catch((err) => {
  console.error("[ERROR]", err.message);
  process.exit(1);
});
