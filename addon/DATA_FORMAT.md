# Contrato de datos: `Data.lua` (schema 1)

Este archivo es la **única interfaz** entre la extensión de Chrome (productor) y el addon de WoW (consumidor).
WoW no puede hacer peticiones de red ni leer el disco, así que la extensión escribe este archivo y el addon lo lee
al iniciar sesión o con `/reload`.

- **Ubicación:** `<WoW>\Interface\AddOns\RaidEventsViewer\Data.lua`
- **Codificación:** UTF-8 **sin BOM**. Saltos de línea LF o CRLF indistintos.
- **Lenguaje:** Lua 5.1 (cliente 3.3.5a). Sin `\u`, `\x`, `goto`, `//`, enteros de 64 bits ni literales `0x...p`.
- **Escritura:** reemplazo completo del archivo en cada exportación (nunca append).

## Ejemplo

```lua
REV_DATA = {
  schema = 1,
  generatedAt = 1797000000,
  source = "REV 1.3.0",
  servers = { total = 14, failed = { "Hermandad Beta", "Otro Servidor" } },
  events = {
    {
      id = "1234567890123456789",
      t = 1797010800,
      title = "ICC 25 Heroico",
      server = "Hermandad Alfa",
      leader = "Arthas",
      signups = 22,
      me = true,
      url = "https://...",
      detail = {                      -- opcional (solo si el usuario activa el roster)
        detailAt = 1797005400,
        description = "Descripción de la raid...",
        roster = {
          {
            name = "Ken",
            class = "Priest",
            spec = "Holy",
            role = "Healers",
            status = "primary",
            position = 1,
            note = "",
          },
        },
      },
    },
  },
}
```

## Campos

| Campo | Tipo | Oblig. | Descripción |
|---|---|---|---|
| `schema` | número | sí | Versión del contrato. Hoy `1`. El addon rechaza valores mayores a los que soporta. |
| `generatedAt` | entero | sí | Segundos Unix (UTC) del momento de la exportación. `0` = archivo vacío inicial. Debe crecer en cada exportación. |
| `source` | string | no | Quién lo generó, p. ej. `"REV 1.3.0"` (solo informativo). |
| `servers.total` | entero | sí | Cuántos servidores (guilds) se consultaron. |
| `servers.failed` | array de strings | sí | Nombres de los servidores que **fallaron** (timeout, 429, 5xx, red). **No incluir los que respondieron vacío.** |
| `events` | array | sí | Raids futuras. Puede ser `{}`. |
| `events[].id` | **string** | sí | Id del evento de Raid Helper. **Siempre entre comillas**: los ids tienen ~19 dígitos y Lua usa doubles (pierden precisión a partir de 2^53). |
| `events[].t` | entero | sí | Inicio del evento, segundos Unix UTC. |
| `events[].title` | string | sí | Título del evento. |
| `events[].server` | string | sí | Nombre del servidor/guild. Debe coincidir **exactamente** con los de `servers.failed` (el addon compara por nombre). |
| `events[].leader` | string | no | Líder/creador. |
| `events[].signups` | entero | no | Nº de inscritos. |
| `events[].me` | boolean | no | `true` si el usuario está anotado (la extensión ya sabe esto por su agenda). Ausente = `false`. |
| `events[].url` | string | no | Enlace al evento (`https://` únicamente). Si la extensión no lo construye hoy, omitirlo. |
| `events[].detail` | tabla | no | Detalle preexportado (descripción y roster). Ver abajo. |

El addon **ignora** campos desconocidos y **descarta** eventos sin `id`, `t` numérico o `title` string (queda un WARN en la pestaña Logs).

## Detalle y roster (`detail`)

Campo **opcional y compatible con `schema = 1`**: un addon viejo lo ignora y una raid sin `detail` sigue siendo válida
(el addon muestra el conteo y un aviso). La extensión lo incluye solo si el usuario activa **Enviar roster / detalle**
(opt-in, apagado por defecto; alcance `mine` = solo sus raids o `all` = todas).

| Campo | Tipo | Oblig. | Límite | Descripción |
|---|---|---|---|---|
| `detail` | tabla | no | — | Presente solo si hay descripción o roster; si no hay ninguno, se omite entero. |
| `detail.detailAt` | entero | sí si hay `detail` | — | Segundos Unix del momento en que se consultó el detalle. |
| `detail.description` | string | no | 500 | Descripción de la raid. Ausente si viene vacía. |
| `detail.roster` | array | sí si hay `detail` | 60 entradas | Puede ser `{}`. |
| `detail.roster[].name` | string | sí | 40 | Si falta el nombre, la entrada se descarta. |
| `detail.roster[].class` | string | no | 20 | Clase real (`Priest`, `Warrior`, …) para titulares; puede venir vacía en estados especiales. |
| `detail.roster[].spec` | string | no | 30 | Especialización. |
| `detail.roster[].role` | string | no | 20 | `Tanks`, `Healers`, `Melee`, `Ranged`, `Other`. |
| `detail.roster[].status` | string | sí | 12 | `primary`, `bench`, `tentative`, `late`, `absence` u `other` (ya normalizado por la extensión). |
| `detail.roster[].position` | entero | no | — | Posición dentro del grupo (> 0). |
| `detail.roster[].note` | string | no | 80 | Nota del anotado. |

**Normalización de `status` en la extensión** (Raid Helper usa `status = "default"` y guarda el estado en `class`):

| `signup.status` | `signup.class` | `status` exportado |
|---|---|---|
| `primary` | clase real | `primary` |
| `default` | `Bench` | `bench` |
| `default` | `Tentative` | `tentative` |
| `default` | `Late` | `late` |
| `default` | `Absence` | `absence` |
| otro | — | `other` |

Para los estados especiales, `class`/`spec`/`role` pueden venir ausentes; el addon los muestra en grupos separados.
**Tope de detalles:** máximo 100 eventos con `detail` por archivo (los primeros por hora de inicio); el resto se exporta sin
detalle. El addon debe tolerar cualquier subconjunto: no todas las raids tendrán roster.

## Reglas de serialización a Lua (crítico por seguridad)

WoW **ejecuta** este archivo. Los títulos vienen de Discord y son texto controlado por terceros: un título mal escapado
podría cerrar la cadena e inyectar código Lua en el addon. Por eso el serializador debe:

1. Escribir cada string entre comillas dobles `"..."`.
2. Escapar: `\` → `\\`, `"` → `\"`, salto de línea → `\n`, retorno de carro → `\r`, tabulador → `\t`.
3. Cualquier otro carácter de control (código < 32 o 127, incluido NUL) → `\ddd` (3 dígitos decimales, p. ej. `\001`, `\000`).
4. **No** usar `\u{...}`, `\uXXXX` ni `\x..` (Lua 5.1 no los entiende; `JSON.stringify` NO sirve tal cual).
5. Los caracteres no ASCII se escriben **tal cual en UTF-8** (el archivo es UTF-8 sin BOM). Los pares sustitutos sueltos de JS
   deben normalizarse (p. ej. pasando por `TextEncoder`/`TextDecoder`) para no producir UTF-8 inválido.
6. Recortar longitudes: `title` ≤ 120 caracteres, `server`/`leader` ≤ 60, `url` ≤ 300.
7. Máximo 500 eventos (los más próximos); si se recorta, anotarlo en el log de la extensión.
8. Números: enteros en base 10 (`1797000000`), sin notación científica. `me` como `true`/`false`.
9. Las claves son las del ejemplo, sin comillas (identificadores válidos).
10. **Nunca** escribir en este archivo el token de Raid Helper, cookies ni ningún dato de sesión.

El addon, por su parte, escapa los `|` al mostrar textos en pantalla (para que un título no pueda inyectar colores o enlaces del chat).

## Invariantes que el addon asume

- `generatedAt` nuevo ≥ al anterior. Si es menor, el addon ignora la comparación (protege contra restaurar un archivo viejo).
- Una raid futura que **desaparece** entre dos exportaciones se marca como **cancelada** solo si su `server` **no** está en `servers.failed`.
  Por eso `failed` debe ser exacto: un servidor vacío listado como fallido impediría detectar cancelaciones, y un servidor
  caído no listado produciría falsas cancelaciones.
- Si `failed` contiene **todos** los servidores (`#failed >= total`), el addon no compara nada y conserva su caché.
- Los eventos deben ser los **futuros** (el addon tolera hasta 30 min de retraso para mostrarlos como "AHORA").

## Versionado

Cambios compatibles (campos opcionales nuevos) mantienen `schema = 1`. Un cambio incompatible sube `schema`; un addon
más viejo mostrará un ERROR en Logs ("Esquema de datos no soportado") y no cargará datos.
