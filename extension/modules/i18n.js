/**
 * i18n — port del objeto STRINGS de la webapp (app.js + config.html).
 *
 * Un único diccionario ES/EN compartido por popup, dashboard y config.
 * No usa chrome.i18n: el idioma se cambia a mano y se persiste en rhv_lang.
 *
 * Uso en una página:
 *   await initLang();
 *   document.querySelector('#algo').textContent = t('btnDashboard');
 */

import { get, set } from './storage.js';
import { STORAGE_KEYS } from './constants.js';

export const STRINGS = {
  es: {
    // ── Popup ──
    popupStatusOkTitle:   'Token guardado',
    popupStatusOkSub:     'Listo para ver tus eventos',
    popupStatusNoTitle:   'Sin token',
    popupStatusNoSub:     'La extensión todavía no tiene acceso',
    popupWowNeedsPermission: '⚠ Falta permiso para exportar a WoW',
    popupWowReconnect:    'Reconectar carpeta',
    popupHintNoToken:     'Visita raid-helper.xyz e inicia sesión con Discord para capturarlo automáticamente, o configúralo a mano.',
    popupHintOk:          'Abrí el dashboard para ver todos tus servidores en una sola tabla.',
    btnDashboard:         'Abrir Dashboard',
    btnConfig:            'Configurar',
    popupDiscord:         'Comunidad en Discord',

    // ── Dashboard ──
    recargar:             'Recargar',
    configuracion:        'Config',
    periodo:              'Período',
    servidor:             'Servidor',
    buscar:               'Buscar',
    fecha:                'Fecha',
    dias7:                'Próximos 7 días',
    dias14:               'Próximos 14 días',
    dias30:               'Próximos 30 días',
    diasTodos:            'Todos',
    todosServ:            'Todos los servidores',
    colInscrito:          'Inscrito',
    colFecha:             'Fecha',
    colHora:              'Hora',
    colServidor:          'Servidor',
    colRaid:              'Raid',
    colPartic:            '👥 Participantes',
    colRol:               'Rol',
    placeholderBuscar:    'título, servidor, líder...',
    placeholderFecha:     'dd/mm  o  dd/mm/aaaa',
    statusLoading:        '⏳ Consultando...',
    statusOk:             '✅ {n} evento(s)',
    statusFallidos:       ' | ⚠ sin resp: {f}',
    statusExpired:        '⚠ Token expirado',
    statusError:          '⚠ Error de red',
    loadLoading:          'Actualizando…',
    loadUpdating:         'Actualizando… {c}/{m} servidores',
    loadAutoEvery:        'Actualización automática cada {min} min',
    loadNextIn:           'Próximo refresh en {time}',
    loadFallidos:         '⚠ {f} servidor(es) sin respuesta; se reintenta solo',
    loadError:            '⚠ No se pudo actualizar; reintentá o esperá el próximo refresh',
    loadRetrying:         'Reintentando {f} servidor(es)…',
    loadHintFirst:        'La página se actualiza sola cada {min} min. Los servidores que tarden aparecerán en el próximo refresh.',
    loadRetryNow:         'Reintentar ahora',
    alarmBadge:           'Alarma {n} min',
    alarmBadgeTitleOn:    'Alarma activa: aviso {n} min antes · {c} raids en las que estás anotado',
    alarmBadgeTitleNone:  'Alarma activa: aviso {n} min antes · no estás anotado en raids próximas',
    alarmBadgeTitleNoKey: 'Alarma activa: aviso {n} min antes · agregá tu API key para saber en qué raids estás anotado',
    wowTitle:             'Exportar a WoW',
    wowHelp:              'Elegí una sola vez la carpeta del addon (…\\Interface\\AddOns\\RaidEventsViewer) y marcá «Dar siempre acceso» cuando Chrome lo pregunte. Mientras Chrome esté abierto, REV actualiza Data.lua cada 15 min aunque el dashboard esté cerrado; el addon lo lee al iniciar sesión o con /reload.',
    wowPick:              'Elegir carpeta',
    wowReconnect:         'Reconectar carpeta',
    wowChange:            'Cambiar carpeta',
    wowStateOff:          'Desactivado',
    wowNoFolder:          'Sin carpeta elegida',
    wowNeedsPermission:   '⚠ Falta permiso: reconectá la carpeta',
    wowNever:             'Todavía no se exportó',
    wowLast:              'Última exportación: {time} · {n} evento(s)',
    wowErrAllFailed:      '⚠ No se exportó: todos los servidores fallaron. Se conserva el archivo anterior.',
    wowErrFolderInvalid:  '⚠ La carpeta no está disponible o no es la del addon. Elegila otra vez.',
    wowErrWrite:          '⚠ No se pudo escribir Data.lua. Revisá la carpeta o reconectala.',
    wowErrPick:           '⚠ No se pudo usar esa carpeta. Chrome bloquea Escritorio, Documentos, Descargas y la raíz del usuario: elegí otra ruta.',
    wowRoster:            'Enviar roster / detalle',
    wowRosterScope:       'Roster de:',
    wowScopeMine:         'Solo mis raids (rápido)',
    wowScopeAll:          'Todas las raids',
    wowRosterHelp:        'El roster de solo tus raids suele ser rápido (1–5 raids). El de todas las raids necesita una petición de detalle por raid y puede tardar.',
    wowRosterWarn:        '⚠ Vas a pedir el detalle de todas las raids: puede tardar y consumir más llamadas a la API.',
    emptyFilter:          'Sin eventos para los filtros actuales',
    emptyExpired:         '⚠ Token expirado o inválido.\nPresiona Config → volvé a configurar el token.',
    inscritoLabel:        'Inscrito como:',
    detServidor:          'Servidor',
    detFecha:             'Fecha',
    detLider:             'Líder',
    detCanal:             'Canal',
    detRaidId:            'Raid ID',
    detDesc:              'Descripción',
    detSinDesc:           'Sin descripción',
    detSinAnotados:       'Sin anotados aún.',
    detTotal:             'Total anotados: {n}',
    detEsc:               'ESC o click fuera para cerrar',
    dayNames:             ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],

    // ── Config / wizard ──
    logoSub:              'Configuración inicial',
    logoSubSettings:      'Configuración',
    s0Title:              'Configuración',
    s0Desc:               '¿Qué querés modificar?',
    s0LabelToken:         'Actualizar Access Token',
    s0LabelApikey:        'Actualizar API Key',
    s0LabelLogout:        'Cerrar sesión',
    s0LabelBack:          '← Volver a la app',
    s1Title:              'Access Token',
    s1Desc:               'Tu sesión personal en raid-helper.xyz. Sin esto la app no puede funcionar.',
    tabAuto:              'Automático (recomendado)',
    tabManual:            'Manual',
    autoLead:             'La extensión lee el token sola cuando entrás a Raid Helper.',
    autoStep1:            'Abrí <code>https://raid-helper.xyz</code> e iniciá sesión con Discord.',
    autoStep2:            'Entrá al calendario de cualquier servidor.',
    autoStep3:            'Vas a ver la notificación <strong>Token capturado ✅</strong>.',
    autoStep4:            'Volvé a esta pestaña: se detecta solo.',
    btnRecheck:           '🔍 Ya lo capturé, verificar',
    autoNoToken:          'Todavía no hay token guardado. Abrí raid-helper.xyz, iniciá sesión y volvé a probar.',
    manualLead:           'Si la captura automática no funcionó, pegá el token a mano.',
    instr: [
      'Ve a <code>https://raid-helper.xyz</code> e inicia sesión con Discord.',
      'Abre el calendario de cualquier servidor.',
      'Presiona <code>F12</code> para abrir {devtools}.',
      'Ve a la pestaña <code>{network}</code> y filtra por <code>{fetch}</code>.',
      'Recarga la página con <code>F5</code>.',
      'Busca la llamada <code>events/</code> en la lista.',
      'Click → pestaña <code>{payload}</code>.',
      'Verás: <code>{"accessToken":"TU_TOKEN_AQUÍ"}</code>',
      'Copia solo el valor del accessToken (la cadena larga). Si pegás la línea completa, también se acepta.',
    ],
    instrNote:            'Los nombres de DevTools se muestran según el idioma de tu navegador.',
    tokenPlaceholder:     'Pega tu accessToken aquí...',
    btnVerificar:         'Verificar',
    btnCancelar:          'Cancelar',
    errVacio:             'El token no puede estar vacío.',
    errFormato:           'No pudimos encontrar el token en el texto pegado. Copiá solo la cadena larga (sin comillas ni llaves).',
    errInvalido:          'Token inválido o expirado. Verificá tus credenciales.',
    tokenCleaned:         '✅ Listo: se extrajo el token del texto pegado.',
    serversOk:            '{n} servidor(es) detectado(s):',
    s2Title:              'User API Key',
    s2Opt:                '(opcional)',
    s2Desc:               'Permite marcar con ✅ los eventos donde ya estás anotado. Si no la tenés, podés saltar este paso.',
    s2How:                'Obtenerla: en Discord → bot Raid Helper → DM → <code>/usersettings apikey show</code>',
    apikeyPlaceholder:    'Pega tu User API Key...',
    btnSaltar:            'Saltar',
    btnContinuar:         'Continuar',
    s3Title:              '¡Todo listo!',
    s3Desc:               'Tus credenciales quedan guardadas solo en este navegador.',
    btnEntrar:            'Entrar a la app →',
    premium:              '★ premium',

    // ── Alarma de raids ──
    s0LabelAlarm:         'Alarma de raids',
    alarmOffShort:        'desactivada',
    alarmTitle:           'Alarma de raids',
    alarmDesc:            'Elegí con cuánta anticipación querés que te avise antes de que empiece cada raid.',
    alarmLabel:           'Avisar',
    alarmOff:             'Desactivada',
    alarm15:              '15 minutos antes',
    alarm30:              '30 minutos antes',
    alarm60:              '60 minutos antes',
    alarmCustom:          'Personalizado…',
    alarmUnit:            'minutos antes',
    alarmHint:            'Se avisa una vez por raid. Si la raid cambia de horario, el aviso se reprograma. Funciona aunque el dashboard esté cerrado.',
    alarmErr:             'Ingresá un número de minutos entre 1 y 1440.',
    btnGuardar:           'Guardar',

    // ── Aviso del dashboard ──
    noticeApikeyTitle:    'La columna ✅ Inscrito está inactiva',
    noticeApikeyBody:     'Falta tu User API Key: sin ella no se puede saber en qué raids ya estás anotado.',
    noticeApikeyHelp:     'Cómo obtenerla',
    noticeClose:          'Ocultar aviso',

    // ── Info ──
    btnInfo:              'Info',
    infoVersionLabel:     'Versión',
    infoBadge:            'Herramienta no oficial · aún en desarrollo',
    infoTagline:          'Todos los eventos de Raid Helper de todos tus servidores de Discord, en una sola tabla.',
    infoPrivacyTitle:     'Tus datos se quedan en tu navegador',
    infoPrivacyBody:      'No se recopila absolutamente nada: sin servidores propios, sin analíticas, sin cuentas. El token y la API key viven solo en el almacenamiento local de este navegador.',
    infoPrivacyWipe:      'Para borrarlos: Config → Cerrar sesión, o desinstalá la extensión.',
    infoUsageTitle:       'Cómo se usa',
    infoUsage1:           'Entrá a raid-helper.xyz e iniciá sesión con Discord. El token se captura solo y aparece la notificación «Token capturado ✅».',
    infoUsage2:           'Abrí el dashboard desde el icono de la extensión para ver los eventos de todos tus servidores.',
    infoUsage3:           'Opcional: agregá tu User API Key para marcar con ✅ los raids donde ya estás anotado (Discord → bot Raid Helper → DM → /usersettings apikey show).',
    infoUsage4:           'Desde Config podés actualizar el token, la API key o cerrar sesión.',
    infoUsageTip:         'Si la captura automática no funciona, en Config → Manual está el paso a paso con DevTools.',
    infoPermsTitle:       'Permisos y por qué',
    infoPermStorage:      'storage — guarda el token, la API key, el idioma y la alarma en tu navegador.',
    infoPermNotif:        'notifications — avisa cuando captura el token y cuando se acerca una raid.',
    infoPermAlarms:       'alarms — programa el aviso X minutos antes de una raid, aunque el dashboard esté cerrado.',
    infoPermHost:         'raid-helper.xyz — lee tus eventos y captura el token del sitio.',
    infoPermNo:           'No accede a otras pestañas, ni a otros sitios, ni a tu historial.',
    infoContactTitle:     'Bugs y sugerencias',
    infoContactBody:      '¿Encontraste un bug o tenés una idea? Escribí directo a este correo:',
    infoContactCopy:      'Copiar correo',
    infoContactCopied:    '✅ Copiado',
    infoContactNote:      'No hay formulario ni servidor propio: el mensaje sale desde tu correo.',
    infoCommunityBody:    '¿Preferís el chat? Sumate a la comunidad de REV en Discord:',
    infoCommunityBtn:     'Unirse al Discord',
    infoCreditsTitle:     'Créditos y aviso',
    infoCreditsBody:      'Port de la webapp rhv-webapp de rebeatle. Usa la API no oficial de raid-helper.xyz, que puede cambiar sin aviso y dejar la app sin datos. Licencia GPL v3 con cláusula no comercial.',
    infoCreditsNoAffil:   'No está afiliada a Raid Helper ni a Discord.',
    infoFooter:           'Raid Events Viewer - REV · sin backend · todo queda en tu navegador.',
  },

  en: {
    // ── Popup ──
    popupStatusOkTitle:   'Token saved',
    popupStatusOkSub:     'Ready to show your events',
    popupStatusNoTitle:   'No token',
    popupStatusNoSub:     'The extension has no access yet',
    popupWowNeedsPermission: '⚠ Permission needed to export to WoW',
    popupWowReconnect:    'Reconnect folder',
    popupHintNoToken:     'Visit raid-helper.xyz and log in with Discord so it gets captured automatically, or set it up manually.',
    popupHintOk:          'Open the dashboard to see all your servers in one table.',
    btnDashboard:         'Open Dashboard',
    btnConfig:            'Settings',
    popupDiscord:         'Community Discord',

    // ── Dashboard ──
    recargar:             'Reload',
    configuracion:        'Config',
    periodo:              'Period',
    servidor:             'Server',
    buscar:               'Search',
    fecha:                'Date',
    dias7:                'Next 7 days',
    dias14:               'Next 14 days',
    dias30:               'Next 30 days',
    diasTodos:            'All',
    todosServ:            'All servers',
    colInscrito:          'Signed Up',
    colFecha:             'Date',
    colHora:              'Time',
    colServidor:          'Server',
    colRaid:              'Raid',
    colPartic:            '👥 Participants',
    colRol:               'Role',
    placeholderBuscar:    'title, server, leader...',
    placeholderFecha:     'dd/mm  or  dd/mm/yyyy',
    statusLoading:        '⏳ Loading...',
    statusOk:             '✅ {n} event(s)',
    statusFallidos:       ' | ⚠ no resp: {f}',
    statusExpired:        '⚠ Token expired',
    statusError:          '⚠ Network error',
    loadLoading:          'Refreshing…',
    loadUpdating:         'Refreshing… {c}/{m} servers',
    loadAutoEvery:        'Automatic refresh every {min} min',
    loadNextIn:           'Next refresh in {time}',
    loadFallidos:         '⚠ {f} server(s) not responding; retrying automatically',
    loadError:            '⚠ Could not refresh; retry or wait for the next refresh',
    loadRetrying:         'Retrying {f} server(s)…',
    loadHintFirst:        'The page refreshes itself every {min} min. Slow servers will appear on the next refresh.',
    loadRetryNow:         'Retry now',
    alarmBadge:           'Alarm {n} min',
    alarmBadgeTitleOn:    'Alarm on: notify {n} min before · {c} raids you are signed up for',
    alarmBadgeTitleNone:  'Alarm on: notify {n} min before · you are not signed up for upcoming raids',
    alarmBadgeTitleNoKey: 'Alarm on: notify {n} min before · add your API key so REV can tell which raids you are signed up for',
    wowTitle:             'Export to WoW',
    wowHelp:              'Pick the addon folder once (…\\Interface\\AddOns\\RaidEventsViewer) and choose “Always allow” when Chrome asks. While Chrome is open, REV updates Data.lua every 15 min even with the dashboard closed; the addon reads it on login or with /reload.',
    wowPick:              'Choose folder',
    wowReconnect:         'Reconnect folder',
    wowChange:            'Change folder',
    wowStateOff:          'Off',
    wowNoFolder:          'No folder selected',
    wowNeedsPermission:   '⚠ Permission needed: reconnect the folder',
    wowNever:             'Not exported yet',
    wowLast:              'Last export: {time} · {n} event(s)',
    wowErrAllFailed:      '⚠ Not exported: every server failed. The previous file is kept.',
    wowErrFolderInvalid:  '⚠ The folder is unavailable or is not the addon folder. Pick it again.',
    wowErrWrite:          '⚠ Could not write Data.lua. Check the folder or reconnect it.',
    wowErrPick:           '⚠ That folder cannot be used. Chrome blocks Desktop, Documents, Downloads and the user root: choose another path.',
    wowRoster:            'Send roster / details',
    wowRosterScope:       'Roster for:',
    wowScopeMine:         'My raids only (fast)',
    wowScopeAll:          'All raids',
    wowRosterHelp:        'Roster for your raids is usually fast (1–5 raids). Roster for all raids needs one detail request per raid and may take a while.',
    wowRosterWarn:        '⚠ You are about to request details for every raid: it may take a while and use more API calls.',
    emptyFilter:          'No events match the current filters',
    emptyExpired:         '⚠ Token expired or invalid.\nPress Config to reconfigure your token.',
    inscritoLabel:        'Signed up as:',
    detServidor:          'Server',
    detFecha:             'Date',
    detLider:             'Leader',
    detCanal:             'Channel',
    detRaidId:            'Raid ID',
    detDesc:              'Description',
    detSinDesc:           'No description',
    detSinAnotados:       'No sign-ups yet.',
    detTotal:             'Total signed up: {n}',
    detEsc:               'ESC or click outside to close',
    dayNames:             ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],

    // ── Config / wizard ──
    logoSub:              'Initial Setup',
    logoSubSettings:      'Settings',
    s0Title:              'Settings',
    s0Desc:               'What would you like to change?',
    s0LabelToken:         'Update Access Token',
    s0LabelApikey:        'Update API Key',
    s0LabelLogout:        'Log out',
    s0LabelBack:          '← Back to the app',
    s1Title:              'Access Token',
    s1Desc:               'Your personal session on raid-helper.xyz. The app cannot work without it.',
    tabAuto:              'Automatic (recommended)',
    tabManual:            'Manual',
    autoLead:             'The extension reads the token for you when you open Raid Helper.',
    autoStep1:            'Open <code>https://raid-helper.xyz</code> and log in with Discord.',
    autoStep2:            'Open the calendar of any server.',
    autoStep3:            'The extension captures the token and shows the <strong>Token captured ✅</strong> notification.',
    autoStep4:            'Come back to this tab: it is detected automatically.',
    btnRecheck:           '🔍 I already captured it, verify',
    autoNoToken:          'No token saved yet. Open raid-helper.xyz, log in and try again.',
    manualLead:           'If the automatic capture did not work, paste the token by hand.',
    instr: [
      'Go to <code>https://raid-helper.xyz</code> and log in with Discord.',
      'Open the calendar of any server.',
      'Press <code>F12</code> to open {devtools}.',
      'Go to the <code>{network}</code> tab and filter by <code>{fetch}</code>.',
      'Reload the page with <code>F5</code>.',
      'Find the <code>events/</code> call in the list.',
      'Click it → <code>{payload}</code> tab.',
      'You will see: <code>{"accessToken":"YOUR_TOKEN_HERE"}</code>',
      'Copy only the accessToken value (the long string). Pasting the whole line also works.',
    ],
    instrNote:            'DevTools labels follow your browser language.',
    tokenPlaceholder:     'Paste your accessToken here...',
    btnVerificar:         'Verify',
    btnCancelar:          'Cancel',
    errVacio:             'The token cannot be empty.',
    errFormato:           'Could not find the token in the pasted text. Copy only the long string (no quotes or braces).',
    errInvalido:          'Invalid or expired token. Please check your credentials.',
    tokenCleaned:         '✅ Done: the token was extracted from the pasted text.',
    serversOk:            '{n} server(s) detected:',
    s2Title:              'User API Key',
    s2Opt:                '(optional)',
    s2Desc:               'Lets you mark with ✅ the events you are signed up for. If you do not have one, you can skip this step.',
    s2How:                'How to get it: in Discord → Raid Helper bot → DM → <code>/usersettings apikey show</code>',
    apikeyPlaceholder:    'Paste your User API Key...',
    btnSaltar:            'Skip',
    btnContinuar:         'Continue',
    s3Title:              'All set!',
    s3Desc:               'Your credentials are stored only in this browser.',
    btnEntrar:            'Enter the app →',
    premium:              '★ premium',

    // ── Raid alarm ──
    s0LabelAlarm:         'Raid alarm',
    alarmOffShort:        'off',
    alarmTitle:           'Raid alarm',
    alarmDesc:            'Choose how far in advance you want to be notified before each raid starts.',
    alarmLabel:           'Notify me',
    alarmOff:             'Off',
    alarm15:              '15 minutes before',
    alarm30:              '30 minutes before',
    alarm60:              '60 minutes before',
    alarmCustom:          'Custom…',
    alarmUnit:            'minutes before',
    alarmHint:            'One notification per raid. If a raid is rescheduled, the alarm moves with it. Works even when the dashboard is closed.',
    alarmErr:             'Enter a number of minutes between 1 and 1440.',
    btnGuardar:           'Save',

    // ── Dashboard notice ──
    noticeApikeyTitle:    'The ✅ Signed Up column is inactive',
    noticeApikeyBody:     'Your User API Key is missing: without it the extension cannot tell which raids you are signed up for.',
    noticeApikeyHelp:     'How to get it',
    noticeClose:          'Hide notice',

    // ── Info ──
    btnInfo:              'Info',
    infoVersionLabel:     'Version',
    infoBadge:            'Unofficial tool · still in development',
    infoTagline:          'All your Raid Helper events from every Discord server, in one table.',
    infoPrivacyTitle:     'Your data stays in your browser',
    infoPrivacyBody:      'Absolutely nothing is collected: no developer servers, no analytics, no accounts. The token and API key live only in this browser\'s local storage.',
    infoPrivacyWipe:      'To erase them: Settings → Log out, or uninstall the extension.',
    infoUsageTitle:       'How to use it',
    infoUsage1:           'Open raid-helper.xyz and log in with Discord. The token is captured automatically and the "Token captured ✅" notification appears.',
    infoUsage2:           'Open the dashboard from the extension icon to see events from all your servers.',
    infoUsage3:           'Optional: add your User API Key to mark with ✅ the raids you are signed up for (Discord → Raid Helper bot → DM → /usersettings apikey show).',
    infoUsage4:           'From Settings you can update the token, the API key or log out.',
    infoUsageTip:         'If automatic capture does not work, Settings → Manual has the step-by-step with DevTools.',
    infoPermsTitle:       'Permissions and why',
    infoPermStorage:      'storage — saves the token, API key, language and alarm in your browser.',
    infoPermNotif:        'notifications — tells you when the token was captured and when a raid is approaching.',
    infoPermAlarms:       'alarms — schedules the X-minutes-before reminder even when the dashboard is closed.',
    infoPermHost:         'raid-helper.xyz — reads your events and captures the token from the site.',
    infoPermNo:           'It does not access other tabs, other sites or your history.',
    infoContactTitle:     'Bugs and suggestions',
    infoContactBody:      'Found a bug or have an idea? Write directly to this address:',
    infoContactCopy:      'Copy email',
    infoContactCopied:    '✅ Copied',
    infoContactNote:      'No form and no developer server: the message goes out from your own email client.',
    infoCommunityBody:    'Prefer chat? Join the REV community on Discord:',
    infoCommunityBtn:     'Join the Discord',
    infoCreditsTitle:     'Credits and notice',
    infoCreditsBody:      'Port of rebeatle\'s rhv-webapp. Uses the unofficial raid-helper.xyz API, which can change without notice and leave the app without data. GPL v3 license with a non-commercial clause.',
    infoCreditsNoAffil:   'Not affiliated with Raid Helper or Discord.',
    infoFooter:           'Raid Events Viewer - REV · no backend · everything stays in your browser.',
  },
};

let _lang = 'es';

/** Idioma activo ('es' | 'en'). */
export function getLang() {
  return _lang;
}

/**
 * Idioma inicial cuando el usuario todavía no eligió: español si el navegador
 * está en español, inglés en cualquier otro caso. No se persiste hasta que el
 * usuario use el toggle.
 */
function detectLang() {
  let ui = '';
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage) {
      ui = chrome.i18n.getUILanguage();
    }
  } catch (err) {
    // Sin API de i18n se cae al navigator.
  }
  if (!ui && typeof navigator !== 'undefined') ui = navigator.language || '';
  return String(ui).toLowerCase().startsWith('es') ? 'es' : 'en';
}

/**
 * Lee el idioma guardado y ajusta <html lang>.
 * Debe llamarse antes de pintar cualquier string.
 */
export async function initLang() {
  const stored = await get(STORAGE_KEYS.LANG);
  _lang = stored === 'en' || stored === 'es' ? stored : detectLang();
  if (typeof document !== 'undefined') document.documentElement.lang = _lang;
  return _lang;
}

/** Cambia y persiste el idioma. */
export async function setLang(lang) {
  _lang = lang === 'en' ? 'en' : 'es';
  await set(STORAGE_KEYS.LANG, _lang);
  if (typeof document !== 'undefined') document.documentElement.lang = _lang;
  return _lang;
}

/**
 * Traduce una clave. Soporta placeholders `{nombre}`.
 * Si la clave no existe devuelve la clave (nunca undefined).
 */
export function t(key, vars) {
  let s = STRINGS[_lang]?.[key] ?? STRINGS.es[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  }
  return s;
}

/**
 * Nombres de la interfaz de DevTools en el idioma del navegador.
 *
 * Las guías manuales mencionan pestañas de DevTools ("Network", "Payload"), que
 * Chrome traduce según el idioma de la UI. Usar el idioma del navegador —no el
 * toggle de la extensión— hace que el usuario encuentre la pestaña que ve.
 */
export function getDevtoolsTerms() {
  let uiLang = 'en';
  try {
    uiLang = chrome.i18n.getUILanguage() || 'en';
  } catch (_) {
    // Sin API de i18n (tests): se usan los nombres en inglés.
  }

  const es = String(uiLang).toLowerCase().startsWith('es');
  return es
    ? { devtools: 'Herramientas para desarrolladores', network: 'Red', payload: 'Carga útil', fetch: 'Fetch/XHR' }
    : { devtools: 'DevTools', network: 'Network', payload: 'Payload', fetch: 'Fetch/XHR' };
}

