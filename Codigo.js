// Este archivo refleja el contenido del archivo Codigo.gs del proyecto en AppsScript.
/**
 * Sistema de gestión de citas psicológicas (Apps Script Standalone)
 * Spreadsheet: 10zsux1vbTaZ3zUVLw7c_rJIU4FfL9HBh4kOWzaeoOqo
 * Hoja: Reservas
 */

const CONFIG = {
  SPREADSHEET_ID: '10zsux1vbTaZ3zUVLw7c_rJIU4FfL9HBh4kOWzaeoOqo',
  SHEET_NAME: 'Reservas',
  TIMEZONE: Session.getScriptTimeZone() || 'America/Lima'
};

// Índices de columnas (1-based)
const COLS = {
  ID: 1,
  CREADO: 2,
  FECHA: 3,
  HORA: 4,
  RESERVADO_POR: 5,
  CORREO: 6,
  TELEFONO: 7,
  EDAD: 8,
  INSTITUTO: 9,
  CICLO: 10,
  CARRERA: 11,
  MOTIVO: 12,
  CONVIVE: 13,
  NUM_SESION: 14,
  ESTADO: 15,
  PROBLEMA: 16,
  PROFUNDIDAD: 17,
  IMPACTO: 18,
  TIPO_DIFICULTAD: 19,
  NIVEL_COMPROMISO: 20,
  OBSERVACIONES: 21
};

/**
 * Entry point del WebApp.
 * Sirve Index.html como SPA.
 */
function doGet(e) {
  // Soporte opcional para consumir API por URL (frontend separado)
  if (e && e.parameter && e.parameter.action) {
    return handleApiRequest_(e);
  }

  const template = createTemplateFromAvailableFile_(['Index', 'index']);
  return template
    .evaluate()
    .setTitle('Panel de Gestión de Citas - Psicología')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Endpoint API para frontend externo.
 * Recibe action + payload (JSON array de argumentos).
 */
function doPost(e) {
  return handleApiRequest_(e);
}

/**
 * Permite usar Index.html o index.html sin romper el despliegue.
 */
function createTemplateFromAvailableFile_(candidates) {
  for (let i = 0; i < candidates.length; i += 1) {
    try {
      return HtmlService.createTemplateFromFile(candidates[i]);
    } catch (e) {
      // Intencional: probar siguiente candidato
    }
  }
  throw new Error('No se encontró archivo de entrada HTML (Index/index).');
}

/**
 * Helper para incluir parciales (scripts/estilos) dentro de Index.html.
 * Uso en HTML: <?!= include('main'); ?>
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Router de acciones para API JSON.
 */
function handleApiRequest_(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || '';
    const payloadRaw = (e && e.parameter && e.parameter.payload) || '[]';
    const args = parsePayload_(payloadRaw);

    let result;
    switch (action) {
      case 'getCitas':
        result = getCitas();
        break;
      case 'getKpis':
        result = getKpis();
        break;
      case 'updateCita':
        result = updateCita(args[0], args[1]);
        break;
      case 'sendReminder':
        result = sendReminder(args[0], args[1], args[2]);
        break;
      default:
        throw new Error('Acción no soportada: ' + action);
    }

    return jsonOutput_({ ok: true, result: result });
  } catch (error) {
    console.error('API error:', error);
    return jsonOutput_({ ok: false, error: error.message || 'Error interno del servidor' });
  }
}

function parsePayload_(payloadRaw) {
  try {
    const parsed = JSON.parse(payloadRaw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Obtiene la hoja de trabajo.
 */
function getSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) throw new Error('No se encontró la hoja "Reservas".');
  return sh;
}

/**
 * Convierte una fila del sheet (A:U) a objeto JSON.
 */
function rowToCita_(row) {
  const fecha = row[COLS.FECHA - 1] instanceof Date
    ? Utilities.formatDate(row[COLS.FECHA - 1], CONFIG.TIMEZONE, 'yyyy-MM-dd')
    : String(row[COLS.FECHA - 1] || '');

  const creado = row[COLS.CREADO - 1] instanceof Date
    ? Utilities.formatDate(row[COLS.CREADO - 1], CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm')
    : String(row[COLS.CREADO - 1] || '');

  return {
    id: String(row[COLS.ID - 1] || '').trim(),
    creado,
    fecha,
    hora: String(row[COLS.HORA - 1] || ''),
    reservadoPor: String(row[COLS.RESERVADO_POR - 1] || ''),
    correo: String(row[COLS.CORREO - 1] || '').trim(),
    telefono: String(row[COLS.TELEFONO - 1] || ''),
    edad: String(row[COLS.EDAD - 1] || ''),
    instituto: String(row[COLS.INSTITUTO - 1] || ''),
    ciclo: String(row[COLS.CICLO - 1] || ''),
    carrera: String(row[COLS.CARRERA - 1] || ''),
    motivoConsulta: String(row[COLS.MOTIVO - 1] || ''),
    conviveCon: String(row[COLS.CONVIVE - 1] || ''),

    // Datos de gestión
    numeroSesion: String(row[COLS.NUM_SESION - 1] || ''),
    estado: String(row[COLS.ESTADO - 1] || 'Programada'),
    problemaHallado: String(row[COLS.PROBLEMA - 1] || ''),
    profundidadProblema: String(row[COLS.PROFUNDIDAD - 1] || ''),
    impactoExitoProfesional: String(row[COLS.IMPACTO - 1] || ''),
    tipoDificultad: String(row[COLS.TIPO_DIFICULTAD - 1] || ''),
    nivelCompromiso: String(row[COLS.NIVEL_COMPROMISO - 1] || ''),
    observaciones: String(row[COLS.OBSERVACIONES - 1] || '')
  };
}

/**
 * Retorna todas las citas (sin cabecera) como array JSON.
 */
function getCitas() {
  try {
    const sh = getSheet_();
    const lastRow = sh.getLastRow();
    const lastCol = COLS.OBSERVACIONES;

    if (lastRow < 2) return [];

    const values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();

    return values
      .map(rowToCita_)
      .filter(cita => cita.id);
  } catch (error) {
    console.error('Error en getCitas:', error);
    throw new Error('No se pudieron obtener las citas.');
  }
}

/**
 * Actualiza una cita por ID (columna A).
 * @param {string} id - ID único de la cita.
 * @param {Object} data - Campos a actualizar.
 */
function updateCita(id, data) {
  try {
    if (!id) throw new Error('El ID de la cita es obligatorio.');
    if (!data || typeof data !== 'object') throw new Error('Los datos enviados no son válidos.');

    const sh = getSheet_();
    const idValues = sh.getRange(2, COLS.ID, Math.max(sh.getLastRow() - 1, 0), 1).getValues().flat();
    const idx = idValues.findIndex(v => String(v).trim() === String(id).trim());

    if (idx === -1) throw new Error('No se encontró una cita con el ID proporcionado.');

    const rowNumber = idx + 2;

    // Mapeo frontend -> columna
    const updateMap = {
      reservadoPor: COLS.RESERVADO_POR,
      correo: COLS.CORREO,
      telefono: COLS.TELEFONO,
      edad: COLS.EDAD,
      ciclo: COLS.CICLO,
      carrera: COLS.CARRERA,
      motivoConsulta: COLS.MOTIVO,
      conviveCon: COLS.CONVIVE,

      numeroSesion: COLS.NUM_SESION,
      estado: COLS.ESTADO,
      problemaHallado: COLS.PROBLEMA,
      profundidadProblema: COLS.PROFUNDIDAD,
      impactoExitoProfesional: COLS.IMPACTO,
      tipoDificultad: COLS.TIPO_DIFICULTAD,
      nivelCompromiso: COLS.NIVEL_COMPROMISO,
      observaciones: COLS.OBSERVACIONES
    };

    Object.keys(updateMap).forEach(key => {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        sh.getRange(rowNumber, updateMap[key]).setValue(data[key] == null ? '' : data[key]);
      }
    });

    // Retornar registro actualizado para refrescar UI puntual
    const updatedRow = sh.getRange(rowNumber, 1, 1, COLS.OBSERVACIONES).getValues()[0];
    return {
      ok: true,
      message: 'Cita actualizada correctamente.',
      cita: rowToCita_(updatedRow)
    };
  } catch (error) {
    console.error('Error en updateCita:', error);
    throw new Error(error.message || 'No se pudo actualizar la cita.');
  }
}

/**
 * Envía recordatorio por correo al estudiante.
 * @param {string} correo
 * @param {string} mensaje
 * @param {string} meetLink
 */
function sendReminder(correo, mensaje, meetLink) {
  try {
    if (!correo) throw new Error('El correo del destinatario es obligatorio.');

    const subject = 'Recordatorio de cita psicológica';
    const safeMensaje = (mensaje || 'Hola, te recordamos tu cita psicológica programada.').trim();
    const safeMeetLink = (meetLink || '').trim();

    const bodyPlain = [
      safeMensaje,
      safeMeetLink ? '\n\nEnlace Google Meet:\n' + safeMeetLink : '',
      '\n\nSaludos cordiales,\nÁrea de Psicología'
    ].join('');

    const bodyHtml = `
      <div style="font-family: Arial, sans-serif; color:#111827; line-height:1.5;">
        <p>${escapeHtml_(safeMensaje).replace(/\n/g, '<br>')}</p>
        ${safeMeetLink ? `<p><strong>Enlace Google Meet:</strong><br><a href="${escapeHtml_(safeMeetLink)}" target="_blank">${escapeHtml_(safeMeetLink)}</a></p>` : ''}
        <p>Saludos cordiales,<br>Área de Psicología</p>
      </div>
    `;

    MailApp.sendEmail({
      to: correo,
      subject,
      body: bodyPlain,
      htmlBody: bodyHtml
    });

    return { ok: true, message: 'Recordatorio enviado correctamente.' };
  } catch (error) {
    console.error('Error en sendReminder:', error);
    throw new Error(error.message || 'No se pudo enviar el recordatorio.');
  }
}

/**
 * KPIs para tarjetas del dashboard.
 */
function getKpis() {
  try {
    const citas = getCitas();

    const kpis = {
      totalCitas: citas.length,
      realizadas: 0,
      noAsistio: 0,
      canceladas: 0,
      programadas: 0
    };

    citas.forEach(cita => {
      const estado = (cita.estado || '').toLowerCase().trim();
      if (estado === 'realizada') kpis.realizadas += 1;
      else if (estado === 'no asistió' || estado === 'no asistio') kpis.noAsistio += 1;
      else if (estado === 'cancelada') kpis.canceladas += 1;
      else kpis.programadas += 1;
    });

    return kpis;
  } catch (error) {
    console.error('Error en getKpis:', error);
    throw new Error('No se pudieron calcular los KPIs.');
  }
}

/**
 * Escape básico HTML para evitar inyección en correos HTML.
 */
function escapeHtml_(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
