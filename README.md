# Typst Web Extras

Extensión de Chrome (Manifest V3) que añade funciones al editor web de Typst (<https://typst.app>).

## Funciones

- **Edit → Format** (`Shift-Alt-F`): formatea el código con [typstyle](https://github.com/typstyle-rs/typstyle) (WebAssembly, se ejecuta en local, sin enviar el código a ningún servidor).
  - Sin selección: formatea el documento entero.
  - Con selección: formatea solo la selección. typstyle puede ampliarla hasta los nodos sintácticos completos que la contienen.
  - Al formatear el documento entero también ordena las importaciones: primero los archivos del proyecto (`"plantilla.typ"`), después los paquetes propios (`@local`) y al final los de Typst Universe (`@preview`). Dentro de cada grupo se mantiene el orden original.
    - Solo se reordenan bloques de `#import "…"` seguidos. Una línea en blanco, un comentario u otra línea cierra el bloque, así que se respetan los grupos que ya tengas.
    - Las importaciones de un módulo (`#import cetz.draw: line`) no se mueven, porque pueden depender de una importación anterior. Tampoco se toca el contenido de los bloques de código (```` ``` ````).
  - Solo se aplica a archivos `.typ`. Si hay errores de sintaxis no cambia nada y muestra un aviso.
  - Se puede deshacer con `Ctrl-Z`.
- **Edit → Check Package Updates…**: revisa las importaciones de paquetes del documento y busca versiones más recientes.
  - `@preview/…`: compara con el índice de [Typst Universe](https://typst.app/universe) (`packages.typst.org/preview/index.json`, que se guarda en caché 10 minutos).
  - `@local/…` (paquetes propios guardados en typst.app): compara con la misma lista que usa el autocompletado del editor, `api.typst.app/v1/package/local/index.json?context=<id del proyecto>`. La petición se hace desde la página con la sesión iniciada.
  - El informe sigue el mismo orden que Format: primero `@local` y luego `@preview`.
  - Muestra un informe con la versión del documento, la versión más reciente (con la fecha de publicación y la versión mínima de Typst que requiere), un enlace a los cambios y una casilla por paquete desactualizado.
  - Enlace de cambios:
    - `@preview`: apunta al `CHANGELOG.md` (o `CHANGES.md`…) publicado con el paquete en `typst/packages` o, si no lo hay, al del repositorio de GitHub del autor. Si no encuentra ninguno, enlaza al repositorio o a la página de Typst Universe.
    - `@local`: al pulsarlo, descarga el paquete y abre su `CHANGELOG.md` en otra pestaña (si el paquete lo incluye).
  - **Actualizar seleccionados** cambia la versión en todas las importaciones de esos paquetes, incluidas las comentadas. Se puede deshacer con `Ctrl-Z`.
  - Solo se envían a la red los nombres de los paquetes, nunca el documento.

Las entradas que añade la extensión llevan un pequeño punto azul junto al nombre para distinguirlas de las de Typst.

## Instalación (modo desarrollador)

1. `npm install` (descarga typstyle y lo copia a `vendor/typstyle/`).
2. En Chrome, abre `chrome://extensions`, activa el **Modo de desarrollador** y pulsa **Cargar descomprimida**. Después selecciona esta carpeta.
3. Recarga las pestañas de typst.app que ya estuvieran abiertas.

Para actualizar typstyle: `npm update` (el `postinstall` vuelve a copiar los archivos) y recarga la extensión.
Para generar el ZIP de distribución: `npm run zip` → `dist/`.

## Arquitectura

| Archivo | Contexto | Función |
|---|---|---|
| `src/main/typst-ui.js` | Página (`world: MAIN`) | Inyecta las entradas de menú, accede al `EditorView` de CodeMirror 6 (`.cm-content`.cmView.view) y aplica los cambios con una transacción (con soporte de deshacer y colaboración). |
| `src/content/bridge.js` | Content script aislado | Hace de puente entre la página y el service worker mediante eventos DOM `typstext:request` / `typstext:response`. Solo admite las operaciones de su lista blanca. |
| `src/background.js` | Service worker (módulo) | Carga typstyle (WASM) bajo demanda y formatea el texto. Consulta el índice de paquetes y busca los changelogs (`host_permissions`: `packages.typst.org`, `raw.githubusercontent.com`). |
| `vendor/typstyle/` | — | Build `@typstyle/typstyle-wasm-bundler` (Apache-2.0). |

### Añadir más opciones al menú Edit

Añade un objeto a `EDIT_MENU_ACTIONS` en `src/main/typst-ui.js`:

```js
{
  id: "mi-accion",
  label: "Mi acción",
  keybind: "Shift-Alt-X",                     // texto que aparece en el menú (opcional)
  shortcut: (e) => e.shiftKey && e.altKey && e.code === "KeyX", // atajo (opcional)
  enabled: () => true,                        // opcional
  run: async () => { const view = getEditorView(); /* ... */ },
}
```

Si la acción necesita la extensión (WASM, `chrome.storage`, etc.), añade un handler en `handlers` de `src/background.js` y su nombre en `ALLOWED_OPS` de `src/content/bridge.js`. Después llámalo desde la página con `callExtension("op", args)`.

### Dependencia de la interfaz de Typst

La interfaz de typst.app usa clases CSS con hash (`_contextMenu_19d89_11`…). Por eso la extensión las busca por prefijo (`[class*="_contextMenu_"]`) y copia las clases de una entrada existente del menú. Si Typst cambia su interfaz, los puntos que habría que revisar son `menuBarButton`, `openMenuList` y `currentFileName`.
