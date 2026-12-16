# Raid Events Viewer - REV

**Todas las raids de Raid Helper, de todos tus servidores de Discord, en una sola tabla.**
Extensión de Chrome para navegar y filtrar eventos de Raid Helper, más un addon hermano para
World of Warcraft 3.3.5a (WotLK) que muestra las mismas raids dentro del juego.

Local, sin cuenta y sin servidores propios: la extensión habla directo con la API pública de
Raid Helper y todo lo demás se queda en tu máquina.

![Panel principal](screenshots/01-dashboard.png)

## Qué hace

- **Una tabla para todos los servidores**: reúne los eventos de todos los Discord donde uses
  Raid Helper, con colores por cercanía (hoy, esta semana, más adelante).
- **Filtros**: búsqueda por texto, servidor, período (7 / 14 / 30 días o todos) y
  **solo mis raids**.
- **Detalle completo**: título, hora, líder, descripción, anotados y estado de cada evento.
- **Refresco de fondo**: mientras Chrome está abierto, la lista se actualiza cada 15 minutos
  aunque el dashboard esté cerrado.
- **Exportar a WoW**: escribe `Data.lua` en la carpeta del addon para que el juego lea tus raids.
- **Roster opcional**: además de la lista, la extensión puede enviar el detalle y el roster de
  los anotados (por defecto, solo de las raids en las que estás inscrito).

![Panel Exportar a WoW](screenshots/06-exportar-wow.png)

## Instalación — extensión

1. Instalá **Raid Events Viewer - REV** desde la Chrome Web Store.
2. Abrí Raid Helper en Discord al menos una vez para que la extensión capture el token de sesión.
3. Abrí el dashboard desde el popup de la extensión.

## Instalación — addon de WoW

1. Descargá **`RaidEventsViewer-1.0.0.zip`** desde [Releases](../../releases/latest) y descomprimilo
   en `<WoW>\Interface\AddOns\` (o copiá la carpeta `addon/RaidEventsViewer` del repo).
2. En la extensión, activá **Exportar a WoW** y elegí esa misma carpeta (una sola vez).
3. Entrá al juego o escribí `/reload`. Con `/rev demo` podés ver la interfaz con datos de ejemplo.

El addon lee `Data.lua`, que la extensión reescribe mientras Chrome esté abierto y con permiso
de escritura sobre esa carpeta. Requiere el cliente **3.3.5a** (Interface 30300).

**Capturas del addon:**

![Ventana principal del addon](screenshots/07-addon-principal.png)
![Ventana de detalle con roster](screenshots/08-addon-detalle.png)

## Privacidad

- No hay servidores intermedios: la extensión consulta la API de Raid Helper y guarda todo en
  `chrome.storage.local`.
- `Data.lua` se escribe **solo** en la carpeta local que elegís. No se sube a ningún lado.
- El token de sesión nunca se escribe en `Data.lua`.

Detalle completo en [privacy-policy.html](privacy-policy.html).

## Estructura del repositorio

```
extension/        Código de la extensión de Chrome (manifest, módulos, páginas, iconos)
addon/            Addon de WoW: RaidEventsViewer (Lua) + contrato de Data.lua
screenshots/      Capturas usadas en este README
index.html        Landing page
privacy-policy.html
support.html
```

## Documentación

- `addon/DATA_FORMAT.md` — contrato de `Data.lua` (esquema, límites y reglas de exportación).

## Soporte

¿Dudas, bugs o ideas? Abrí un issue en este repositorio o escribí a
[rebeatle.dev@gmail.com](mailto:rebeatle.dev@gmail.com). También hay una
[guía de soporte](support.html).

## Licencia y créditos

- **Extensión de Chrome, landing, políticas y capturas:** [PolyForm Noncommercial 1.0.0](LICENSE).
  Uso personal, estudio y proyectos sin fines de lucro: permitido. Uso comercial: no permitido.
- **Addon de WoW (`addon/`):** [GNU GPL v3](addon/LICENSE), con crédito a rebeatle.

Raid Helper es un bot de Discord de terceros; este proyecto no está afiliado ni respaldado por
Raid Helper ni por Blizzard Entertainment.

---

## English

**Every Raid Helper event from every Discord server, in one table.**

Chrome extension to browse and filter Raid Helper events, plus a companion addon for
World of Warcraft 3.3.5a (WotLK) that shows the same raids in game. Everything runs locally:
the extension talks to Raid Helper's public API, and nothing is sent to our own servers.

- Install the extension from the Chrome Web Store.
- Copy `addon/RaidEventsViewer` into `<WoW>\Interface\AddOns\`, enable **Export to WoW** in the
  extension and pick that folder once. Type `/reload` in game.
- `Data.lua` is written only to the folder you choose; it is never uploaded anywhere and the
  session token is never written to it.

License: PolyForm Noncommercial 1.0.0 (extension and site content); GPL v3 for the WoW addon.
Not affiliated with Raid Helper or Blizzard Entertainment.
