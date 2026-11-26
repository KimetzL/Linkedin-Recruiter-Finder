// content/autopilot.js — Actor de Auto-Pilot (detección de tarjetas, scroll virtual y paginación)

(function () {
  'use strict';

  // ── Módulo Actor de Autopilot ──────────────────────────────────────────────
  // Títulos / IDs ya procesados en esta sesión de autopilot
  const autopilotProcessedKeys = new Set();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

    // Resetear tarjetas procesadas al iniciar nueva sesión y volver arriba
    if (message.type === 'AUTOPILOT_RESET') {
      autopilotProcessedKeys.clear();
      document.querySelectorAll('[data-autopilot-processed]').forEach(el => el.removeAttribute('data-autopilot-processed'));
      document.querySelectorAll('[data-rf-autopilot-key]').forEach(el => el.removeAttribute('data-rf-autopilot-key'));
      const scrollContainers = findActualScrollContainers();
      for (const sc of scrollContainers) {
        if (sc.scrollTop > 0) sc.scrollTop = 0;
      }
      sendResponse({ success: true });
      return false;
    }

    if (message.type === 'AUTOPILOT_GET_CARDS') {
      const cards = getLeftPanelJobCards();
      console.log(`[RecruiterFinder] AUTOPILOT_GET_CARDS detectó ${cards.length} tarjetas`);
      sendResponse({
        success: true,
        count: cards.length,
        hasPagination: !!findNextPageButton()
      });
      return false;
    }

    // ── AUTOPILOT_CLICK_NEXT: selecciona la siguiente tarjeta de empleo ────────
    if (message.type === 'AUTOPILOT_CLICK_NEXT') {
      const cards = getLeftPanelJobCards();

      // Buscar la primera tarjeta de empleo no procesada aún (ordenadas de arriba a abajo)
      const targetCard = cards.find(c => {
        if (autopilotProcessedKeys.has(c.key)) return false;
        if (c.element.getAttribute('data-autopilot-processed') === 'true') return false;
        if (c.element.closest?.('[data-autopilot-processed="true"]')) return false;
        return true;
      });

      if (!targetCard) {
        // Todas las tarjetas visibles ya fueron procesadas -> hacer scroll suave en la lista (1 tarjeta)
        const didScroll = performJobListScroll();
        sendResponse({ success: true, scrolled: true, didScroll, jobId: null });
        return false;
      }

      // Marcar como procesada en el Set y en el elemento DOM de la tarjeta
      autopilotProcessedKeys.add(targetCard.key);
      try {
        targetCard.element.setAttribute('data-autopilot-processed', 'true');
        const cardRoot = targetCard.element.closest('li, [data-occludable-job-id]') || targetCard.element;
        cardRoot.setAttribute('data-autopilot-processed', 'true');
      } catch (_) {}

      // Click seguro y efectivo
      clickJobCard(targetCard.element);

      // Cerrar posibles modales espontáneos
      dismissAnyModalDialog();

      sendResponse({
        success: true,
        jobId: targetCard.jobId || null,
        title: targetCard.title,
        scrolled: false
      });
      return false;
    }

    if (message.type === 'AUTOPILOT_NEXT_PAGE') {
      const nextBtn = findNextPageButton();
      if (!nextBtn) {
        sendResponse({ success: false, error: 'No hay más páginas disponibles' });
        return false;
      }

      console.log('[RecruiterFinder] Avanzando a la siguiente página de ofertas con botón:', nextBtn);
      nextBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nextBtn.focus?.();
      nextBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, buttons: 1, view: window }));
      nextBtn.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true, buttons: 1, view: window }));
      nextBtn.click();

      // Resetear claves para procesar la nueva página limpia desde la 1ª oferta
      autopilotProcessedKeys.clear();
      document.querySelectorAll('[data-autopilot-processed]').forEach(el => el.removeAttribute('data-autopilot-processed'));
      document.querySelectorAll('[data-rf-autopilot-key]').forEach(el => el.removeAttribute('data-rf-autopilot-key'));

      // Volver arriba suavemente en los contenedores de scroll tras cargar
      setTimeout(() => {
        const scrollContainers = findActualScrollContainers();
        for (const sc of scrollContainers) {
          if (sc.scrollTop > 0) sc.scrollTop = 0;
        }
      }, 600);

      sendResponse({ success: true });
      return false;
    }
  });

  // ── Palabras clave de insignias y estados que NO son el título de la oferta ─
  const BADGE_KEYWORDS = [
    'promocionado', 'promoted',
    'con verificación', 'verificado', 'verified',
    'activamente contratando', 'actively hiring',
    'visto', 'viewed',
    'fácil solicitud', 'solicitud sencilla', 'easy apply',
    'guardar', 'guardado', 'save', 'saved',
    'descartar', 'dismiss',
    'compartir', 'share',
    'cerrar', 'close',
    'enviar candidatura', 'solicitar', 'solicitado',
    'con respuesta rápida', 'early applicant', 'sé de los primeros'
  ];

  function isBadgeText(str) {
    if (!str) return false;
    const lower = str.trim().toLowerCase();
    return BADGE_KEYWORDS.some(b => lower === b || lower.startsWith(b));
  }

  // ── Comprueba si un elemento es un botón de filtro o cabecera ──────────────
  function isFilterButton(el) {
    if (!el) return false;

    // 1. Ancestros que son barras de filtro o cabeceras
    if (el.closest('header, nav, [role="toolbar"], .search-filters-bar, .scaffold-layout__filters, [class*="search-filters"], [class*="filters-bar"]')) {
      return true;
    }

    // 2. Comprobar si el texto coincide con filtros de búsqueda de LinkedIn
    const text = (el.innerText || el.textContent || '').trim().toLowerCase();
    const firstLine = text.split('\n')[0].trim();
    const filterWords = [
      'fecha de publicación', 'date posted', 'últimas 24', 'última semana', 'último mes',
      'cualquier momento', 'filtros', 'todos los filtros', 'all filters',
      'tipo de empleo', 'job type', 'jornada', 'tiempo completo', 'media jornada',
      'nivel de experiencia', 'experience level', 'en remoto', 'presencial', 'híbrido',
      'crear alerta', 'alerta de empleo', 'crear una alerta', 'set alert',
      'ordenar por', 'sort by', 'más recientes', 'más pertinentes',
      'activar premium', 'premium', 'mostrar más', 'siguiente', 'anterior'
    ];

    for (const kw of filterWords) {
      if (firstLine === kw || firstLine.startsWith(kw) || text === kw) {
        return true;
      }
    }

    return false;
  }

  // ── Extrae el Job ID numérico desde un elemento o sus ancestros ──────────
  function extractJobIdFromElement(el) {
    if (!el) return null;

    // Expandir búsqueda al contenedor li o ancestro de tarjeta más representativo
    const cardRoot = el.closest?.('li, [data-occludable-job-id], [data-job-id], [data-entity-urn], .scaffold-layout__list-item, div[data-chameleon-result-urn]') || el;

    // 1. Atributos directos en el elemento o sus ancestros/descendientes
    const idAttrs = [
      'data-job-id',
      'data-occludable-job-id',
      'data-job-posting-id',
      'data-entity-urn',
      'data-chameleon-result-urn',
      'data-urn'
    ];

    for (const attr of idAttrs) {
      const candidates = [
        el.getAttribute?.(attr),
        el.closest?.(`[${attr}]`)?.getAttribute(attr),
        cardRoot.getAttribute?.(attr),
        cardRoot.querySelector?.(`[${attr}]`)?.getAttribute(attr)
      ];
      for (const val of candidates) {
        if (!val) continue;
        const m = String(val).match(/(?:jobPosting(?:%3A|:))?(\d{8,12})/i);
        if (m && m[1]) return m[1];
      }
    }

    // 2. Enlaces con /jobs/view/ o currentJobId= dentro de cardRoot
    const links = Array.from(cardRoot.querySelectorAll?.('a[href*="/jobs/view/"], a[href*="currentJobId="], a[href*="jobPosting"]') || []);
    if (el.tagName === 'A') links.unshift(el);
    for (const a of links) {
      const href = a.href || a.getAttribute('href') || '';
      const m = href.match(/\/jobs\/view\/(\d{8,12})/i) ||
                href.match(/currentJobId=(\d{8,12})/i) ||
                href.match(/jobPosting(?:%3A|:)(\d{8,12})/i);
      if (m && m[1]) return m[1];
    }

    // 3. Búsqueda en el HTML de cardRoot por URN o ID numérico
    const html = cardRoot.innerHTML || el.innerHTML || '';
    const mHtml = html.match(/(?:jobPosting|fsd_jobPosting|currentJobId)(?:%3A|:|%3D|=)(\d{8,12})/i) ||
                  html.match(/\/jobs\/view\/(\d{8,12})/i) ||
                  html.match(/\burn:li:jobPosting:(\d{8,12})\b/i);
    if (mHtml && mHtml[1]) return mHtml[1];

    // 4. Último recurso: buscar cualquier número de 10 dígitos típico de LinkedIn Jobs (empiezan por 4)
    const mNum = html.match(/\b(4\d{9})\b/);
    if (mNum && mNum[1]) return mNum[1];

    return null;
  }

  // ── Extrae el nombre de la empresa de una tarjeta de la lista ──────────────
  function extractCompanyFromCard(el) {
    if (!el) return '';
    const root = el.closest('li, [data-occludable-job-id]') || el;
    const compEl = root.querySelector(
      '.job-card-container__primary-description, .job-card-container__company-name, [class*="company"]:not([class*="logo"]), [class*="primary-description"]'
    );
    if (compEl) {
      const t = compEl.textContent.trim();
      if (t.length >= 2 && !isBadgeText(t)) return t;
    }
    const lines = (root.innerText || root.textContent || '')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 1 && !isBadgeText(l));
    return lines[1] || '';
  }

  // ── Extrae la ubicación de una tarjeta de la lista ─────────────────────────
  function extractLocationFromCard(el) {
    if (!el) return '';
    const root = el.closest('li, [data-occludable-job-id]') || el;
    const locEl = root.querySelector(
      '.job-card-container__metadata-item, [class*="metadata"]:not([class*="wrapper"]), [class*="location"]'
    );
    if (locEl) {
      const t = locEl.textContent.trim();
      if (t.length >= 2 && !isBadgeText(t)) return t;
    }
    const lines = (root.innerText || root.textContent || '')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 1 && !isBadgeText(l));
    return lines[2] || '';
  }

  // ── Extrae el título real de la oferta ignorando badges ────────────────────
  function extractJobTitleFromCard(el) {
    if (!el) return 'Oferta de empleo';

    // 1. Selectores semánticos de título dentro de la tarjeta
    const titleSelectors = [
      '.job-card-list__title',
      '.job-card-container__link',
      'a[href*="/jobs/view/"]',
      'strong',
      'h3',
      'h4',
      '[class*="title"]:not([class*="subtitle"]):not([class*="company"])'
    ];

    for (const sel of titleSelectors) {
      const candidate = el.querySelector(sel);
      if (candidate) {
        const txt = candidate.textContent.trim();
        if (txt.length >= 3 && !isBadgeText(txt)) {
          return txt;
        }
      }
    }

    // 2. Parsear líneas de texto ignorando insignias / badges iniciales
    const lines = (el.innerText || el.textContent || '')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0);

    for (const line of lines) {
      if (!isBadgeText(line) && line.length >= 3 && line.length <= 120) {
        return line;
      }
    }

    return 'Oferta de empleo';
  }

  // ── Encuentra todas las tarjetas de empleo en el panel IZQUIERDO ──────────
  // Compatible con /jobs/search/, /jobs/search-results/ y cualquier vista de LinkedIn Jobs
  let cardSessionCounter = 0;

  function getLeftPanelJobCards() {
    const rawCandidates = Array.from(document.querySelectorAll(
      'li.jobs-search-results__list-item, ' +
      'li.scaffold-layout__list-item, ' +
      'li[data-occludable-job-id], ' +
      '.scaffold-layout__list-container > li, ' +
      '.jobs-search-results-list li, ' +
      '[data-view-name="job-card"], ' +
      '.job-card-container, ' +
      'div[data-job-id], ' +
      'a[href*="/jobs/view/"], ' +
      '[role="button"]'
    ));

    const validCards = [];
    const seenJobIds = new Set();
    const seenElements = new Set();

    for (const rawEl of rawCandidates) {
      // Si el candidato es una etiqueta <a> interna, preferir su contenedor más cercano
      const el = (rawEl.tagName === 'A' ? rawEl.closest('li, div[role="button"], .job-card-container, div[data-job-id]') : rawEl) || rawEl;

      // Evitar procesar exactamente el mismo elemento DOM dos veces
      if (seenElements.has(el)) continue;

      // 1. Debe estar en la mitad izquierda de la pantalla
      const rect = el.getBoundingClientRect();
      if (rect.left > window.innerWidth * 0.58 || rect.left < 0) continue;
      if (rect.width < 100) continue;
      // Altura física: los botones de filtro miden 28-36px. Las tarjetas reales miden entre 40px y 400px
      if (rect.height < 40 || rect.height > 400) continue;
      if (rect.top < 50) continue; // Debajo del encabezado

      // 2. Excluir panel derecho de detalle
      if (el.closest('.jobs-details__main-content, [data-view-name="job-details"], .jobs-search__job-details, .job-details-jobs-unified-top-card')) {
        continue;
      }

      // 3. Excluir filtros y cabeceras
      if (isFilterButton(el)) continue;

      // 4. Excluir enlaces ajenos si el elemento es un enlace
      if (el.href) {
        if (el.href.includes('/company/')) continue;
        if (el.href.includes('premium')) continue;
        if (el.href.includes('/messaging/')) continue;
        if (el.href.includes('/in/')) continue;
      }

      // 5. Excluir botones auxiliares (guardar, descartar, etc.)
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      if (
        aria.includes('guardar') || aria.includes('save') ||
        aria.includes('descartar') || aria.includes('dismiss') ||
        aria.includes('compartir') || aria.includes('share') ||
        aria.includes('cerrar') || aria.includes('close')
      ) {
        continue;
      }

      // 6. Extraer título real de la oferta
      const title = extractJobTitleFromCard(el);
      if (!title || title.length < 3 || isBadgeText(title)) continue;

      // 7. Extraer Job ID numérico
      const jobId = extractJobIdFromElement(el);

      // Si tiene Job ID y ya hemos añadido esta oferta específica, ignorar duplicado de contenedor
      if (jobId && seenJobIds.has(jobId)) {
        continue;
      }

      // Comprobar que no sea un elemento anidado (hijo o padre) de una tarjeta ya aceptada
      const isNested = validCards.some(c => c.element.contains(el) || el.contains(c.element));
      if (isNested) {
        continue;
      }

      // Registrar elemento y Job ID
      seenElements.add(el);
      if (jobId) {
        seenJobIds.add(jobId);
      }

      // Clave única infalible:
      // Si hay jobId -> 'job_' + jobId (persistente entre scrolls)
      // Si no hay jobId -> combinación única de empresa + ubicación + título + id de sesión en DOM
      // ¡NUNCA deduplicar por título solo, porque hay decenas de ofertas distintas con el mismo título!
      let uniqueKey;
      if (jobId) {
        uniqueKey = `job_${jobId}`;
      } else {
        if (!el.dataset.rfAutopilotKey) {
          const comp = extractCompanyFromCard(el).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
          const loc = extractLocationFromCard(el).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
          const tNorm = title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 25);
          el.dataset.rfAutopilotKey = `card_${comp}_${loc}_${tNorm}_${++cardSessionCounter}`;
        }
        uniqueKey = el.dataset.rfAutopilotKey;
      }

      validCards.push({
        element: el,
        key: uniqueKey,
        jobId: jobId,
        title: title,
        top: rect.top
      });
    }

    // Ordenar estrictamente de arriba a abajo por posición vertical en pantalla
    validCards.sort((a, b) => a.top - b.top);

    return validCards;
  }

  // ── Localiza el mejor elemento clickeable dentro de la tarjeta ─────────────
  // NUNCA devuelve una etiqueta <a> para evitar navegación fuera de la búsqueda
  function findClickableInCard(cardEl) {
    if (!cardEl) return cardEl;

    // 1. Contenedor interno específico de LinkedIn (.job-card-container o div[role="button"])
    const roleButton = cardEl.querySelector(
      '.job-card-container, div[role="button"]:not([aria-label*="Guardar"]):not([aria-label*="Descartar"]):not([aria-label*="Save"]):not([aria-label*="Dismiss"]):not([aria-label*="Compartir"]):not([aria-label*="Share"])'
    );
    if (roleButton && roleButton.tagName !== 'A') {
      return roleButton;
    }

    // 2. Si cardEl mismo tiene role="button" y no es botón auxiliar
    if (cardEl.getAttribute?.('role') === 'button' && cardEl.tagName !== 'A' && !isAuxiliaryButton(cardEl)) {
      return cardEl;
    }

    // 3. Si cardEl no es un <a>, usar cardEl directamente (ej. el <li> o <div>)
    if (cardEl.tagName !== 'A') {
      return cardEl;
    }

    // 4. Si cardEl es un <a>, usar su contenedor padre que NO sea <a>
    let p = cardEl.parentElement;
    while (p && p.tagName === 'A') {
      p = p.parentElement;
    }
    return p || cardEl;
  }

  function isAuxiliaryButton(el) {
    if (!el) return false;
    const label = (el.getAttribute?.('aria-label') || '').toLowerCase();
    const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
    const auxWords = ['guardar', 'save', 'descartar', 'dismiss', 'compartir', 'share', 'cerrar', 'close'];
    return auxWords.some(w => label.includes(w) || (txt.length < 20 && txt.includes(w)));
  }

  // ── Ejecuta el click simulando interacción de usuario en la tarjeta ────────
  function clickJobCard(cardEl) {
    const clickable = findClickableInCard(cardEl);

    // Scroll suave solo si el elemento no está ya en el viewport
    cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    // Bloqueo estricto de navegación accidental: si cualquier click intenta
    // disparar navegación fuera de la búsqueda hacia un enlace /jobs/view/, cancelarlo
    const blockJobNav = (e) => {
      const anchor = e.target.closest?.('a[href*="/jobs/view/"], a[href*="/jobs/search"]');
      if (anchor) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    document.addEventListener('click', blockJobNav, { capture: true, once: true });
    setTimeout(() => {
      document.removeEventListener('click', blockJobNav, { capture: true });
    }, 600);

    // Disparar click en el elemento contenedor seguro (<div> o <li>, NUNCA <a>)
    clickable.focus?.();
    clickable.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, buttons: 1, view: window }));
    clickable.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true, buttons: 1, view: window }));
    clickable.dispatchEvent(new MouseEvent('click',     { bubbles: true, cancelable: true, buttons: 1, view: window }));

    // Si clickable es un elemento interno Y cardEl no es un enlace, disparar también en cardEl
    if (clickable !== cardEl && cardEl.tagName !== 'A') {
      cardEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, buttons: 1, view: window }));
      cardEl.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true, buttons: 1, view: window }));
      cardEl.dispatchEvent(new MouseEvent('click',     { bubbles: true, cancelable: true, buttons: 1, view: window }));
    }
  }

  // ── Realiza scroll moderado SOLO en la lista de ofertas (NUNCA en window) ──
  function performJobListScroll() {
    let scrolled = false;

    // Localizar el contenedor scrollable exacto de la lista
    const scrollContainers = findActualScrollContainers();

    for (const container of scrollContainers) {
      const prevTop = container.scrollTop;
      // Scroll suave de 130px (~1 tarjeta) para avanzar exactamente de 1 en 1 sin saltarse nada
      container.scrollTop += 130;
      if (container.scrollTop !== prevTop) {
        scrolled = true;
      }

      // Disparar eventos de scroll y rueda para activar la virtualización
      container.dispatchEvent(new Event('scroll', { bubbles: true }));
      container.dispatchEvent(new WheelEvent('wheel', {
        deltaY: 130,
        bubbles: true,
        cancelable: true
      }));
    }

    return scrolled;
  }

  // ── Detecta los contenedores con scroll real en la columna izquierda ──────
  function findActualScrollContainers() {
    const containers = new Set();
    const candidates = document.querySelectorAll('div, ul, main, section, aside');
    for (const el of candidates) {
      // Excluir panel de detalle derecho y cabecera
      if (el.closest('.jobs-details__main-content, [data-view-name="job-details"], .jobs-search__job-details, header')) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.left < window.innerWidth * 0.55 && rect.width > 150 && rect.height > 150) {
        if (isElementScrollable(el)) {
          containers.add(el);
        }
      }
    }
    return Array.from(containers);
  }

  // Comprueba si un elemento tiene scroll activo real
  function isElementScrollable(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    if (overflowY !== 'auto' && overflowY !== 'scroll') return false;
    if (el.scrollHeight <= el.clientHeight) return false;

    // Prueba física: comprobar si scrollTop se puede mover
    const initial = el.scrollTop;
    el.scrollTop = initial + 2;
    if (el.scrollTop !== initial) {
      el.scrollTop = initial; // restaurar
      return true;
    }
    if (initial > 0) {
      el.scrollTop = initial - 2;
      if (el.scrollTop !== initial) {
        el.scrollTop = initial;
        return true;
      }
    }
    return el.scrollHeight > el.clientHeight + 100;
  }

  // Mantener alias legacy por compatibilidad
  function getLeftPanelJobLinks() {
    return getLeftPanelJobCards().map(c => c.element);
  }
  function getJobCardElements() {
    return getLeftPanelJobCards().map(c => c.element);
  }

  function findNextPageButton() {
    // 1. Selector directo data-testid de LinkedIn Jobs (el más preciso y actual)
    const testIdBtn = document.querySelector('button[data-testid="pagination-controls-next-button-visible"], button[data-testid*="next-button"]:not([data-testid*="hidden"])');
    if (testIdBtn && !testIdBtn.disabled) {
      return testIdBtn;
    }

    // 2. Por el icono chevron-right de paginación (#chevron-right-outline-small)
    const svgChevron = document.querySelector('#chevron-right-outline-small, svg[id*="chevron-right"]');
    if (svgChevron) {
      const btn = svgChevron.closest('button');
      if (btn && !btn.disabled && !btn.getAttribute('data-testid')?.includes('hidden')) {
        return btn;
      }
    }

    // 3. Por texto "Siguiente" o "Next" dentro de la barra de paginación
    const allButtons = document.querySelectorAll('button');
    for (const b of allButtons) {
      if (b.disabled || b.getAttribute('data-testid')?.includes('hidden')) continue;
      const txt = (b.innerText || b.textContent || '').trim().toLowerCase();
      if (txt === 'siguiente' || txt === 'next' || txt.includes('siguiente') || txt.includes('next')) {
        // Verificar que está en un contexto de paginación o navegación inferior
        if (b.closest('[data-testid*="pagination"], [class*="pagination"], nav') || b.querySelector('svg, [id*="chevron"]')) {
          return b;
        }
      }
    }

    // 4. Selectores clásicos de LinkedIn
    const classicCandidates = [
      document.querySelector('button[aria-label="Siguiente"]'),
      document.querySelector('button[aria-label="Next"]'),
      document.querySelector('button[aria-label*="Siguiente" i]'),
      document.querySelector('button[aria-label*="Next" i]'),
      document.querySelector('.jobs-search-pagination__button--next'),
      document.querySelector('button.artdeco-pagination__button--next')
    ];

    for (const b of classicCandidates) {
      if (b && !b.disabled && !b.classList.contains('artdeco-button--disabled')) {
        return b;
      }
    }

    // 5. Fallback por número: buscar el botón de la página siguiente en la lista de páginas
    const activePage = document.querySelector('[data-testid*="pagination"] [aria-current="true"], [data-testid*="pagination"] .selected');
    if (activePage) {
      const currentNum = parseInt(activePage.textContent.trim(), 10);
      if (currentNum && !isNaN(currentNum)) {
        const nextNum = currentNum + 1;
        const nextNumBtn = document.querySelector(`[data-testid*="pagination"] button[aria-label*="${nextNum}"], [data-testid*="pagination"] button[data-test-pagination-page-btn="${nextNum}"]`);
        if (nextNumBtn && !nextNumBtn.disabled) return nextNumBtn;

        // Buscar botón cuyo texto sea el número siguiente
        const pageButtons = document.querySelectorAll('[data-testid*="pagination"] button');
        for (const pb of pageButtons) {
          if (pb.textContent.trim() === String(nextNum)) {
            return pb;
          }
        }
      }
    }

    return null;
  }

  // ── Cierra modales intrusivos de LinkedIn ──────────────────────────────────
  function dismissAnyModalDialog() {
    setTimeout(() => {
      // Buscar botón de cerrar en modales de LinkedIn (artdeco-modal)
      const dismissButtons = [
        document.querySelector('.artdeco-modal button[aria-label="Cerrar"]'),
        document.querySelector('.artdeco-modal button[aria-label="Dismiss"]'),
        document.querySelector('.artdeco-modal button[aria-label="Close"]'),
        document.querySelector('.artdeco-modal .artdeco-modal__dismiss')
      ];

      for (const btn of dismissButtons) {
        if (btn) {
          btn.click();
          break;
        }
      }
    }, 400);
  }
})();
