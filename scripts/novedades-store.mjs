/**
 * Utilidades compartidas para leer, validar, serializar y actualizar cache-busting
 * de js/data-novedades.js en www.alejandropotter.com.ar.
 * Sin dependencias externas (Node.js 20+).
 */

import fs from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";

export const HTML_NOVEDADES_FILES = ["index.html", "novedades.html", "nota.html"];

export const ALLOWED_CATEGORIES = new Set(["Normativa", "Guía Práctica", "Costos"]);

export const ALLOWED_IMAGES = new Set([
  "assets/img/svc-aduana.jpg",
  "assets/img/svc-cargas.jpg",
  "assets/img/svc-organismos.jpg",
  "assets/img/svc-asesoria.jpg",
  "assets/img/svc-seguros.jpg",
  "assets/img/svc-logistica.jpg",
  "assets/img/hero-port.jpg",
]);

export const DEFAULT_IMAGE_BY_CATEGORY = {
  Normativa: "assets/img/svc-aduana.jpg",
  "Guía Práctica": "assets/img/svc-asesoria.jpg",
  Costos: "assets/img/svc-asesoria.jpg",
};

export function getArgentinaNow() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (type) => parts.find((p) => p.type === type)?.value || "00";
  const day = get("day");
  const month = get("month");
  const year = get("year");
  const hour = get("hour");
  const minute = get("minute");

  return {
    day,
    month,
    year,
    hour,
    minute,
    fechaCompleta: `${day}/${month}/${year}`,
    isoDate: `${year}-${month}-${day}`,
    versionTag: `${year}${month}${day}${hour}${minute}`,
  };
}

export function normalizeDate(rawDate) {
  const match = String(rawDate || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) {
    throw new Error(`Fecha inválida (esperado DD/MM/AAAA): ${rawDate}`);
  }
  const day = match[1].padStart(2, "0");
  const month = match[2].padStart(2, "0");
  const year = match[3];
  const d = Number(day);
  const m = Number(month);
  if (d < 1 || d > 31 || m < 1 || m > 12) {
    throw new Error(`Fecha fuera de rango: ${rawDate}`);
  }
  return {
    day,
    month,
    year,
    fechaCompleta: `${day}/${month}/${year}`,
    isoDate: `${year}-${month}-${day}`,
  };
}

export function slugify(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 82);
}

export function stripAllHtml(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeInlineHtml(value) {
  let text = String(value || "").trim();
  // Eliminar bloques peligrosos completos
  text = text.replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, "");
  // Normalizar <b> y <i> a <strong> y <em>
  text = text
    .replace(/<\s*b\b[^>]*>/gi, "<strong>")
    .replace(/<\s*\/\s*b\s*>/gi, "</strong>")
    .replace(/<\s*i\b[^>]*>/gi, "<em>")
    .replace(/<\s*\/\s*i\s*>/gi, "</em>");
  // Permitir únicamente <strong>, </strong>, <em>, </em> sin atributos
  text = text.replace(/<(\/?)(strong|em)\b[^>]*>/gi, (_, slash, tag) => `<${slash}${tag.toLowerCase()}>`);
  // Remover cualquier otra etiqueta HTML
  text = text.replace(/<(?!\/?(?:strong|em)>)[^>]+>/gi, "");
  return text.replace(/\s+/g, " ").trim();
}

export function estimateReadTime(contenido) {
  let words = 0;
  for (const block of contenido) {
    if (block.tipo === "ul") {
      for (const item of block.items) {
        words += stripAllHtml(item).split(/\s+/).filter(Boolean).length;
      }
    } else {
      words += stripAllHtml(block.texto).split(/\s+/).filter(Boolean).length;
    }
  }
  const mins = Math.max(2, Math.min(7, Math.ceil(words / 180)));
  return `${mins} min de lectura`;
}

export function validateAndNormalizeNote(raw, options = {}) {
  if (!raw || typeof raw !== "object") {
    throw new Error("La nota debe ser un objeto válido.");
  }

  const categoria = options.forceCategory || stripAllHtml(raw.categoria);
  if (!ALLOWED_CATEGORIES.has(categoria)) {
    throw new Error(`Categoría inválida "${categoria}". Permitidas: ${[...ALLOWED_CATEGORIES].join(", ")}`);
  }

  const titulo = stripAllHtml(raw.titulo);
  if (!titulo || titulo.length < 15) {
    throw new Error("El título de la nota está vacío o es demasiado corto.");
  }

  const resumen = stripAllHtml(raw.resumen);
  if (!resumen || resumen.length < 30) {
    throw new Error("El resumen de la nota está vacío o es demasiado corto.");
  }

  const norma = stripAllHtml(raw.norma);
  if (!norma || norma.length < 3) {
    throw new Error("El campo 'norma' (etiqueta o referencia técnica) es obligatorio.");
  }

  const fechaObj = normalizeDate(options.forceDate || raw.fecha || getArgentinaNow().fechaCompleta);
  const slug = slugify(raw.slug || titulo);
  if (!slug || slug.length < 6) {
    throw new Error("No se pudo generar un slug válido para la nota.");
  }

  const rawImagen = String(raw.imagen || "").trim();
  const imagen = ALLOWED_IMAGES.has(rawImagen)
    ? rawImagen
    : DEFAULT_IMAGE_BY_CATEGORY[categoria] || "assets/img/svc-aduana.jpg";

  if (!Array.isArray(raw.contenido) || raw.contenido.length < 3) {
    throw new Error("El campo 'contenido' debe tener al menos 3 bloques estructurados.");
  }

  const contenido = [];
  for (const block of raw.contenido) {
    if (!block || typeof block !== "object") continue;
    const tipo = String(block.tipo || "").trim().toLowerCase();
    if (tipo === "h2") {
      const texto = stripAllHtml(block.texto);
      if (texto) contenido.push({ tipo: "h2", texto });
    } else if (tipo === "p") {
      const texto = sanitizeInlineHtml(block.texto);
      if (texto) contenido.push({ tipo: "p", texto });
    } else if (tipo === "ul" && Array.isArray(block.items)) {
      const items = block.items.map((it) => sanitizeInlineHtml(it)).filter(Boolean);
      if (items.length > 0) contenido.push({ tipo: "ul", items });
    }
  }

  if (contenido.length < 3) {
    throw new Error("El contenido saneado quedó con menos de 3 bloques válidos.");
  }

  const lecturaRaw = stripAllHtml(raw.lectura);
  const lectura = /^\d+\s+min\s+de\s+lectura$/i.test(lecturaRaw)
    ? lecturaRaw
    : estimateReadTime(contenido);

  return {
    slug,
    categoria,
    norma,
    fecha: fechaObj.fechaCompleta,
    lectura,
    titulo,
    resumen,
    imagen,
    contenido,
  };
}

export async function loadNovedades(dataFilePath) {
  const code = await fs.readFile(dataFilePath, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 1500 });
  if (!Array.isArray(sandbox.window.SITE_NOVEDADES)) {
    throw new Error("window.SITE_NOVEDADES no es un array válido en js/data-novedades.js.");
  }
  return structuredClone(sandbox.window.SITE_NOVEDADES);
}

export function buildDataNovedadesJs(list) {
  if (!Array.isArray(list)) {
    throw new Error("La lista de novedades debe ser un array.");
  }
  const serialized = JSON.stringify(list, null, 2)
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

  const output = `/* ==========================================================================
   NOVEDADES Y GUÍAS DE COMEX (BLOG SEO)
   Normativa diaria automatizada vía GitHub Actions (10:00 hs ART, lun a vie)
   y Guías Prácticas publicadas a demanda por Alejandro Potter.
   ========================================================================== */
window.SITE_NOVEDADES = ${serialized};
`;

  // Validación estricta de sintaxis y estructura en sandbox aislado antes de escribir
  const verifySandbox = { window: {} };
  vm.runInNewContext(output, verifySandbox, { timeout: 1500 });
  if (
    !Array.isArray(verifySandbox.window.SITE_NOVEDADES) ||
    verifySandbox.window.SITE_NOVEDADES.length !== list.length
  ) {
    throw new Error("Falló la validación de integridad de js/data-novedades.js.");
  }

  return output;
}

export async function saveNovedades(dataFilePath, list) {
  const output = buildDataNovedadesJs(list);
  await fs.writeFile(dataFilePath, output, "utf8");
  return output;
}

export async function updateNovedadesCacheBusting(rootDir, versionTag) {
  const updatedFiles = [];
  for (const relFile of HTML_NOVEDADES_FILES) {
    const filePath = path.join(rootDir, relFile);
    let content;
    try {
      content = await fs.readFile(filePath, "utf8");
    } catch (err) {
      if (err.code === "ENOENT") continue;
      throw err;
    }

    const updated = content.replace(
      /src="js\/data-novedades\.js(?:\?v=[^"]*)?"/g,
      () => `src="js/data-novedades.js?v=${versionTag}"`
    );

    if (updated !== content) {
      await fs.writeFile(filePath, updated, "utf8");
      updatedFiles.push(relFile);
    }
  }
  return updatedFiles;
}
