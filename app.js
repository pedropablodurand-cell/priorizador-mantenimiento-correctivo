/* ==========================================================================
   Priorizador de Mantenimiento Correctivo (SLA & Criticidad) — Lógica V2.0
   Vanilla JS puro · Sin dependencias externas
   ========================================================================== */

(function () {
  'use strict';

  // Columnas exactas requeridas en el CSV
  const REQUIRED_COLUMNS = [
    'id_ticket',
    'cliente',
    'sistema',
    'criticidad',
    'horas_restantes_sla',
    'zona'
  ];

  // Catálogos normalizados
  const CRITICALITY_MAP = {
    alta: 'Alta',
    media: 'Media',
    baja: 'Baja'
  };

  const SYSTEM_MAP = {
    cctv: 'CCTV',
    'intrusion': 'Intrusión',
    'intrusión': 'Intrusión',
    'control de acceso': 'Control de Acceso',
    'deteccion de incendio': 'Detección de Incendio',
    'detección de incendio': 'Detección de Incendio'
  };

  const ZONE_MAP = {
    'lima norte': 'Lima Norte',
    'lima centro': 'Lima Centro',
    'lima sur': 'Lima Sur',
    callao: 'Callao'
  };

  // Jerarquía estricta de ordenamiento
  const SLA_STATUS_RANK = {
    Vencido: 1,
    'En Riesgo': 2,
    'En Plazo': 3
  };

  const CRITICALITY_RANK = {
    Alta: 1,
    Media: 2,
    Baja: 3
  };

  // Lote embebido idéntico a solicitudes_ejemplo.csv (15 filas: 12 válidas + 3 inválidas)
  const SAMPLE_CSV_TEXT = [
    'id_ticket,cliente,sistema,criticidad,horas_restantes_sla,zona',
    'MC-2026-001,Supermercados del Sol - Sede Norte,CCTV,Media,12.0,Lima Norte',
    'MC-2026-002,Banco Andino - Sede Centro,Control de Acceso,Alta,-3.5,Lima Centro',
    'MC-2026-003,Edificio Empresarial Sur,Detección de Incendio,Alta,1.5,Lima Sur',
    'MC-2026-004,,CCTV,Alta,2.0,Lima Centro',
    'MC-2026-005,Terminal Logístico Callao,CCTV,Media,-1.5,Callao',
    'MC-2026-006,Torre Corporativa Sur,Control de Acceso,Baja,18.0,Lima Sur',
    'MC-2026-007,Clínica San Gabriel,Detección de Incendio,Alta,-5.0,Lima Centro',
    'MC-2026-008,Laboratorios Andinos S.A.,Detección de Incendio,Urgente,-2.0,Callao',
    'MC-2026-009,Planta Industrial Callao Sur,Control de Acceso,Media,3.5,Callao',
    'MC-2026-010,Retail Pacífico - Tienda 14,Intrusión,Baja,-0.5,Lima Norte',
    'MC-2026-011,Data Center Pacífico,Detección de Incendio,Alta,6.5,Lima Centro',
    'MC-2026-012,Hotel Miramar Corporativo,Control de Acceso,Media,pendiente,Lima Sur',
    'MC-2026-013,Centro Comercial Plaza Norte,CCTV,Alta,0.5,Lima Norte',
    'MC-2026-014,Almacenes Portuarios del Callao,Intrusión,Media,8.5,Callao',
    'MC-2026-015,Universidad Metropolitana - Campus Sur,Intrusión,Baja,4.0,Lima Sur'
  ].join('\n');

  // Estado de la aplicación
  const state = {
    rawRecords: [],
    prioritizedRecords: [],
    sourceLabel: '',
    hasUnprocessedChanges: false,
    hasProcessedOnce: false
  };

  // Referencias al DOM
  const dom = {
    alertRegion: document.getElementById('alertRegion'),
    alertIcon: document.getElementById('alertIcon'),
    alertTitle: document.getElementById('alertTitle'),
    alertMessage: document.getElementById('alertMessage'),
    btnCloseAlert: document.getElementById('btnCloseAlert'),

    btnLoadSample: document.getElementById('btnLoadSample'),
    csvFileInput: document.getElementById('csvFileInput'),
    btnClearAll: document.getElementById('btnClearAll'),
    btnPrioritize: document.getElementById('btnPrioritize'),

    batchStatusBadge: document.getElementById('batchStatusBadge'),
    batchStatusDot: document.getElementById('batchStatusDot'),
    batchInfoText: document.getElementById('batchInfoText'),

    manualForm: document.getElementById('manualForm'),
    inputTicket: document.getElementById('inputTicket'),
    inputCliente: document.getElementById('inputCliente'),
    inputSistema: document.getElementById('inputSistema'),
    inputCriticidad: document.getElementById('inputCriticidad'),
    inputHoras: document.getElementById('inputHoras'),
    inputZona: document.getElementById('inputZona'),

    kpiTotal: document.getElementById('kpiTotal'),
    kpiVencidas: document.getElementById('kpiVencidas'),
    kpiRiesgo: document.getElementById('kpiRiesgo'),
    kpiPlazo: document.getElementById('kpiPlazo'),
    kpiInvalidas: document.getElementById('kpiInvalidas'),

    validCountBadge: document.getElementById('validCountBadge'),
    invalidCountBadge: document.getElementById('invalidCountBadge'),
    filterZone: document.getElementById('filterZone'),
    filterSLA: document.getElementById('filterSLA'),
    visibleCountText: document.getElementById('visibleCountText'),
    btnExportCSV: document.getElementById('btnExportCSV'),
    prioritizedTbody: document.getElementById('prioritizedTbody'),
    invalidTbody: document.getElementById('invalidTbody')
  };

  /* ========================================================================
     1. Parser CSV robusto (UTF-8, soporte comillas RFC 4180 y BOM)
     ======================================================================== */

  function parseCSVMatrix(csvText) {
    if (typeof csvText !== 'string') {
      return [];
    }

    // Eliminar BOM UTF-8 si existe y normalizar saltos de línea
    const cleanText = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < cleanText.length; i += 1) {
      const char = cleanText[i];
      const nextChar = cleanText[i + 1];

      if (inQuotes) {
        if (char === '"' && nextChar === '"') {
          currentField += '"';
          i += 1;
        } else if (char === '"') {
          inQuotes = false;
        } else {
          currentField += char;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
        } else if (char === ',') {
          currentRow.push(currentField);
          currentField = '';
        } else if (char === '\n') {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else {
          currentField += char;
        }
      }
    }

    // Si quedaron comillas sin cerrar, el CSV está malformado
    if (inQuotes) {
      return { malformed: true, reason: 'El archivo CSV contiene comillas sin cerrar.' };
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    // Filtrar líneas completamente vacías al final o intermedias
    const nonEmptyRows = rows.filter(function (row) {
      return row.some(function (cell) {
        return cell.trim() !== '';
      });
    });

    return nonEmptyRows;
  }

  function parseCSVToRecords(csvText) {
    if (!csvText || !csvText.trim()) {
      return {
        ok: false,
        error: 'El archivo CSV está vacío. Incluya la cabecera y al menos una solicitud.'
      };
    }

    const matrix = parseCSVMatrix(csvText);

    if (matrix && matrix.malformed) {
      return {
        ok: false,
        error: matrix.reason + ' Verifique el formato del archivo e inténtelo nuevamente.'
      };
    }

    if (!Array.isArray(matrix) || matrix.length === 0) {
      return {
        ok: false,
        error: 'No se encontraron datos válidos en el archivo CSV.'
      };
    }

    const headerCells = matrix[0].map(function (col) {
      return col.trim().toLowerCase();
    });

    const hasExactHeaders =
      headerCells.length === REQUIRED_COLUMNS.length &&
      REQUIRED_COLUMNS.every(function (expected, idx) {
        return headerCells[idx] === expected;
      });

    if (!hasExactHeaders) {
      return {
        ok: false,
        error:
          'Cabecera CSV inválida. El archivo debe tener exactamente las 6 columnas en este orden: ' +
          REQUIRED_COLUMNS.join(', ') +
          '.'
      };
    }

    if (matrix.length < 2) {
      return {
        ok: false,
        error: 'El archivo CSV solo contiene la fila de encabezados y no tiene solicitudes para procesar.'
      };
    }

    const records = [];
    for (let rowIndex = 1; rowIndex < matrix.length; rowIndex += 1) {
      const cells = matrix[rowIndex];
      const extraColumns = cells.length > REQUIRED_COLUMNS.length;
      const missingColumns = cells.length < REQUIRED_COLUMNS.length;

      records.push({
        sourceRow: rowIndex + 1, // Número de fila real en CSV (fila 1 es cabecera)
        origin: 'CSV',
        columnCountIssue: extraColumns
          ? 'La fila tiene más de 6 columnas (' + cells.length + ' encontradas)'
          : missingColumns
          ? 'La fila tiene menos de 6 columnas (' + cells.length + ' encontradas)'
          : '',
        id_ticket: cells[0] !== undefined ? String(cells[0]) : '',
        cliente: cells[1] !== undefined ? String(cells[1]) : '',
        sistema: cells[2] !== undefined ? String(cells[2]) : '',
        criticidad: cells[3] !== undefined ? String(cells[3]) : '',
        horas_restantes_sla: cells[4] !== undefined ? String(cells[4]) : '',
        zona: cells[5] !== undefined ? String(cells[5]) : ''
      });
    }

    return { ok: true, records: records };
  }

  /* ========================================================================
     2. Validación y Reglas de Negocio (SLA & Priorización)
     ======================================================================== */

  function isValidFiniteNumberString(rawValue) {
    const trimmed = String(rawValue).trim();
    if (trimmed === '') {
      return false;
    }
    // Acepta enteros o decimales positivos/negativos (ej. -3.5, 2.0, 14.5, 0)
    if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) {
      return false;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed);
  }

  function normalizeTextCatalog(rawValue, catalogMap) {
    const trimmed = String(rawValue).trim();
    const key = trimmed.toLowerCase();
    return Object.prototype.hasOwnProperty.call(catalogMap, key) ? catalogMap[key] : trimmed;
  }

  function classifySLA(horas) {
    if (horas < 0) {
      return 'Vencido';
    }
    if (horas <= 4) {
      return 'En Riesgo';
    }
    return 'En Plazo';
  }

  function validateAndClassifyBatch(rawRecords) {
    const validRecords = [];
    const invalidRecords = [];
    const seenValidTicketIds = new Set();

    rawRecords.forEach(function (record, idx) {
      const reasons = [];

      const idTicket = String(record.id_ticket || '').trim();
      const ticketKey = idTicket.toLowerCase();
      const cliente = String(record.cliente || '').trim();
      const sistemaRaw = String(record.sistema || '').trim();
      const criticidadRaw = String(record.criticidad || '').trim();
      const horasRaw = String(record.horas_restantes_sla !== undefined ? record.horas_restantes_sla : '').trim();
      const zonaRaw = String(record.zona || '').trim();

      if (record.columnCountIssue) {
        reasons.push(record.columnCountIssue);
      }

      if (idTicket === '') {
        reasons.push('id_ticket vacío');
      } else if (seenValidTicketIds.has(ticketKey)) {
        reasons.push('id_ticket duplicado en el lote');
      }

      if (cliente === '') {
        reasons.push('cliente vacío');
      }

      if (sistemaRaw === '') {
        reasons.push('sistema vacío');
      }

      if (zonaRaw === '') {
        reasons.push('zona vacía');
      }

      const criticidadKey = criticidadRaw.toLowerCase();
      const criticidadNormalized = Object.prototype.hasOwnProperty.call(CRITICALITY_MAP, criticidadKey)
        ? CRITICALITY_MAP[criticidadKey]
        : null;

      if (criticidadRaw === '') {
        reasons.push('criticidad vacía (valores permitidos: Alta, Media, Baja)');
      } else if (!criticidadNormalized) {
        reasons.push('criticidad "' + criticidadRaw + '" fuera de catálogo (permitidos: Alta, Media, Baja)');
      }

      let horasNumber = null;
      if (horasRaw === '') {
        reasons.push('horas_restantes_sla vacío');
      } else if (!isValidFiniteNumberString(horasRaw)) {
        reasons.push('horas_restantes_sla "' + horasRaw + '" no es un número finito válido');
      } else {
        horasNumber = Number(horasRaw);
      }

      if (reasons.length > 0) {
        invalidRecords.push({
          rowLabel: record.origin === 'Manual' ? 'Manual #' + (idx + 1) : 'Fila ' + record.sourceRow,
          id_ticket: idTicket,
          cliente: cliente,
          sistema: sistemaRaw,
          criticidad: criticidadRaw,
          horas_restantes_sla: horasRaw,
          zona: zonaRaw,
          reason: reasons.join('; ')
        });
      } else {
        seenValidTicketIds.add(ticketKey);
        const estadoSLA = classifySLA(horasNumber);
        validRecords.push({
          originalIndex: idx,
          id_ticket: idTicket,
          cliente: cliente,
          sistema: normalizeTextCatalog(sistemaRaw, SYSTEM_MAP),
          criticidad: criticidadNormalized,
          horas_restantes_sla: horasNumber,
          estado_sla: estadoSLA,
          zona: normalizeTextCatalog(zonaRaw, ZONE_MAP)
        });
      }
    });

    // Ordenamiento estricto:
    // 1°) Estado SLA: Vencido -> En Riesgo -> En Plazo
    // 2°) Criticidad: Alta -> Media -> Baja
    // 3°) Menor horas_restantes_sla (ascendente)
    validRecords.sort(function (a, b) {
      const slaDiff = SLA_STATUS_RANK[a.estado_sla] - SLA_STATUS_RANK[b.estado_sla];
      if (slaDiff !== 0) {
        return slaDiff;
      }

      const critDiff = CRITICALITY_RANK[a.criticidad] - CRITICALITY_RANK[b.criticidad];
      if (critDiff !== 0) {
        return critDiff;
      }

      const hoursDiff = a.horas_restantes_sla - b.horas_restantes_sla;
      if (hoursDiff !== 0) {
        return hoursDiff;
      }

      return a.originalIndex - b.originalIndex;
    });

    // Asignar prioridad 1, 2, 3...
    validRecords.forEach(function (item, index) {
      item.prioridad = index + 1;
    });

    return {
      total: rawRecords.length,
      valid: validRecords,
      invalid: invalidRecords
    };
  }

  /* ========================================================================
     3. Renderizado de Interfaz (Seguro con DOM API, sin innerHTML inseguro)
     ======================================================================== */

  function showAlert(type, title, message) {
    dom.alertRegion.className = 'alert-banner';
    if (type === 'warning') {
      dom.alertRegion.classList.add('alert-banner--warning');
      dom.alertIcon.textContent = '!';
    } else if (type === 'success') {
      dom.alertRegion.classList.add('alert-banner--success');
      dom.alertIcon.textContent = '✓';
    } else if (type === 'info') {
      dom.alertRegion.classList.add('alert-banner--info');
      dom.alertIcon.textContent = 'i';
    } else {
      dom.alertIcon.textContent = '!';
    }

    dom.alertTitle.textContent = title;
    dom.alertMessage.textContent = message;
  }

  function hideAlert() {
    dom.alertRegion.classList.add('hidden');
  }

  function updateBatchIndicator() {
    const count = state.rawRecords.length;
    const plural = count === 1 ? 'solicitud' : 'solicitudes';
    dom.batchStatusBadge.textContent = 'Lote cargado: ' + count + ' ' + plural;

    dom.batchStatusDot.className = 'status-dot';

    if (count === 0) {
      dom.batchInfoText.textContent =
        'Sin solicitudes cargadas. Use "Cargar datos de ejemplo", suba un archivo CSV o agregue una solicitud manual.';
      return;
    }

    if (state.hasUnprocessedChanges) {
      dom.batchStatusDot.classList.add('status-dot--pending');
      dom.batchInfoText.textContent =
        'Lote listo (' +
        count +
        ' ' +
        plural +
        (state.sourceLabel ? ' · ' + state.sourceLabel : '') +
        '). Pulse "Priorizar Cola del Día" para calcular y ordenar la atención.';
    } else {
      dom.batchStatusDot.classList.add('status-dot--done');
      dom.batchInfoText.textContent =
        'Cola priorizada con ' +
        count +
        ' ' +
        plural +
        (state.sourceLabel ? ' (' + state.sourceLabel + ')' : '') +
        '. Puede agregar más registros o cargar un nuevo CSV.';
    }
  }

  function updateKPIs(summary) {
    dom.kpiTotal.textContent = String(summary.total);
    dom.kpiVencidas.textContent = String(summary.vencidas);
    dom.kpiRiesgo.textContent = String(summary.riesgo);
    dom.kpiPlazo.textContent = String(summary.plazo);
    dom.kpiInvalidas.textContent = String(summary.invalidas);
  }

  function formatHours(num) {
    const formatted = Number.isInteger(num) ? num.toFixed(1) : String(num);
    return (num > 0 ? '+' : '') + formatted + ' h';
  }

  function formatHoursNumeric(num) {
    return Number.isInteger(num) ? num.toFixed(1) : String(num);
  }

  function getActiveFilters() {
    return {
      zone: dom.filterZone.value,
      sla: dom.filterSLA.value
    };
  }

  function getFilteredPrioritizedRecords() {
    const filters = getActiveFilters();
    return state.prioritizedRecords.filter(function (item) {
      const matchesZone = !filters.zone || item.zona === filters.zone;
      const matchesSLA = !filters.sla || item.estado_sla === filters.sla;
      return matchesZone && matchesSLA;
    });
  }

  function updateVisibleCounter(visibleCount, totalValidCount) {
    const isFiltered = Boolean(dom.filterZone.value || dom.filterSLA.value);
    const word = totalValidCount === 1 ? 'solicitud' : 'solicitudes';
    dom.visibleCountText.textContent =
      'Mostrando ' + visibleCount + ' de ' + totalValidCount + ' ' + word;
    dom.visibleCountText.className =
      isFiltered && totalValidCount > 0
        ? 'visible-counter visible-counter--filtered'
        : 'visible-counter';
  }

  function applyFiltersAndRender() {
    const totalValidCount = state.prioritizedRecords.length;
    const filteredRecords = getFilteredPrioritizedRecords();
    updateVisibleCounter(filteredRecords.length, totalValidCount);
    renderPrioritizedTable(filteredRecords, totalValidCount);
  }

  function escapeCSVCell(value) {
    const str = String(value !== undefined && value !== null ? value : '');
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function slugifySegment(text) {
    return String(text)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function buildExportFilename(filters) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const parts = ['cola_priorizada'];
    if (filters.zone) {
      parts.push(slugifySegment(filters.zone));
    }
    if (filters.sla) {
      parts.push(slugifySegment(filters.sla));
    }
    parts.push(yyyy + '-' + mm + '-' + dd);
    return parts.join('_') + '.csv';
  }

  function createBadge(text, variant) {
    const span = document.createElement('span');
    span.className = 'badge badge--' + variant;
    span.textContent = text;
    return span;
  }

  function getSLABadgeVariant(estadoSLA) {
    if (estadoSLA === 'Vencido') return 'danger';
    if (estadoSLA === 'En Riesgo') return 'warning';
    return 'success';
  }

  function getCriticalityBadgeVariant(criticidad) {
    if (criticidad === 'Alta') return 'danger';
    if (criticidad === 'Media') return 'warning';
    return 'success';
  }

  function createCell(text, className) {
    const td = document.createElement('td');
    if (className) {
      td.className = className;
    }
    td.textContent = text;
    return td;
  }

  function renderEmptyRow(tbody, colspan, message) {
    tbody.textContent = '';
    const tr = document.createElement('tr');
    tr.className = 'empty-row';
    const td = document.createElement('td');
    td.colSpan = colspan;
    td.textContent = message;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  function renderPrioritizedTable(visibleRecords, totalValidCount) {
    const totalCount = typeof totalValidCount === 'number' ? totalValidCount : visibleRecords.length;
    dom.validCountBadge.textContent =
      totalCount + (totalCount === 1 ? ' válida' : ' válidas');

    if (visibleRecords.length === 0) {
      let emptyMessage =
        'Aún no se ha ejecutado la priorización. Cargue solicitudes y pulse "Priorizar Cola del Día".';
      if (state.hasProcessedOnce && totalCount === 0) {
        emptyMessage =
          'No hubo solicitudes válidas en el lote procesado. Revise la tabla de "Solicitudes Inválidas / Observadas".';
      } else if (state.hasProcessedOnce && totalCount > 0) {
        emptyMessage =
          'Ninguna solicitud priorizada coincide con los filtros de despacho seleccionados.';
      }
      renderEmptyRow(dom.prioritizedTbody, 8, emptyMessage);
      return;
    }

    dom.prioritizedTbody.textContent = '';
    const fragment = document.createDocumentFragment();

    visibleRecords.forEach(function (item) {
      const tr = document.createElement('tr');

      // # Prioridad
      const tdRank = document.createElement('td');
      tdRank.className = 'col-center';
      const rankPill = document.createElement('span');
      rankPill.className = 'priority-rank';
      rankPill.textContent = String(item.prioridad);
      tdRank.appendChild(rankPill);
      tr.appendChild(tdRank);

      // ID Ticket
      const tdTicket = document.createElement('td');
      const ticketSpan = document.createElement('span');
      ticketSpan.className = 'ticket-code';
      ticketSpan.textContent = item.id_ticket;
      tdTicket.appendChild(ticketSpan);
      tr.appendChild(tdTicket);

      // Cliente y Sistema
      tr.appendChild(createCell(item.cliente));
      tr.appendChild(createCell(item.sistema));

      // Criticidad (semáforo)
      const tdCrit = document.createElement('td');
      tdCrit.appendChild(createBadge(item.criticidad, getCriticalityBadgeVariant(item.criticidad)));
      tr.appendChild(tdCrit);

      // Horas restantes SLA
      const hoursClass =
        item.estado_sla === 'Vencido'
          ? 'col-right hours-cell hours-cell--negative'
          : item.estado_sla === 'En Riesgo'
          ? 'col-right hours-cell hours-cell--risk'
          : 'col-right hours-cell hours-cell--ok';
      tr.appendChild(createCell(formatHours(item.horas_restantes_sla), hoursClass));

      // Estado SLA (semáforo)
      const tdSla = document.createElement('td');
      tdSla.appendChild(createBadge(item.estado_sla, getSLABadgeVariant(item.estado_sla)));
      tr.appendChild(tdSla);

      // Zona
      tr.appendChild(createCell(item.zona, 'col-nowrap'));

      fragment.appendChild(tr);
    });

    dom.prioritizedTbody.appendChild(fragment);
  }

  function createInvalidValueCell(value, className) {
    const td = document.createElement('td');
    if (className) {
      td.className = className;
    }
    if (value === '') {
      const emptyTag = document.createElement('span');
      emptyTag.className = 'cell-missing';
      emptyTag.textContent = '(vacío)';
      td.appendChild(emptyTag);
    } else {
      td.textContent = value;
    }
    return td;
  }

  function renderInvalidTable(invalidRecords) {
    dom.invalidCountBadge.textContent =
      invalidRecords.length + (invalidRecords.length === 1 ? ' observada' : ' observadas');
    dom.invalidCountBadge.className =
      invalidRecords.length > 0 ? 'count-badge count-badge--alert' : 'count-badge count-badge--warning';

    if (invalidRecords.length === 0) {
      renderEmptyRow(
        dom.invalidTbody,
        8,
        state.hasProcessedOnce
          ? 'Excelente: todas las solicitudes del lote superaron las reglas de validación.'
          : 'Sin solicitudes observadas. Cuando existan errores de validación, se detallarán aquí con su fila original.'
      );
      return;
    }

    dom.invalidTbody.textContent = '';
    const fragment = document.createDocumentFragment();

    invalidRecords.forEach(function (item) {
      const tr = document.createElement('tr');

      tr.appendChild(createCell(item.rowLabel, 'col-center col-nowrap'));
      tr.appendChild(createInvalidValueCell(item.id_ticket, 'ticket-code'));
      tr.appendChild(createInvalidValueCell(item.cliente));
      tr.appendChild(createInvalidValueCell(item.sistema));
      tr.appendChild(createInvalidValueCell(item.criticidad));
      tr.appendChild(createInvalidValueCell(item.horas_restantes_sla, 'col-right col-nowrap'));
      tr.appendChild(createInvalidValueCell(item.zona, 'col-nowrap'));

      const tdReason = document.createElement('td');
      const reasonSpan = document.createElement('span');
      reasonSpan.className = 'reason-text';
      reasonSpan.textContent = item.reason;
      tdReason.appendChild(reasonSpan);
      tr.appendChild(tdReason);

      fragment.appendChild(tr);
    });

    dom.invalidTbody.appendChild(fragment);
  }

  function resetResultsView() {
    updateKPIs({ total: 0, vencidas: 0, riesgo: 0, plazo: 0, invalidas: 0 });
    updateVisibleCounter(0, 0);
    renderPrioritizedTable([], 0);
    renderInvalidTable([]);
  }

  /* ========================================================================
     4. Manejadores de Eventos
     ======================================================================== */

  function handleLoadSample() {
    const parsed = parseCSVToRecords(SAMPLE_CSV_TEXT);
    if (!parsed.ok) {
      showAlert('error', 'No se pudo cargar el lote de ejemplo', parsed.error);
      return;
    }

    state.rawRecords = parsed.records;
    state.sourceLabel = 'Lote de ejemplo';
    state.hasUnprocessedChanges = true;
    dom.csvFileInput.value = '';

    updateBatchIndicator();
    showAlert(
      'info',
      'Datos de ejemplo cargados',
      'Se cargaron 15 solicitudes (12 válidas y 3 con observaciones intencionales). Pulse "Priorizar Cola del Día" para ver el orden de atención.'
    );
  }

  function handleCSVUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }

    if (file.size === 0) {
      dom.csvFileInput.value = '';
      showAlert(
        'error',
        'Archivo CSV vacío',
        'El archivo "' + file.name + '" no contiene datos. Seleccione un CSV con cabecera y solicitudes.'
      );
      return;
    }

    const reader = new FileReader();

    reader.onload = function (loadEvent) {
      const content = typeof loadEvent.target.result === 'string' ? loadEvent.target.result : '';
      const parsed = parseCSVToRecords(content);

      if (!parsed.ok) {
        dom.csvFileInput.value = '';
        showAlert('error', 'Error al leer el archivo CSV', parsed.error);
        return;
      }

      state.rawRecords = parsed.records;
      state.sourceLabel = 'Archivo: ' + file.name;
      state.hasUnprocessedChanges = true;
      dom.csvFileInput.value = '';

      updateBatchIndicator();
      showAlert(
        'info',
        'Archivo CSV cargado correctamente',
        'Se importaron ' +
          parsed.records.length +
          ' solicitudes desde "' +
          file.name +
          '". Pulse "Priorizar Cola del Día" para procesarlas.'
      );
    };

    reader.onerror = function () {
      dom.csvFileInput.value = '';
      showAlert(
        'error',
        'No se pudo leer el archivo',
        'Ocurrió un problema al abrir "' + file.name + '". Verifique que el archivo esté accesible y en formato UTF-8.'
      );
    };

    reader.readAsText(file, 'UTF-8');
  }

  function handleManualSubmit(event) {
    event.preventDefault();

    const newRecord = {
      sourceRow: state.rawRecords.length + 1,
      origin: 'Manual',
      columnCountIssue: '',
      id_ticket: dom.inputTicket.value.trim(),
      cliente: dom.inputCliente.value.trim(),
      sistema: dom.inputSistema.value.trim(),
      criticidad: dom.inputCriticidad.value.trim(),
      horas_restantes_sla: dom.inputHoras.value.trim(),
      zona: dom.inputZona.value.trim()
    };

    const allEmpty =
      !newRecord.id_ticket &&
      !newRecord.cliente &&
      !newRecord.sistema &&
      !newRecord.criticidad &&
      !newRecord.horas_restantes_sla &&
      !newRecord.zona;

    if (allEmpty) {
      showAlert(
        'warning',
        'Formulario vacío',
        'Complete los campos de la solicitud manual antes de agregarla al lote.'
      );
      dom.inputTicket.focus();
      return;
    }

    state.rawRecords.push(newRecord);
    if (!state.sourceLabel) {
      state.sourceLabel = 'Ingreso manual';
    } else if (state.sourceLabel.indexOf('manual') === -1) {
      state.sourceLabel += ' + manual';
    }
    state.hasUnprocessedChanges = true;

    dom.manualForm.reset();
    updateBatchIndicator();

    const labelTicket = newRecord.id_ticket || 'sin ID';
    showAlert(
      'info',
      'Solicitud agregada al lote',
      'Se añadió la solicitud (' +
        labelTicket +
        ') al lote actual. Total cargado: ' +
        state.rawRecords.length +
        '. Pulse "Priorizar Cola del Día" para actualizar la cola.'
    );
  }

  function handlePrioritize() {
    if (state.rawRecords.length === 0) {
      showAlert(
        'error',
        'No hay solicitudes cargadas para priorizar',
        'Cargue primero un lote usando "Cargar datos de ejemplo", subiendo un archivo CSV válido o agregando una solicitud manual.'
      );
      return;
    }

    const result = validateAndClassifyBatch(state.rawRecords);

    let vencidas = 0;
    let riesgo = 0;
    let plazo = 0;

    result.valid.forEach(function (item) {
      if (item.estado_sla === 'Vencido') {
        vencidas += 1;
      } else if (item.estado_sla === 'En Riesgo') {
        riesgo += 1;
      } else {
        plazo += 1;
      }
    });

    state.prioritizedRecords = result.valid;
    state.hasProcessedOnce = true;
    state.hasUnprocessedChanges = false;

    updateKPIs({
      total: result.total,
      vencidas: vencidas,
      riesgo: riesgo,
      plazo: plazo,
      invalidas: result.invalid.length
    });

    applyFiltersAndRender();
    renderInvalidTable(result.invalid);
    updateBatchIndicator();

    if (result.invalid.length > 0 && result.valid.length === 0) {
      showAlert(
        'warning',
        'Todas las solicitudes fueron observadas',
        'Se procesaron ' +
          result.total +
          ' solicitudes y todas presentaron errores de validación. Revise los motivos en la tabla inferior.'
      );
    } else if (result.invalid.length > 0) {
      showAlert(
        'success',
        'Cola priorizada con observaciones aisladas',
        'Se priorizaron ' +
          result.valid.length +
          ' solicitudes válidas (' +
          vencidas +
          ' vencidas, ' +
          riesgo +
          ' en riesgo, ' +
          plazo +
          ' en plazo) y se aislaron ' +
          result.invalid.length +
          ' con observaciones en la tabla inferior.'
      );
    } else {
      showAlert(
        'success',
        'Cola del día priorizada correctamente',
        'Se priorizaron ' +
          result.valid.length +
          ' solicitudes válidas sin observaciones (' +
          vencidas +
          ' vencidas, ' +
          riesgo +
          ' en riesgo, ' +
          plazo +
          ' en plazo).'
      );
    }
  }

  function handleExportCSV() {
    if (state.prioritizedRecords.length === 0) {
      showAlert(
        'warning',
        'No hay cola priorizada para exportar',
        'Cargue solicitudes válidas y pulse "Priorizar Cola del Día" antes de exportar el archivo CSV.'
      );
      return;
    }

    const recordsToExport = getFilteredPrioritizedRecords();
    if (recordsToExport.length === 0) {
      showAlert(
        'warning',
        'Sin registros visibles para exportar',
        'Los filtros activos no devuelven solicitudes válidas. Ajuste "Zona" o "Estado SLA" para exportar.'
      );
      return;
    }

    const headers = [
      '# Prioridad',
      'id_ticket',
      'cliente',
      'sistema',
      'criticidad',
      'horas_restantes_sla',
      'Estado SLA',
      'zona'
    ];

    const lines = [headers.map(escapeCSVCell).join(',')];
    recordsToExport.forEach(function (item) {
      const row = [
        item.prioridad,
        item.id_ticket,
        item.cliente,
        item.sistema,
        item.criticidad,
        formatHoursNumeric(item.horas_restantes_sla),
        item.estado_sla,
        item.zona
      ];
      lines.push(row.map(escapeCSVCell).join(','));
    });

    // UTF-8 con BOM para correcta visualización de tildes en Excel y editores UTF-8
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const filters = getActiveFilters();
    const filename = buildExportFilename(filters);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);

    const filterNote =
      filters.zone || filters.sla
        ? ' (respetando el filtro activo)'
        : '';
    showAlert(
      'success',
      'Exportación CSV completada',
      'Se descargó "' +
        filename +
        '" en UTF-8 con ' +
        recordsToExport.length +
        (recordsToExport.length === 1 ? ' solicitud priorizada' : ' solicitudes priorizadas') +
        filterNote +
        '.'
    );
  }

  function handleClearAll() {
    state.rawRecords = [];
    state.prioritizedRecords = [];
    state.sourceLabel = '';
    state.hasUnprocessedChanges = false;
    state.hasProcessedOnce = false;

    dom.csvFileInput.value = '';
    dom.manualForm.reset();
    dom.filterZone.value = '';
    dom.filterSLA.value = '';

    hideAlert();
    updateBatchIndicator();
    resetResultsView();
  }

  /* ========================================================================
     5. Inicialización
     ======================================================================== */

  function init() {
    dom.btnLoadSample.addEventListener('click', handleLoadSample);
    dom.csvFileInput.addEventListener('change', handleCSVUpload);
    dom.manualForm.addEventListener('submit', handleManualSubmit);
    dom.btnPrioritize.addEventListener('click', handlePrioritize);
    dom.btnClearAll.addEventListener('click', handleClearAll);
    dom.btnCloseAlert.addEventListener('click', hideAlert);
    dom.filterZone.addEventListener('change', applyFiltersAndRender);
    dom.filterSLA.addEventListener('change', applyFiltersAndRender);
    dom.btnExportCSV.addEventListener('click', handleExportCSV);

    updateBatchIndicator();
    resetResultsView();
  }

  init();
})();
