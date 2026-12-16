# RaidEventsViewer — addon de WoW (WotLK 3.3.5a)

Muestra dentro del juego tus raids de Raid Helper: HUD, lista con filtros, ventana de detalle con
roster, cambios (nuevas / movidas / canceladas) y alarma.

Se alimenta de `Data.lua`, el archivo que escribe la extensión de Chrome
**Raid Events Viewer - REV**.

## Instalación

1. Copiá la carpeta `RaidEventsViewer` a `<WoW>\Interface\AddOns\`.
2. En la extensión de Chrome, activá **Exportar a WoW** y elegí esa misma carpeta (una sola vez).
3. Entrá al juego o escribí `/reload`. Con `/rev demo` podés ver la interfaz con datos de ejemplo.

La extensión reescribe `Data.lua` mientras Chrome esté abierto (cada 15 minutos). El addon lo
lee al iniciar sesión o al hacer `/reload`.

## Uso

- **Icono del minimapa:** click izquierdo abre la ventana principal, click derecho el menú
  (Principal / Detalle / Opciones), shift+click recarga la lista, arrastrar lo mueve.
- **Tres ventanas:** Principal (pestañas Raids y Cambios), Detalle (click en una fila: título,
  servidor, hora, líder, descripción, roster agrupado por rol y estado, botón Copiar enlace) y
  Opciones (Config y Logs).
- **HUD:** arrastrable y bloqueable; un click abre la ventana principal.
- **Apariencia:** fondo Pergamino / Oscuro / Sólido, opacidad en tres pasos, iconos del juego
  on/off y texto grande. Se aplica en vivo, sin `/reload`.
- **Filtros de raids:** período cíclico (7 / 14 / 30 días o todos), servidor, búsqueda por texto
  y "solo mis raids".

## Comandos

`/rev` · `/rev hud` · `/rev log` · `/rev config` · `/rev options` · `/rev reload` ·
`/rev alarm <min>` · `/rev lang es|en` · `/rev demo [off]` · `/rev test` · `/rev debug`

## Cómo detecta los cambios

Guarda la última lista conocida y la compara con cada `Data.lua` nuevo. Una raid futura que
desaparece se marca **cancelada** solo si su servidor no figura como fallido en esa exportación.
Una raid ya iniciada al generarse el archivo solo expira (la extensión no exporta eventos
iniciados). La primera carga es línea base, sin cambios.

## Contrato de datos

[`DATA_FORMAT.md`](DATA_FORMAT.md) describe `Data.lua`: esquema, campos opcionales `detail`
(descripción y roster), límites y reglas de exportación.

## Licencia

GNU General Public License v3 — ver [`LICENSE`](LICENSE). Créditos a rebeatle.

Requiere el cliente **3.3.5a** (Interface 30300). No está afiliado a Blizzard Entertainment.
