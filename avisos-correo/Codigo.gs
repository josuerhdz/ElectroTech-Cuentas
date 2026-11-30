/**
 * Avisos por correo de ElectroTech Cuentas.
 * Cada 5 minutos: 1) manda a los clientes las notas y garantías que pediste
 * desde el programa, y 2) si hubo cambios, manda un resumen a los dos socios.
 * Paso único: ejecuta la función «instalar» y acepta los permisos.
 */
const PROYECTO = 'electrotech-gdl';
const CORREOS = ['TU-CORREO@gmail.com', 'CORREO-DE-TU-SOCIO@gmail.com']; // ← pon aquí sus correos
const PAGINA = 'https://josuerhdz.github.io/ElectroTech-Cuentas/';
const ZONA = 'America/Mexico_City';
const MINUTOS = 5; // cada cuánto revisa (5, 10, 15 o 30)
const NOMBRE = 'ElectroTech Guadalajara';

function instalar() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('revisarActividad').timeBased().everyMinutes(MINUTOS).create();
  PropertiesService.getScriptProperties().setProperty('ultimo', String(Date.now()));
  leerActividad_(0); // prueba la conexión con Firebase
  MailApp.sendEmail({
    to: CORREOS.join(','),
    subject: 'ElectroTech: avisos por correo activados',
    name: NOMBRE,
    htmlBody: 'Desde ahora recibirán aquí un resumen cuando alguien venda, agregue, elimine o cambie algo en <a href="' + PAGINA + '">las cuentas</a>.'
  });
}

function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}

function revisarActividad() {
  try { procesarCorreos(); } catch (e) { console.error(e); }
  const props = PropertiesService.getScriptProperties();
  const ultimo = Number(props.getProperty('ultimo') || Date.now());
  const items = leerActividad_(ultimo);
  if (!items.length) return;
  const ventas = items.filter(a => a.tipo === 'venta').length;
  const asunto = 'ElectroTech: ' + (ventas ? ventas + (ventas > 1 ? ' ventas' : ' venta') + ' · ' : '') +
    items.length + (items.length > 1 ? ' cambios' : ' cambio');
  const ICON = {venta: '💰', nuevo: '➕', eliminado: '🗑️', gasto: '🧾', precio: '🏷️', cambio: '✏️'};
  const filas = items.map(a =>
    '<tr><td style="padding:8px 6px;font-size:18px;vertical-align:top">' + (ICON[a.tipo] || '✏️') + '</td>' +
    '<td style="padding:8px 6px;border-bottom:1px solid #e5e9f0"><div style="font-size:15px;color:#0b1220">' + esc_(a.txt) + '</div>' +
    '<div style="font-size:12px;color:#6b7a90">' + Utilities.formatDate(new Date(a.t), ZONA, "d MMM · h:mm a") + ' · ' + esc_((a.u || '').split('@')[0]) + '</div></td></tr>'
  ).join('');
  MailApp.sendEmail({
    to: CORREOS.join(','),
    subject: asunto,
    htmlBody: '<div style="font-family:Arial,sans-serif;max-width:560px">' +
      '<h2 style="color:#0b1a33;margin:0 0 12px">Movimientos en las cuentas</h2>' +
      '<table style="border-collapse:collapse;width:100%">' + filas + '</table>' +
      '<p><a href="' + PAGINA + '" style="display:inline-block;background:#2f7cf6;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Abrir las cuentas</a></p></div>'
  });
  props.setProperty('ultimo', String(items[items.length - 1].t));
}

function procesarCorreos() {
  const base = 'https://firestore.googleapis.com/v1/';
  const consulta = {structuredQuery: {
    from: [{collectionId: 'correos'}],
    where: {fieldFilter: {field: {fieldPath: 'estado'}, op: 'EQUAL', value: {stringValue: 'pendiente'}}},
    limit: 20
  }};
  const docs = firestore_('documents:runQuery', 'post', consulta).filter(x => x.document).map(x => x.document);
  docs.forEach(d => {
    const f = d.fields || {}, v = k => f[k] ? (f[k].stringValue || '') : '';
    let estado = 'enviado';
    try {
      MailApp.sendEmail({to: v('para'), subject: v('asunto'), htmlBody: v('html'), name: NOMBRE, replyTo: CORREOS[0]});
    } catch (e) { estado = 'error: ' + String(e.message || e).slice(0, 200); }
    UrlFetchApp.fetch(base + d.name + '?updateMask.fieldPaths=estado&updateMask.fieldPaths=enviado', {
      method: 'patch', contentType: 'application/json', muteHttpExceptions: true,
      headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROYECTO},
      payload: JSON.stringify({fields: {estado: {stringValue: estado}, enviado: {integerValue: String(Date.now())}}})
    });
  });
}

function firestore_(ruta, metodo, cuerpo) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROYECTO + '/databases/(default)/' + ruta;
  const r = UrlFetchApp.fetch(url, {
    method: metodo, contentType: 'application/json', payload: cuerpo ? JSON.stringify(cuerpo) : undefined,
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROYECTO}, muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) throw new Error('Firebase respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}

function leerActividad_(desde) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROYECTO + '/databases/(default)/documents:runQuery';
  const consulta = {structuredQuery: {
    from: [{collectionId: 'actividad'}],
    where: {fieldFilter: {field: {fieldPath: 't'}, op: 'GREATER_THAN', value: {integerValue: String(Math.floor(desde))}}},
    orderBy: [{field: {fieldPath: 't'}, direction: 'ASCENDING'}],
    limit: 100
  }};
  const r = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(consulta),
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROYECTO}, muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) throw new Error('Firebase respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText()).filter(x => x.document).map(x => {
    const f = x.document.fields || {};
    const v = k => f[k] ? (f[k].stringValue ?? f[k].integerValue ?? f[k].doubleValue ?? '') : '';
    return {t: Number(v('t')), u: v('u'), tipo: v('tipo'), txt: v('txt')};
  });
}

function esc_(s) {
  return String(s || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
}
