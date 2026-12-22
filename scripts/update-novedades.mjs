#!/usr/bin/env node
/**
 * Actualizador automático de Novedades Normativas del día para www.alejandropotter.com.ar
 * - Corre en GitHub Actions de lunes a viernes a las 10:00 AM ART (sin PC encendida).
 * - Consulta EXCLUSIVAMENTE normativas publicadas en la fecha en https://www.cda.org.ar/normativas.php
 *   y lee el texto completo de cada detalle_normativa.php.
 * - Selecciona 0, 1 o como máximo 2 normativas de impacto real para importadores/exportadores.
 * - NUNCA publica guías prácticas ni relleno si no hay novedades relevantes ese día.
 * - Sin dependencias externas (Node.js 20+).
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getArgentinaNow,
  normalizeDate,
  loadNovedades,
  saveNovedades,
  validateAndNormalizeNote,
  updateNovedadesCacheBusting,
} from "./novedades-store.mjs";

const CDA_BASE = "https://www.cda.org.ar";
const MAX_FETCH_ATTEMPTS = 4;
const RETRY_DELAY_MS = 6000;

const NOISE_TITLE_PATTERNS = [
  /^avisos?\s+dga\b/i,
  /^avisos?\s+mrecic\b/i,
  /subasta\s+p[uú]blica/i,
  /cuota\s+social/i,
  /\basamblea\b/i,
  /comisi[oó]n\s+directiva/i,
  /\binstitucional\b/i,
  /\bcapacitaci[oó]n\b/i,
  /\bcurso\s+de\b/i,
  /\bhorario\s+de\s+atenci[oó]n\b/i,
  /\bdesayuno\b/i,
  /\bcocktail\b/i,
];

const PREFERRED_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
];

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_NOVEDADES_PATH = path.join(ROOT_DIR, "js", "data-novedades.js");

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
    "&uuml;": "ü",
    "&Uuml;": "Ü",
    "&deg;": "°",
    "&ordm;": "º",
    "&ordf;": "ª",
    "&ndash;": "–",
    "&mdash;": "—",
    "&ldquo;": "“",
    "&rdquo;": "”",
    "&laquo;": "«",
    "&raquo;": "»",
    "&nbsp;": " ",
    "&amp;": "&",
    "&quot;": '"',
    "&#39;": "'",
    "&lt;": "<",
    "&gt;": ">",
  };
  return String(text || "")
    .replace(/&[a-zA-Z]+;/g, (m) => named[m] ?? m)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function stripTags(html) {
  return decodeHtmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function fetchHtml(url, validator) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(url, {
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

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const buffer = await res.arrayBuffer();
      const html = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
      if (!html || html.length < 500) {
        throw new Error(`HTML inesperadamente corto (${html.length} bytes)`);
      }

      return validator ? validator(html) : html;
    } catch (err) {
      lastError = err;
      console.warn(`[CDA] Intento ${attempt}/${MAX_FETCH_ATTEMPTS} fallido (${url}): ${err.message}`);
      if (attempt < MAX_FETCH_ATTEMPTS) {
        await sleep(RETRY_DELAY_MS);
      }
    }
  }
  throw new Error(`Error al consultar ${url}: ${lastError.message}`);
}

function parseNormativasList(html) {
  const items = [];
  const blockRegex =
    /<div class="col-md-6">\s*<p><i>(\d{1,2}\/\d{1,2}\/\d{4})<\/i>[\s\S]*?<h2 class="entry-title">[\s\S]*?<a href="(detalle_normativa\.php\?id=\d+)">([\s\S]*?)<\/a><\/h2>[\s\S]*?<div class="entry-content">([\s\S]*?)<\/div>/gi;

  let m;
  while ((m = blockRegex.exec(html)) !== null) {
    const dateInfo = normalizeDate(m[1]);
    const relUrl = m[2].trim();
    const title = stripTags(m[3]).replace(/\s+/g, " ").trim();
    const snippet = stripTags(m[4])
      .replace(/Leer m[aá]s\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim();

    items.push({
      date: dateInfo.fechaCompleta,
      isoDate: dateInfo.isoDate,
      url: `${CDA_BASE}/${relUrl}`,
      title,
      snippet,
    });
  }
  return items;
}

function extractNormativaDetailText(html) {
  const startIdx = html.indexOf('<div class="entry-content">');
  if (startIdx === -1) return "";
  const endIdx = html.indexOf("</article>", startIdx);
  const slice =
    endIdx !== -1 ? html.slice(startIdx, endIdx) : html.slice(startIdx, startIdx + 12000);
  return stripTags(slice).slice(0, 7500);
}

async function fetchTodayNormativas(targetDateStr) {
  const target = targetDateStr ? normalizeDate(targetDateStr) : getArgentinaNow();
  console.log(
    `[CDA] Consultando normativas del ${target.fechaCompleta} en ${CDA_BASE}/normativas.php...`
  );

  const allNormativas = await fetchHtml(`${CDA_BASE}/normativas.php`, (html) => {
    const parsed = parseNormativasList(html);
    if (!parsed.length) {
      throw new Error("No se encontraron artículos en normativas.php.");
    }
    return parsed;
  });

  const matchingDate = allNormativas.filter((item) => item.date === target.fechaCompleta);
  const filtered = matchingDate.filter(
    (item) => !NOISE_TITLE_PATTERNS.some((rx) => rx.test(item.title))
  );

  console.log(
    `[CDA] Normativas del ${target.fechaCompleta}: ${matchingDate.length} totales, ${filtered.length} candidatas tras filtro de ruido.`
  );

  const detailed = [];
  for (const item of filtered.slice(0, 8)) {
    try {
      const fullText = await fetchHtml(item.url, extractNormativaDetailText);
      detailed.push({
        ...item,
        fullText: fullText || item.snippet,
      });
    } catch (err) {
      console.warn(`[CDA] No se pudo leer detalle de ${item.url}: ${err.message}`);
      detailed.push({
        ...item,
        fullText: item.snippet,
      });
    }
  }

  return { targetDate: target, normativas: detailed };
}

async function discoverFallbackFlashModels(apiKey) {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    const models = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          /flash/i.test(m.name || "") &&
          !/preview|exp|audio|image|tts|thinking/i.test(m.name || "")
      )
      .map((m) => m.name.replace(/^models\//, ""))
      .reverse();
    return models.slice(0, 5);
  } catch {
    return [];
  }
}

async function callGeminiWithRetry(apiKey, model, systemPrompt, userPrompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: "application/json",
          },
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const errBody = await res.text();
        const isTransient = [429, 500, 502, 503, 504].includes(res.status);
        if (isTransient && attempt < maxAttempts) {
          console.warn(
            `[Gemini] HTTP ${res.status} transitorio en ${model} (intento ${attempt}/${maxAttempts}), reintentando...`
          );
          await sleep(4000 * attempt);
          continue;
        }
        throw new Error(`Gemini HTTP ${res.status} (${model}): ${errBody.slice(0, 350)}`);
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error(`Gemini (${model}) devolvió respuesta vacía.`);
      }

      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();

      return JSON.parse(cleaned);
    } catch (err) {
      clearTimeout(timeout);
      if (attempt < maxAttempts && /abort|network|fetch failed/i.test(err.message)) {
        await sleep(3000);
        continue;
      }
      throw err;
    }
  }
}

function buildSystemPrompt() {
  return `Sos el Asesor de Marketing y Redactor SEO de Alejandro Potter (Despachante de Aduana, Asesor en Comercio Exterior y Agente de Cargas Internacional — www.alejandropotter.com.ar).

OBJETIVO ESTRICTO:
Evaluar las normativas publicadas HOY en el Centro Despachantes de Aduana (CDA) y redactar 0, 1 o como máximo 2 notas SEO de categoría "Normativa" para la sección Novedades de www.alejandropotter.com.ar.

REGLAS OBLIGATORIAS:
1. SOLO NORMATIVA RELEVANTE DEL DÍA (CERO RELLENO, CERO GUÍAS PRÁCTICAS):
   - NUNCA generes guías prácticas generales ni notas evergreen. Solo se publican cambios normativos reales publicados HOY.
   - Si las normativas del día son puramente administrativas internas, institucionales, avisos menores, designaciones, sumarios, subastas o no tienen un impacto práctico claro y útil para importadores o exportadores en Argentina, devolvé "notas": [] y explicá el motivo en "motivoDescarte".
   - No es obligatorio publicar nada cada día. Preferí siempre "notas": [] antes que publicar relleno de bajo valor.
   - NO repitas ninguna normativa que ya figure en el listado de notas ya publicadas en el sitio.
2. PÚBLICO Y TONO:
   - Español de Argentina con voseo profesional y cercano ("importás", "exportás", "tenés", "revisá").
   - Voz personal de Alejandro Potter (primera persona singular: "Te explico", "Mi recomendación práctica", "pasame"). NUNCA usar "nuestra empresa" ni estilo frío de boletín oficial.
   - Público objetivo: importadores y exportadores en Argentina (grandes empresas, PyMEs, unipersonales y particulares). Traducí siempre la norma a impacto concreto en costos, tiempos, requisitos, documentación o riesgos operativos.
3. RIGOR ABSOLUTO Y CERO INVENCIÓN:
   - Usá ÚNICAMENTE números de norma, fechas, organismos, productos, alícuotas, montos y vigencias que aparezcan explícitamente en el texto recibido de CDA.
   - Si un detalle operativo o anexo técnico requiere verificación caso por caso o reglamentación complementaria, acláralo con honestidad sin inventar cifras ni plazos.
4. ESTRUCTURA SEO DE CADA NOTA:
   - slug: kebab-case en minúsculas sin tildes, descriptivo e incluyendo el número de norma si existe (ej. "arca-modifica-procedimiento-rg-5904-2026").
   - categoria: SIEMPRE exactamente "Normativa".
   - norma: referencia técnica breve y exacta (ej. "RG ARCA 5904/2026", "Decreto 312/2026", "Res. SIyC 45/2026").
   - titulo: titular SEO claro orientado al impacto práctico (65 a 115 caracteres, SIN etiquetas HTML).
   - resumen: 1 a 2 oraciones claras explicando qué cambió y a quién le importa (120 a 220 caracteres, SIN etiquetas HTML).
   - imagen: elegir EXACTAMENTE UNA de estas rutas verificadas según el tema:
     * "assets/img/svc-aduana.jpg" (Aduana, ARCA, despachos, aranceles, derechos, impuestos)
     * "assets/img/svc-cargas.jpg" (transporte marítimo/aéreo/terrestre, fletes, courier, contenedores)
     * "assets/img/svc-organismos.jpg" (ANMAT, SENASA, INAL, INTI, seguridad eléctrica, salud, alimentos)
     * "assets/img/svc-asesoria.jpg" (BCRA, pagos al exterior, acuerdos comerciales, NCM, regímenes)
     * "assets/img/svc-seguros.jpg" (seguros, garantías, cauciones)
     * "assets/img/svc-logistica.jpg" (depósitos fiscales, zonas francas, logística)
     * "assets/img/hero-port.jpg" (comercio exterior general, puertos, tratados internacionales)
   - contenido: array de 6 a 10 bloques estructurados usando únicamente tipos "p", "h2" y "ul":
     * 1 o 2 párrafos introductorios ("p") que mencionen la norma exacta y su impacto central.
     * 2 a 3 subtítulos ("h2", sin HTML) seguidos de listas ("ul" con "items") o párrafos ("p") explicando qué cambia, a quién alcanza y qué revisar antes de operar.
     * Un bloque final con "h2": "Mi recomendación práctica" y un "p" de cierre invitando a consultar su operación concreta con Alejandro Potter.
     * En bloques "p" e "items" de "ul" podés usar únicamente <strong>...</strong> y <em>...</em> para resaltar conceptos clave (ninguna otra etiqueta HTML).

Devolvé ÚNICAMENTE un JSON válido con esta estructura exacta:
{
  "motivoDescarte": "string (vacío si hay notas, o explicación clara si notas es [])",
  "notas": [
    {
      "slug": "string",
      "categoria": "Normativa",
      "norma": "string",
      "titulo": "string",
      "resumen": "string",
      "imagen": "string",
      "contenido": [
        { "tipo": "p", "texto": "string" },
        { "tipo": "h2", "texto": "string" },
        { "tipo": "ul", "items": ["string", "string"] }
      ]
    }
  ]
}`;
}

function normalizeNormaFingerprint(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, " ")
    .trim();
}

function extractNormaNumbers(text) {
  const matches = String(text || "").match(/\b\d{2,6}(?:\.\d{3})?(?:\/\d{2,4})?\b/g) || [];
  return matches.filter((m) => !/^(?:19|20)\d{2}$/.test(m));
}

function isDuplicateNote(candidate, existingNotes) {
  const candSlug = candidate.slug;
  const candNorma = normalizeNormaFingerprint(candidate.norma);
  const candNums = extractNormaNumbers(candidate.norma);

  for (const ex of existingNotes) {
    if (ex.slug === candSlug) return true;
    const exNorma = normalizeNormaFingerprint(ex.norma);
    if (candNorma && exNorma && candNorma === exNorma) return true;
    if (candNums.length > 0 && ex.categoria === "Normativa") {
      const exNums = extractNormaNumbers(`${ex.norma} ${ex.titulo}`);
      if (candNums.some((n) => n.includes("/") && exNums.includes(n))) {
        return true;
      }
    }
  }
  return false;
}

async function generateWebNotes({ apiKey, targetDate, normativas, existingNotes }) {
  if (!normativas.length) {
    return {
      motivoDescarte: `No se publicaron normativas candidatas en CDA el ${targetDate.fechaCompleta}.`,
      notas: [],
    };
  }

  if (!apiKey) {
    throw new Error(
      "Falta el secreto GEMINI_API_KEY en el repositorio web-alejandropotter (Settings -> Secrets and variables -> Actions)."
    );
  }

  const existingSummary = existingNotes
    .slice(0, 30)
    .map((n) => `- [${n.fecha}] (${n.categoria}) ${n.norma} | slug: ${n.slug} | ${n.titulo}`)
    .join("\n");

  const normativasPayload = normativas
    .map(
      (n, idx) =>
        `--- NORMATIVA ${idx + 1} ---\nFecha CDA: ${n.date}\nTítulo CDA: ${n.title}\nURL: ${n.url}\nTexto oficial:\n${n.fullText}`
    )
    .join("\n\n");

  const userPrompt = `Fecha de publicación analizada: ${targetDate.fechaCompleta} (${targetDate.isoDate}).

Notas YA publicadas en www.alejandropotter.com.ar (NO repetir):
${existingSummary || "(Ninguna aún)"}

Normativas publicadas HOY en CDA para evaluar:

${normativasPayload}`;

  const systemPrompt = buildSystemPrompt();
  const tried = new Set();
  const candidates = [...PREFERRED_MODELS];
  let lastError;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    if (tried.has(model)) continue;
    tried.add(model);

    try {
      console.log(`[Gemini] Evaluando normativas del día con ${model}...`);
      const parsed = await callGeminiWithRetry(apiKey, model, systemPrompt, userPrompt);
      const notas = Array.isArray(parsed.notas) ? parsed.notas.slice(0, 2) : [];
      console.log(`[Gemini] Modelo ${model} respondió correctamente (${notas.length} nota/s propuesta/s).`);
      return {
        motivoDescarte: String(parsed.motivoDescarte || "").trim(),
        notas,
      };
    } catch (err) {
      lastError = err;
      console.warn(`[Gemini] Falló ${model}: ${err.message}`);
      if (i === PREFERRED_MODELS.length - 1) {
        const discovered = await discoverFallbackFlashModels(apiKey);
        for (const d of discovered) {
          if (!tried.has(d)) candidates.push(d);
        }
      }
    }
  }

  throw new Error(`No se pudo generar contenido con Gemini: ${lastError?.message || "error desconocido"}`);
}

async function main() {
  const targetDateEnv = (process.env.TARGET_DATE || "").trim();
  const dryRun = String(process.env.DRY_RUN || "").trim().toLowerCase() === "true";
  const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();

  console.log(`[Init] Actualización automática de Novedades Web | dry_run=${dryRun}`);

  const existingNotes = await loadNovedades(DATA_NOVEDADES_PATH);
  console.log(`[Store] Notas actuales en js/data-novedades.js: ${existingNotes.length}`);

  const { targetDate, normativas } = await fetchTodayNormativas(targetDateEnv || undefined);

  if (!normativas.length) {
    console.log(
      `[OK] Sin normativas candidatas en CDA para el ${targetDate.fechaCompleta}. No se modifica la web.`
    );
    return;
  }

  const editorial = await generateWebNotes({
    apiKey: geminiApiKey,
    targetDate,
    normativas,
    existingNotes,
  });

  if (!editorial.notas.length) {
    console.log(
      `[OK] Sin normativas relevantes para publicar hoy (${editorial.motivoDescarte || "filtro editorial estricto"}). No se modifica la web.`
    );
    return;
  }

  const validNewNotes = [];
  for (const rawNote of editorial.notas) {
    try {
      const normalized = validateAndNormalizeNote(rawNote, {
        forceCategory: "Normativa",
        forceDate: targetDate.fechaCompleta,
      });
      if (isDuplicateNote(normalized, [...validNewNotes, ...existingNotes])) {
        console.log(`[Skip] Nota duplicada omitida: ${normalized.slug} (${normalized.norma})`);
        continue;
      }
      validNewNotes.push(normalized);
    } catch (err) {
      console.warn(`[Warn] Nota descartada por validación: ${err.message}`);
    }
  }

  if (!validNewNotes.length) {
    console.log("[OK] No quedaron notas nuevas válidas tras deduplicación/validación. Sin cambios.");
    return;
  }

  console.log(`[Editorial] Notas normativas validadas para publicar: ${validNewNotes.length}`);
  for (const n of validNewNotes) {
    console.log(`  + [${n.fecha}] ${n.norma} -> ${n.slug} | "${n.titulo}"`);
  }

  if (dryRun) {
    console.log("[DRY_RUN] Modo simulación activo. No se modificaron archivos.");
    console.log(JSON.stringify(validNewNotes, null, 2));
    return;
  }

  const nextList = [...validNewNotes, ...existingNotes];
  await saveNovedades(DATA_NOVEDADES_PATH, nextList);
  const now = getArgentinaNow();
  const htmlUpdated = await updateNovedadesCacheBusting(ROOT_DIR, now.versionTag);
  console.log(
    `[OK] js/data-novedades.js actualizado (${nextList.length} notas totales). Cache-busting HTML: ${htmlUpdated.join(", ") || "sin cambios"}.`
  );
}

main().catch((err) => {
  console.error("[ERROR]", err.message);
  process.exit(1);
});
