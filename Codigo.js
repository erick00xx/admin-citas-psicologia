// Este archivo refleja el contenido del archivo Codigo.gs del proyecto en AppsScript.
/**
 * Sistema de gestión de citas psicológicas (Apps Script Standalone)
 * Spreadsheet: 10zsux1vbTaZ3zUVLw7c_rJIU4FfL9HBh4kOWzaeoOqo
 * Hoja: Reservas
 */

const CONFIG = {
  SPREADSHEET_ID: '10zsux1vbTaZ3zUVLw7c_rJIU4FfL9HBh4kOWzaeoOqo',
  SHEET_NAME: 'Reservas',
  USERS_SHEET_NAME: 'Usuarios',
  LOG_SHEET_NAME: 'Logs',
  TIMEZONE: Session.getScriptTimeZone() || 'America/Lima',
  N8N_WEBHOOK_URL: 'https://n8n.balticec.com/webhook/9645d540-66a4-44e2-ab77-d70e059b51fd'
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
      case 'validateLogin':
        result = validateLogin(args[0], args[1]);
        break;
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

function getUsersSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const sh = ss.getSheetByName(CONFIG.USERS_SHEET_NAME);
  if (!sh) throw new Error('No se encontró la hoja "Usuarios".');
  return sh;
}

/**
 * Valida usuario y contraseña contra la hoja "Usuarios".
 */
function validateLogin(usuario, contrasena) {
  try {
    const user = String(usuario || '').trim();
    const pass = String(contrasena || '').trim();
    if (!user || !pass) throw new Error('Ingresa usuario y contraseña.');

    const sh = getUsersSheet_();
    const lastRow = sh.getLastRow();
    if (lastRow < 2) throw new Error('No hay usuarios registrados en la hoja Usuarios.');

    const values = sh.getRange(2, 1, lastRow - 1, 2).getValues();
    const isValid = values.some(row => {
      const rowUser = String(row[0] || '').trim();
      const rowPass = String(row[1] || '').trim();
      return rowUser === user && rowPass === pass;
    });

    if (!isValid) throw new Error('Credenciales inválidas.');

    return {
      ok: true,
      user: user,
      message: 'Login correcto.'
    };
  } catch (error) {
    console.error('Error en validateLogin:', error);
    throw new Error(error.message || 'No se pudo validar el acceso.');
  }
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
 * Envía recordatorio a n8n y, si falla, usa fallback por correo.
 * Soporta formato nuevo (objeto params) y formato legacy (correo, mensaje, meetLink).
 */
function sendReminder(reminderOrCorreo, mensaje, meetLink) {
  try {
    const params = buildReminderParams_(reminderOrCorreo, mensaje, meetLink);
    if (!params.correo) throw new Error('El correo del destinatario es obligatorio.');

    try {
      const n8nResponse = sendToN8n(params);
      logReminderEvent_({
        action: 'sendReminder',
        status: 'success',
        channel: 'n8n',
        params: params,
        message: 'Recordatorio enviado a n8n correctamente.',
        details: JSON.stringify(n8nResponse)
      });

      return {
        ok: true,
        channel: 'n8n',
        message: 'Recordatorio enviado a n8n correctamente.',
        n8n: n8nResponse
      };
    } catch (n8nError) {
      console.error('Falló envío a n8n, usando fallback por correo:', n8nError);
      sendReminderByEmail_(params);

      logReminderEvent_({
        action: 'sendReminder',
        status: 'success',
        channel: 'email-fallback',
        params: params,
        message: 'n8n no disponible. Se envió recordatorio por correo.',
        error: n8nError.message || String(n8nError)
      });

      return {
        ok: true,
        channel: 'email-fallback',
        message: 'n8n no disponible. Se envió recordatorio por correo.',
        fallbackReason: n8nError.message || String(n8nError)
      };
    }
  } catch (error) {
    console.error('Error en sendReminder:', error);

    const safeParams = buildReminderParamsSafe_(reminderOrCorreo, mensaje, meetLink);
    logReminderEvent_({
      action: 'sendReminder',
      status: 'error',
      channel: 'none',
      params: safeParams,
      message: 'Error al procesar el envío de recordatorio.',
      error: error.message || String(error)
    });

    throw new Error(error.message || 'No se pudo enviar el recordatorio.');
  }
}

/**
 * Envía payload al webhook de n8n.
 */
function sendToN8n(params) {
  const payload = {
    estudiante: params.estudiante,
    correo: params.correo,
    mensaje: params.mensaje,
    meet: params.meet,
    fechaCita: params.fechaCita,
    horaCita: params.horaCita,
    instituto: params.instituto,
    fechaEnvio: params.fechaEnvio
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const response = UrlFetchApp.fetch(CONFIG.N8N_WEBHOOK_URL, options);
  const status = response.getResponseCode();
  const text = response.getContentText() || '';

  if (status < 200 || status >= 300) {
    throw new Error('Webhook n8n respondió con estado ' + status + '. ' + text);
  }

  return { success: true, message: 'Webhook enviado correctamente', status: status };
}

function sendReminderByEmail_(params) {
  const subject = 'Recordatorio de cita psicológica';
  const safeMensaje = (params.mensaje || 'Hola, te recordamos tu cita psicológica programada.').trim();
  const safeMeetLink = (params.meet || '').trim();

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
    to: params.correo,
    subject,
    body: bodyPlain,
    htmlBody: bodyHtml
  });
}

function buildReminderParams_(reminderOrCorreo, mensaje, meetLink) {
  // Formato nuevo: objeto con todos los datos del payload para n8n.
  if (reminderOrCorreo && typeof reminderOrCorreo === 'object' && !Array.isArray(reminderOrCorreo)) {
    return {
      estudiante: String(reminderOrCorreo.estudiante || '').trim(),
      correo: String(reminderOrCorreo.correo || '').trim(),
      mensaje: String(reminderOrCorreo.mensaje || 'Hola, te recordamos tu cita psicológica programada.').trim(),
      meet: String(reminderOrCorreo.meet || '').trim(),
      fechaCita: String(reminderOrCorreo.fechaCita || '').trim(),
      horaCita: String(reminderOrCorreo.horaCita || '').trim(),
      instituto: String(reminderOrCorreo.instituto || '').trim(),
      fechaEnvio: String(reminderOrCorreo.fechaEnvio || Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss')).trim()
    };
  }

  // Formato legacy: (correo, mensaje, meetLink)
  return {
    estudiante: '',
    correo: String(reminderOrCorreo || '').trim(),
    mensaje: String(mensaje || 'Hola, te recordamos tu cita psicológica programada.').trim(),
    meet: String(meetLink || '').trim(),
    fechaCita: '',
    horaCita: '',
    instituto: '',
    fechaEnvio: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss')
  };
}

function buildReminderParamsSafe_(reminderOrCorreo, mensaje, meetLink) {
  try {
    return buildReminderParams_(reminderOrCorreo, mensaje, meetLink);
  } catch (e) {
    return {
      estudiante: '',
      correo: '',
      mensaje: '',
      meet: '',
      fechaCita: '',
      horaCita: '',
      instituto: '',
      fechaEnvio: Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss')
    };
  }
}

function getLogSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sh = ss.getSheetByName(CONFIG.LOG_SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.LOG_SHEET_NAME);
  }

  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, 13).setValues([[
      'timestamp',
      'action',
      'status',
      'channel',
      'estudiante',
      'correo',
      'instituto',
      'fechaCita',
      'horaCita',
      'fechaEnvio',
      'message',
      'error',
      'details'
    ]]);
  }

  return sh;
}

function logReminderEvent_(entry) {
  try {
    const sh = getLogSheet_();
    const now = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const params = entry.params || {};

    sh.appendRow([
      now,
      entry.action || 'sendReminder',
      entry.status || 'info',
      entry.channel || '',
      params.estudiante || '',
      params.correo || '',
      params.instituto || '',
      params.fechaCita || '',
      params.horaCita || '',
      params.fechaEnvio || '',
      entry.message || '',
      entry.error || '',
      entry.details || ''
    ]);
  } catch (logError) {
    console.error('No se pudo escribir log en hoja Logs:', logError);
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
