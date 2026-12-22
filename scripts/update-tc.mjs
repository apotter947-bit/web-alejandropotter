#!/usr/bin/env node
/**
 * Actualiza el Tipo de Cambio Aduanero leyendo exclusivamente el zócalo superior
 * (.header-top) de https://www.cda.org.ar y actualiza js/data-tc.js junto con
 * los valores de respaldo y cache-busting en los HTML del sitio.
 *
 * Sin dependencias externas (Node.js 18+).
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CDA_URL = "https://www.cda.org.ar/";
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 6000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const DATA_TC_PATH = path.join(ROOT_DIR, "js", "data-tc.js");
const HTML_FILES = ["index.html", "herramientas.html", "novedades.html", "nota.html"];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeHtmlEntities(text) {
  const named = {
    "&oacute;": "ó",
    "&Oacute;": "Ó",
    "&aacute;": "á",
    "&Aacute;": "Á",
    "&eacute;": "é",
    "&Eacute;": "É",
    "&iacute;": "í",
    "&Iacute;": "Í",
    "&uacute;": "ú",
    "&Uacute;": "Ú",
    "&ntilde;": "ñ",
    "&Ntilde;": "Ñ",
    "&nbsp;": " ",
    "&amp;": "&",
  };
  return text
    .replace(/&[a-zA-Z]+;/g, (m) => named[m] ?? m)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function parseNumber(raw) {
  const clean = raw.replace(/\$/g, "").trim();
  if (clean.includes(".") && clean.includes(",")) {
    const normalized =
      clean.lastIndexOf(",") > clean.lastIndexOf(".")
        ? clean.replace(/\./g, "").replace(",", ".")
        : clean.replace(/,/g, "");
    return Number.parseFloat(normalized);
  }
  if (clean.includes(",")) {
    return Number.parseFloat(clean.replace(",", "."));
  }
  return Number.parseFloat(clean);
}

function formatARS(num) {
  if (!Number.isFinite(num) || num <= 100 || num >= 1000000) {
    throw new Error(`Valor de tipo de cambio fuera de rango esperado: ${num}`);
  }
  const [intPart, decPart] = num.toFixed(2).split(".");
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `$${intFormatted},${decPart}`;
}

function normalizeDate(rawDate) {
  const match = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) {
    throw new Error(`Fecha inválida encontrada en CDA: ${rawDate}`);
  }
  const day = match[1].padStart(2, "0");
  const month = match[2].padStart(2, "0");
  const year = match[3];
  const dayNum = Number(day);
  const monthNum = Number(month);
  if (dayNum < 1 || dayNum > 31 || monthNum < 1 || monthNum > 12) {
    throw new Error(`Fecha fuera de rango: ${rawDate}`);
  }
  return {
    fechaCorta: `${day}/${month}`,
    fechaCompleta: `${day}/${month}/${year}`,
    versionTag: `${year}${month}${day}`,
  };
}

function extractFromHeaderTop(html) {
  // Aislar estrictamente el zócalo superior (.header-top) de CDA
  const startIdx = html.search(/class\s*=\s*["'][^"']*\bheader-top\b[^"']*["']/i);
  if (startIdx === -1) {
    throw new Error("No se encontró el contenedor .header-top en la portada de CDA.");
  }

  let endIdx = html.indexOf("header-inner", startIdx);
  if (endIdx === -1) {
    endIdx = html.indexOf("</header>", startIdx);
  }
  if (endIdx === -1) {
    endIdx = Math.min(html.length, startIdx + 5000);
  }

  const headerTopHtml = html.slice(startIdx, endIdx);
  const plainText = decodeHtmlEntities(headerTopHtml)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const match = plainText.match(
    /D[oó]lar\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*\|\s*Compra\s*:\s*\$?\s*([\d.,]+)\s*\|\s*Venta\s*:\s*\$?\s*([\d.,]+)/i
  );

  if (!match) {
    throw new Error(
      `No se pudo leer el T/C en el zócalo superior (.header-top). Texto encontrado: "${plainText.slice(0, 300)}"`
    );
  }

  const { fechaCorta, fechaCompleta, versionTag } = normalizeDate(match[1]);
  const compraNum = parseNumber(match[2]);
  const ventaNum = parseNumber(match[3]);

  const compra = formatARS(compraNum);
  const venta = formatARS(ventaNum);

  if (ventaNum < compraNum) {
    throw new Error(`Inconsistencia: Venta (${venta}) menor que Compra (${compra}).`);
  }

  return { fechaCorta, fechaCompleta, versionTag, compra, venta };
}

async function fetchCdaTipoCambio() {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      const response = await fetch(CDA_URL, {
        method: "GET",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
        },
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const html = await response.text();
      if (!html || html.length < 500) {
        throw new Error(`Respuesta HTML inesperadamente corta (${html.length} bytes).`);
      }

      // Validar extracción dentro del bucle de reintentos para tolerar respuestas parciales
      return extractFromHeaderTop(html);
    } catch (err) {
      lastError = err;
      console.warn(`Intento ${attempt}/${MAX_ATTEMPTS} fallido al consultar CDA: ${err.message}`);
      if (attempt < MAX_ATTEMPTS) {
        await sleep(RETRY_DELAY_MS);
      }
    }
  }
  throw new Error(
    `No se pudo obtener el T/C de ${CDA_URL} tras ${MAX_ATTEMPTS} intentos: ${lastError.message}`
  );
}

function buildDataTcJs({ fechaCorta, fechaCompleta, compra, venta }) {
  return `/* ==========================================================================
   TIPO DE CAMBIO ADUANERO DIARIO (FUENTE OFICIAL: WWW.CDA.ORG.AR - ZÓCALO)
   Actualización automática diaria vía GitHub Actions.
   ========================================================================== */
window.SITE_TC = {
  fechaCorta: "${fechaCorta}",
  fechaCompleta: "${fechaCompleta}",
  compra: "${compra}",
  venta: "${venta}",
  moneda: "Dólar Oficial (Aduana / BNA)",
  fuente: "Centro Despachantes de Aduana (CDA)",
  fuenteUrl: "https://www.cda.org.ar"
};
`;
}

function replaceTagContent(html, attrName, value) {
  const pattern = new RegExp(
    `((?:<[^>]*\\b${attrName}(?=[>\\s])[^>]*>)+)([^<]*)(<\\/[^>]+>)`,
    "g"
  );
  // Usar función callback para evitar que "$1" en "$1.619,00" se interprete como grupo de captura
  return html.replace(pattern, (_, openTags, _oldVal, closeTag) => {
    const singleOpenTag = openTags.match(/<[^>]+>/)[0];
    return `${singleOpenTag}${value}${closeTag}`;
  });
}

async function updateHtmlFallback(
  filePath,
  { fechaCorta, fechaCompleta, versionTag, compra, venta }
) {
  let content;
  try {
    content = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return false;
    throw err;
  }

  let updated = replaceTagContent(content, "data-tc-compra", compra);
  updated = replaceTagContent(updated, "data-tc-venta", venta);
  updated = replaceTagContent(updated, "data-tc-fecha", fechaCorta);
  updated = replaceTagContent(updated, "data-tc-fecha-full", fechaCompleta);
  updated = updated.replace(
    /src="js\/data-tc\.js(?:\?v=[^"]*)?"/g,
    () => `src="js/data-tc.js?v=${versionTag}"`
  );

  if (updated !== content) {
    await fs.writeFile(filePath, updated, "utf8");
    return true;
  }
  return false;
}

async function main() {
  console.log(`Consultando zócalo superior de ${CDA_URL}...`);
  const tc = await fetchCdaTipoCambio();
  console.log(
    `Datos obtenidos del zócalo CDA -> Fecha: ${tc.fechaCompleta} | Compra: ${tc.compra} | Venta: ${tc.venta}`
  );

  const nextDataJs = buildDataTcJs(tc);
  let prevDataJs = "";
  try {
    prevDataJs = await fs.readFile(DATA_TC_PATH, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  let changed = false;
  if (nextDataJs !== prevDataJs) {
    await fs.writeFile(DATA_TC_PATH, nextDataJs, "utf8");
    console.log("Actualizado js/data-tc.js");
    changed = true;
  } else {
    console.log("js/data-tc.js ya tiene los valores vigentes.");
  }

  for (const relFile of HTML_FILES) {
    const filePath = path.join(ROOT_DIR, relFile);
    const fileChanged = await updateHtmlFallback(filePath, tc);
    if (fileChanged) {
      console.log(`Actualizado respaldo HTML en ${relFile}`);
      changed = true;
    }
  }

  if (!changed) {
    console.log("Sin cambios pendientes.");
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
