/* ==========================================================================
   ALEJANDRO POTTER — COMERCIO EXTERIOR
   Lógica Interactiva (T/C, Hero, Servicios, FAQ, Formulario, Herramientas, Blog)
   ========================================================================== */

(function () {
  const WA_NUMBER = "5491139455931";
  const EMAIL_TO = "alejandro.potter@outlook.es";

  function buildWaUrl(message) {
    return `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(message)}`;
  }

  /* ------------------------------------------------------------------------
     1. HIDRATAR TIPO DE CAMBIO DIARIO (BARRA SUPERIOR + PLACA EN HERRAMIENTAS)
     ------------------------------------------------------------------------ */
  function initTipoCambio() {
    if (!window.SITE_TC) return;
    const tc = window.SITE_TC;
    document.querySelectorAll("[data-tc-fecha]").forEach((el) => (el.textContent = tc.fechaCorta));
    document.querySelectorAll("[data-tc-fecha-full]").forEach((el) => (el.textContent = tc.fechaCompleta));
    document.querySelectorAll("[data-tc-compra]").forEach((el) => (el.textContent = tc.compra));
    document.querySelectorAll("[data-tc-venta]").forEach((el) => (el.textContent = tc.venta));
    document.querySelectorAll("[data-tc-fuente]").forEach((el) => (el.textContent = tc.fuente));
  }

  /* ------------------------------------------------------------------------
     2. HEADER STICKY & MENÚ MÓVIL
     ------------------------------------------------------------------------ */
  function initHeader() {
    const header = document.getElementById("siteHeader");
    if (header && !header.classList.contains("is-solid")) {
      const onScroll = () => {
        if (window.scrollY > 40) header.classList.add("is-scrolled");
        else header.classList.remove("is-scrolled");
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    const toggle = document.getElementById("navToggle");
    const drawer = document.getElementById("mobileDrawer");
    if (toggle && drawer) {
      toggle.addEventListener("click", () => {
        const isOpen = drawer.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", String(isOpen));
      });
      drawer.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
          drawer.classList.remove("is-open");
          toggle.setAttribute("aria-expanded", "false");
        });
      });
    }
  }

  /* ------------------------------------------------------------------------
     3. HERO VIDEO + ROTADOR SUAVE DE 4 FRASES
     ------------------------------------------------------------------------ */
  function initHero() {
    const video = document.getElementById("heroVideo");
    if (video) {
      const markReady = () => video.classList.add("is-ready");
      if (video.readyState >= 3) markReady();
      video.addEventListener("canplay", markReady);
      video.addEventListener("playing", markReady);
      video.addEventListener("error", () => {
        // Fallback silencioso a la imagen aérea animada (Ken Burns)
        video.style.display = "none";
      });
    }

    const slides = Array.from(document.querySelectorAll(".hero__slide"));
    const dots = Array.from(document.querySelectorAll(".hero__dot"));
    if (slides.length < 2) return;

    let current = 0;
    let timer = null;

    function goTo(index) {
      slides[current].classList.remove("is-active");
      if (dots[current]) dots[current].classList.remove("is-active");
      current = (index + slides.length) % slides.length;
      slides[current].classList.add("is-active");
      if (dots[current]) dots[current].classList.add("is-active");
    }

    function start() {
      stop();
      timer = setInterval(() => goTo(current + 1), 4600);
    }

    function stop() {
      if (timer) clearInterval(timer);
    }

    dots.forEach((dot, idx) => {
      dot.addEventListener("click", () => {
        goTo(idx);
        start();
      });
    });

    const heroEl = document.querySelector(".hero__rotator");
    if (heroEl) {
      heroEl.addEventListener("mouseenter", stop);
      heroEl.addEventListener("mouseleave", start);
    }

    start();
  }

  /* ------------------------------------------------------------------------
     4. ANIMACIONES SUAVES AL SCROLLEAR
     ------------------------------------------------------------------------ */
  function initReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!items.length) return;
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    items.forEach((el) => observer.observe(el));
  }

  /* ------------------------------------------------------------------------
     5. TARJETAS DE SERVICIOS DESPLEGABLES + FAQ ACORDEÓN
     ------------------------------------------------------------------------ */
  function initAccordions() {
    document.querySelectorAll(".service-card__toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest(".service-card");
        const expanded = card.classList.toggle("is-expanded");
        btn.setAttribute("aria-expanded", String(expanded));
        const label = btn.querySelector("span");
        if (label) label.textContent = expanded ? "Ocultar detalle" : "Ver detalle de servicios";
      });
    });

    document.querySelectorAll(".faq-item__q").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = btn.closest(".faq-item");
        const isOpen = item.classList.contains("is-open");
        document.querySelectorAll(".faq-item.is-open").forEach((openItem) => {
          openItem.classList.remove("is-open");
          openItem.querySelector(".faq-item__q").setAttribute("aria-expanded", "false");
        });
        if (!isOpen) {
          item.classList.add("is-open");
          btn.setAttribute("aria-expanded", "true");
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     6. FORMULARIO INTELIGENTE DOBLE CANAL (WHATSAPP O CORREO)
     ------------------------------------------------------------------------ */
  function initQuoteForm() {
    const form = document.getElementById("quoteForm");
    if (!form) return;

    const feedback = document.getElementById("formFeedback");
    const btnWa = document.getElementById("btnSendWhatsApp");
    const btnMail = document.getElementById("btnSendEmail");

    function getFormData() {
      const nombre = form.querySelector("#fNombre").value.trim();
      const perfil = form.querySelector("#fPerfil").value;
      const operacion = form.querySelector("#fOperacion").value;
      const producto = form.querySelector("#fProducto").value.trim();
      const mensaje = form.querySelector("#fMensaje").value.trim();

      if (!nombre || !mensaje) {
        feedback.textContent = "Por favor completá tu nombre y una breve descripción de tu consulta.";
        feedback.className = "form-feedback form-feedback--err is-visible";
        return null;
      }
      return { nombre, perfil, operacion, producto, mensaje };
    }

    if (btnWa) {
      btnWa.addEventListener("click", () => {
        const d = getFormData();
        if (!d) return;
        const txt =
          `Hola Alejandro, te consulto desde tu web (alejandropotter.com.ar):\n\n` +
          `• Nombre: ${d.nombre}\n` +
          `• Perfil: ${d.perfil}\n` +
          `• Tipo de operación: ${d.operacion}\n` +
          (d.producto ? `• Mercadería / Origen-Destino: ${d.producto}\n` : "") +
          `• Consulta: ${d.mensaje}`;

        feedback.textContent = "Resumen armado. Se está abriendo WhatsApp para que envíes tu consulta directa.";
        feedback.className = "form-feedback form-feedback--ok is-visible";
        window.open(buildWaUrl(txt), "_blank", "noopener");
      });
    }

    if (btnMail) {
      btnMail.addEventListener("click", () => {
        const d = getFormData();
        if (!d) return;
        const subject = `Consulta Web (${d.operacion}) — ${d.nombre}`;
        const body =
          `Hola Alejandro,\n\nTe escribo desde www.alejandropotter.com.ar con los siguientes datos:\n\n` +
          `Nombre: ${d.nombre}\n` +
          `Perfil: ${d.perfil}\n` +
          `Tipo de operación: ${d.operacion}\n` +
          (d.producto ? `Mercadería / Origen-Destino: ${d.producto}\n` : "") +
          `\nConsulta:\n${d.mensaje}\n`;

        feedback.textContent = "Se abrió tu cliente de correo con el mensaje listo para enviar a alejandro.potter@outlook.es.";
        feedback.className = "form-feedback form-feedback--ok is-visible";
        window.location.href = `mailto:${EMAIL_TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      });
    }
  }

  /* ------------------------------------------------------------------------
     7. RENDERIZADO DE NOVEDADES (HOME + ARCHIVO /NOVEDADES + NOTA INDIVIDUAL)
     ------------------------------------------------------------------------ */
  function createNewsCard(item) {
    const catClass = item.categoria === "Normativa" ? "news-card__cat news-card__cat--normativa" : "news-card__cat";
    return `
      <article class="news-card reveal is-visible">
        <a href="nota.html?slug=${encodeURIComponent(item.slug)}" class="news-card__cover">
          <img src="${item.imagen}" alt="${item.titulo}" loading="lazy">
          <span class="${catClass}">${item.categoria}</span>
        </a>
        <div class="news-card__body">
          <div class="news-card__meta">
            <span>${item.fecha}</span>
            <span>·</span>
            <span>${item.norma}</span>
          </div>
          <h3 class="news-card__title">
            <a href="nota.html?slug=${encodeURIComponent(item.slug)}">${item.titulo}</a>
          </h3>
          <p class="news-card__excerpt">${item.resumen}</p>
          <a href="nota.html?slug=${encodeURIComponent(item.slug)}" class="news-card__more">
            Leer nota completa
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
          </a>
        </div>
      </article>
    `;
  }

  function initNovedades() {
    if (!window.SITE_NOVEDADES) return;
    const list = window.SITE_NOVEDADES;

    // 7a. Home latest 3
    const homeGrid = document.getElementById("homeNewsGrid");
    if (homeGrid) {
      homeGrid.innerHTML = list.slice(0, 3).map(createNewsCard).join("");
    }

    // 7b. Archive page (/novedades)
    const archiveGrid = document.getElementById("archiveNewsGrid");
    if (archiveGrid) {
      let activeCat = "Todas";
      const searchInput = document.getElementById("newsSearch");
      const pills = document.querySelectorAll(".filter-pill");

      function renderArchive() {
        const q = (searchInput ? searchInput.value : "").trim().toLowerCase();
        const filtered = list.filter((item) => {
          const matchCat = activeCat === "Todas" || item.categoria === activeCat;
          const matchText =
            !q ||
            item.titulo.toLowerCase().includes(q) ||
            item.resumen.toLowerCase().includes(q) ||
            item.norma.toLowerCase().includes(q);
          return matchCat && matchText;
        });

        if (!filtered.length) {
          archiveGrid.innerHTML = `<p style="grid-column:1/-1;color:var(--slate-600);padding:24px 0;">No encontramos notas con ese criterio. Probá otra categoría o palabra clave.</p>`;
          return;
        }
        archiveGrid.innerHTML = filtered.map(createNewsCard).join("");
      }

      pills.forEach((pill) => {
        pill.addEventListener("click", () => {
          pills.forEach((p) => p.classList.remove("is-active"));
          pill.classList.add("is-active");
          activeCat = pill.dataset.cat;
          renderArchive();
        });
      });

      if (searchInput) {
        searchInput.addEventListener("input", renderArchive);
      }
      renderArchive();
    }

    // 7c. Single Article page (nota.html)
    const articleContainer = document.getElementById("articleContainer");
    if (articleContainer) {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get("slug");
      const article = list.find((n) => n.slug === slug) || list[0];

      document.title = `${article.titulo} — Alejandro Potter`;
      const heroTitle = document.getElementById("articleHeroTitle");
      const heroMeta = document.getElementById("articleHeroMeta");
      if (heroTitle) heroTitle.textContent = article.titulo;
      if (heroMeta) heroMeta.textContent = `${article.categoria} · ${article.norma} · ${article.fecha} · ${article.lectura}`;

      const bodyHtml = article.contenido
        .map((block) => {
          if (block.tipo === "h2") return `<h2>${block.texto}</h2>`;
          if (block.tipo === "ul") {
            return `<ul>${block.items.map((li) => `<li>${li}</li>`).join("")}</ul>`;
          }
          return `<p>${block.texto}</p>`;
        })
        .join("");

      const waMsg = `Hola Alejandro, leí tu nota "${article.titulo}" en alejandropotter.com.ar y quería hacerte una consulta sobre una operación.`;

      articleContainer.innerHTML = `
        <div class="article-cover">
          <img src="${article.imagen}" alt="${article.titulo}">
        </div>
        <div class="article-body">
          ${bodyHtml}
        </div>
        <div class="article-cta">
          <div>
            <strong style="display:block;font-family:var(--font-display);font-size:1.12rem;color:var(--navy-900);margin-bottom:4px;">¿Tenés una operación vinculada a este tema?</strong>
            <span style="font-size:0.92rem;color:var(--slate-600);">Te ayudo a evaluar costos, posición NCM y requisitos antes de avanzar.</span>
          </div>
          <a href="${buildWaUrl(waMsg)}" target="_blank" rel="noopener" class="btn btn--whatsapp">Consultar con Alejandro</a>
        </div>
      `;
    }
  }

  /* ------------------------------------------------------------------------
     8. ORIENTADOR INTERACTIVO EN HERRAMIENTAS (IMPORTACIÓN Y EXPORTACIÓN)
     ------------------------------------------------------------------------ */
  function initAdvisor() {
    const advisorRoot = document.getElementById("comexAdvisor");
    if (!advisorRoot) return;

    const tabs = advisorRoot.querySelectorAll(".advisor-tab");
    const panels = advisorRoot.querySelectorAll(".advisor-panel");
    const resultBox = document.getElementById("advisorResult");

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("is-active"));
        tab.classList.add("is-active");
        const target = tab.dataset.tab;
        panels.forEach((p) => {
          p.style.display = p.id === target ? "block" : "none";
        });
        resultBox.classList.remove("is-visible");
      });
    });

    // Visual selection styling
    advisorRoot.querySelectorAll(".q-opt input").forEach((input) => {
      input.addEventListener("change", () => {
        const group = input.closest(".q-options");
        group.querySelectorAll(".q-opt").forEach((lbl) => lbl.classList.remove("is-selected"));
        input.closest(".q-opt").classList.add("is-selected");
      });
    });

    function showResult({ badge, title, intro, bullets, waText }) {
      resultBox.innerHTML = `
        <span class="advisor-result__badge">${badge}</span>
        <h3>${title}</h3>
        <p style="font-size:0.94rem;color:var(--slate-700);">${intro}</p>
        <ul>${bullets.map((b) => `<li>${b}</li>`).join("")}</ul>
        <p class="advisor-result__note">Orientación preliminar: el encuadre definitivo siempre se valida según la posición arancelaria (NCM), el valor real y la normativa vigente al momento del embarque.</p>
        <a href="${buildWaUrl(waText)}" target="_blank" rel="noopener" class="btn btn--whatsapp">
          Validar mi caso con Alejandro por WhatsApp →
        </a>
      `;
      resultBox.classList.add("is-visible");
      resultBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    // Evaluar Importación (Courier vs. Formal)
    const btnImpo = document.getElementById("evalImpoBtn");
    if (btnImpo) {
      btnImpo.addEventListener("click", () => {
        const uso = advisorRoot.querySelector('input[name="impo_uso"]:checked')?.value;
        const tamano = advisorRoot.querySelector('input[name="impo_tamano"]:checked')?.value;
        const permisos = advisorRoot.querySelector('input[name="impo_permisos"]:checked')?.value;

        if (!uso || !tamano || !permisos) {
          alert("Seleccioná una opción en las 3 preguntas para ver tu orientación.");
          return;
        }

        const resumenWa = `Hola Alejandro, usé el Orientador de Importación en tu web:\n• Uso: ${uso}\n• Valor/Peso: ${tamano}\n• Permisos especiales: ${permisos}\n¿Me ayudás a validar la mejor opción y costos?`;

        if (tamano === "Supera USD 3.000 FOB o algún bulto pesa más de 50 kg") {
          showResult({
            badge: "Orientación · Importación",
            title: "Tu operación corresponde a Importación Formal (Despacho General)",
            intro: "Al superar el tope de USD 3.000 FOB por envío o tener algún bulto individual que supera los 50 kg, la carga debe cursarse por despacho aduanero formal.",
            bullets: [
              "Permite traer carga consolidada marítima (LCL), aérea o contenedor completo (FCL) con mejor costo logístico por unidad.",
              "Antes de comprar, realizamos la clasificación NCM, revisamos intervenciones previas y armamos el costeo completo puesto en tu depósito.",
              "Te acompaño en la inscripción de importador (si aún no la tenés), flete internacional, seguro y despacho integral."
            ],
            waText: resumenWa
          });
        } else if (permisos === "Sí / Creo que requiere intervención (ANMAT, INAL, SENASA, Seg. Eléctrica, etc.)") {
          showResult({
            badge: "Orientación · Revisión Previa",
            title: "Caso a evaluar antes de comprar: posible intervención de Terceros Organismos",
            intro: "Aunque el valor y el peso por bulto encuadren en Courier, los productos regulados pueden quedar retenidos si no cuentan con el permiso o excepción correspondiente.",
            bullets: [
              "Recordá que en Courier el tope es de USD 3.000 FOB por envío y hasta 50 kg por cada bulto (ej. 3 bultos de 49 kg encuadran en peso).",
              "Verificamos primero si tu producto requiere ANMAT, INAL, SENASA, INTI o Seguridad Eléctrica y si conviene Courier o Despacho Formal.",
              "Evaluarlo antes de pagarle al proveedor evita demoras y gastos de almacenaje innecesarios."
            ],
            waText: resumenWa
          });
        } else if (uso === "Uso personal o muestra sin fin comercial" && tamano === "Hasta USD 3.000 FOB y hasta 50 kg por bulto") {
          showResult({
            badge: "Orientación · Régimen Courier",
            title: "Probablemente encuadre en Courier (Pequeños Envíos)",
            intro: "Por uso personal, monto hasta USD 3.000 FOB y peso de hasta 50 kg por bulto, tu envío apunta al régimen simplificado de Courier.",
            bullets: [
              "El límite de 50 kg aplica por bulto individual (no por el total del envío) y hasta USD 3.000 FOB por envío.",
              "Para uso personal rige el tope de hasta 3 unidades de la misma especie, 5 envíos anuales y franquicia de USD 400 (tributando aranceles sobre el excedente).",
              "Si tenés dudas sobre la mercadería o querés verificar si tiene alguna restricción antes de comprar, escribime y lo chequeamos."
            ],
            waText: resumenWa
          });
        } else {
          showResult({
            badge: "Orientación · Courier Comercial vs. Formal",
            title: "Podría cursarse por Courier Comercial — conviene comparar costos antes de decidir",
            intro: "Si el envío no supera USD 3.000 FOB ni los 50 kg por bulto, puede evaluarse por Courier Comercial con CUIT o compararse contra Importación Formal.",
            bullets: [
              "En Courier el límite de 50 kg es por bulto individual (por ejemplo, 3 bultos de 49 kg encuadran sin problema en peso).",
              "A veces, aunque entre por Courier, la tarifa aérea encarece el producto y conviene consolidar por vía formal.",
              "Pasame el producto, peso/medidas y valor FOB y te comparo ambos escenarios en limpio."
            ],
            waText: resumenWa
          });
        }
      });
    }

    // Evaluar Exportación (Exporta Simple vs. Formal)
    const btnExpo = document.getElementById("evalExpoBtn");
    if (btnExpo) {
      btnExpo.addEventListener("click", () => {
        const perfil = advisorRoot.querySelector('input[name="expo_perfil"]:checked')?.value;
        const tipo = advisorRoot.querySelector('input[name="expo_tipo"]:checked')?.value;
        const logistica = advisorRoot.querySelector('input[name="expo_logistica"]:checked')?.value;

        if (!perfil || !tipo || !logistica) {
          alert("Seleccioná una opción en las 3 preguntas para ver tu orientación.");
          return;
        }

        const resumenWa = `Hola Alejandro, usé el Orientador de Exportación en tu web:\n• Perfil fiscal: ${perfil}\n• Tipo de mercadería: ${tipo}\n• Logística estimada: ${logistica}\n¿Me ayudás a definir si conviene Exporta Simple o Exportación Formal?`;

        if (
          tipo === "Necesita cancelar importación temporaria, tiene cupos o control aduanero especial" ||
          logistica === "Carga en contenedor (FCL), consolidado marítimo o terrestre tradicional"
        ) {
          showResult({
            badge: "Orientación · Exportación Formal",
            title: "Tu operación requiere Exportación Formal con Despachante",
            intro: "Por la modalidad logística (contenedor / consolidado tradicional) o condiciones aduaneras especiales, corresponde gestionar un permiso de embarque formal.",
            bullets: [
              "Permite optimizar el flete marítimo/terrestre/aéreo, negociar Incoterms a medida y cancelar destinaciones temporarias si corresponde.",
              "Gestionamos inscripción de exportador (si aún no la tenés), clasificación NCM, certificados de origen y reintegros.",
              "Coordinamos toda la operativa desde tu planta hasta puerto, aeropuerto o frontera."
            ],
            waText: resumenWa
          });
        } else {
          showResult({
            badge: "Orientación · Exporta Simple (RG 5846/2026)",
            title: "Muy buen candidato para Exporta Simple (conviene validar costos y retenciones)",
            intro: "Si el envío es puerta a puerta mediante operador habilitado y no tiene prohibiciones ni cancelaciones temporarias, Exporta Simple te permite exportar sin inscribirte como exportador.",
            bullets: [
              "Con la Res. General Conjunta 5846/2026 se eliminaron los topes de monto (USD 15.000/operación y USD 600.000/año) para productos con 0% de derechos de exportación (si pagan retenciones > 0%, esos topes siguen vigentes).",
              "Solo necesitás CUIT activa, Clave Fiscal nivel 3+, encuadre impositivo (Monotributo o Resp. Inscripto) y emitir Factura E.",
              "Evaluamos juntos si te conviene Exporta Simple o Exportación Formal según destino, volumen y tarifa de flete."
            ],
            waText: resumenWa
          });
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     INIT
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    initTipoCambio();
    initHeader();
    initHero();
    initReveal();
    initAccordions();
    initQuoteForm();
    initNovedades();
    initAdvisor();
  });
})();
