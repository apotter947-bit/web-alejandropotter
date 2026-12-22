#!/usr/bin/env node
/**
 * Publica una Guía Práctica (o nota aprobada a demanda por Alejandro Potter)
 * en js/data-novedades.js recibiendo su objeto JSON codificado en Base64 UTF-8.
 * Uso: NOTA_JSON_BASE64="..." node scripts/publish-guia.mjs
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getArgentinaNow,
  loadNovedades,
  saveNovedades,
  validateAndNormalizeNote,
  updateNovedadesCacheBusting,
} from "./novedades-store.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_NOVEDADES_PATH = path.join(ROOT_DIR, "js", "data-novedades.js");

async function main() {
  const b64 = (process.env.NOTA_JSON_BASE64 || "").trim();
  const replaceExisting =
    String(process.env.REPLACE_EXISTING || "").trim().toLowerCase() === "true";

  if (!b64) {
    throw new Error("Falta NOTA_JSON_BASE64 con el objeto JSON de la guía aprobada.");
  }

  let rawObj;
  try {
    const jsonText = Buffer.from(b64, "base64").toString("utf8");
    rawObj = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`No se pudo decodificar NOTA_JSON_BASE64 como JSON UTF-8 válido: ${err.message}`);
  }

  const normalized = validateAndNormalizeNote(rawObj);
  const current = await loadNovedades(DATA_NOVEDADES_PATH);
  const existingIdx = current.findIndex((item) => item.slug === normalized.slug);

  let nextList;
  if (existingIdx !== -1) {
    if (!replaceExisting) {
      throw new Error(
        `Ya existe una nota publicada con slug "${normalized.slug}". Si deseás reemplazarla, activá replace_existing=true.`
      );
    }
    nextList = [...current];
    nextList[existingIdx] = normalized;
    console.log(`[OK] Nota existente reemplazada: "${normalized.titulo}" (${normalized.slug}).`);
  } else {
    nextList = [normalized, ...current];
    console.log(`[OK] Guía publicada al inicio del blog: "${normalized.titulo}" (${normalized.slug}).`);
  }

  await saveNovedades(DATA_NOVEDADES_PATH, nextList);

  const now = getArgentinaNow();
  const htmlUpdated = await updateNovedadesCacheBusting(ROOT_DIR, now.versionTag);
  console.log(
    `[OK] Total de notas en js/data-novedades.js: ${nextList.length}. Cache-busting HTML: ${htmlUpdated.join(", ") || "sin cambios"}.`
  );
}

main().catch((err) => {
  console.error("[ERROR]", err.message);
  process.exit(1);
});
