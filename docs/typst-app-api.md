# API interna de typst.app (referencia para la extensión)

_Inventario hecho el 2026-12-13 en typst.app con un proyecto abierto. Es una API interna, sin documentar ni garantías: puede cambiar en cualquier despliegue. Comprueba siempre que cada función existe (`typeof … === "function"`) y, si no, deja que la app funcione como siempre._

## Cómo se llega a ella

### Contexto del editor (`ctx`)

No hay ninguna variable global. Se llega por React: desde `[class*="_preview_"]`, `.cm-editor` o `[class*="_app_"]`, se recorre la cadena `__reactFiber…` → `.return` buscando un objeto con `compiler.core`, en los contextos (`dependencies.firstContext`), en los hooks (`memoizedState`) o en `memoizedProps.value` de un proveedor. Es `findEditorContext()` / `editorCtx()` en `src/main/typst-ui.js`.

```text
ctx = { compiler, settings, ui, aborter, remote, kind }   // kind: "project"
```

| Ruta | Qué es |
|---|---|
| `ctx.compiler.core` | Cliente del worker del compilador (abajo). |
| `ctx.compiler.world.files.get()` | `{files: [], byId: Map, byName: Map}`: archivos del proyecto. `byName.get("main.typ").doc` es un `Y.Doc` (Yjs); el texto está en `doc.getText("text").toString()`. Sirve para leer **cualquier** archivo del proyecto, no solo el abierto. |
| `ctx.compiler.world` | También `projectId`, `previewed`, `pinnedVersion`, `settings`. |
| `ctx.compiler.store`, `world.files` | Stores observables: `get`, `set`, `subscribe`, `update`, `setSlice`, `updateSlice`, `subscribeWithSelector`. |
| `ctx.compiler.resources` | `fontPreviews`, `fontIndex`, `packageIndices` (`.preview`, `.local`: `{data: Uint8Array, private}`, el índice en binario para el worker; no sirve como lista). |
| `ctx.compiler` (métodos) | `destroy`, `restartCore`, `initCore`, `populateCore`; campos `spellChecker`, `tags`, `features`, `requestedTarget`, `computedTarget`. |
| `ctx.ui.setSlice({activeFile: id})` | Abre ese archivo en el editor (el `EditorView` se sustituye: hay que esperar al nuevo). |
| `ctx.ui.get()` | Estado de la interfaz: `editorViews`, `preview`, `activePanel`, `filePanelState`, `revealedFolder`, `previewMode`, `localFolders`, `presentation`, `zoomMode`, `colorBlindness`, `calculatedZoom`, `activeFile` (id), `initialFocus`, `profiling`, `diagnostics`, `suggestedUpgrade`. |
| `ctx.settings.get()` | Ajustes del usuario (25 claves: `scrollOnType`, `lineWrap`, `spellcheck`, `personalDictionary`…). |
| `ctx.remote` | Conexión con el servidor: `apollo` (GraphQL), `rest`, `project`, `user`, `fileManager`, `status`, `awareness`, `files`, `leave`, `destroy`. **Contiene `projectToken`: no leerlo, registrarlo ni enviarlo nunca.** |

### CodeMirror 6

`document.querySelector(".cm-content").cmView.view` es el `EditorView` del archivo abierto. Para añadir extensiones hay que usar las clases del propio editor (`view.constructor`, `StateEffect` sacado de un efecto suyo, `StateEffect.appendConfig`): una copia propia de CodeMirror no la reconoce. La app **no** expone el árbol sintáctico de Lezer y las clases de resaltado son generadas (`ͼv`…).

## Compilador: `ctx.compiler.core`

Cada método envía al worker `{tag: "request", id, name, args}` y espera `{tag: "response", id, response}`. Desde fuera se puede usar el método o hablar directamente con el worker con un `id` propio (como hace `askWorker()`; la app ignora ids que no son suyos). El worker del compilador es el que recibe la petición `render`.

**Posiciones:** `cursor`/`pos` son índices en el texto del archivo (UTF-16 en la práctica, los mismos que CodeMirror). Las rutas son relativas a la raíz del proyecto, sin barra inicial (`"main.typ"`).

### Consultas del IDE (deterministas: las resuelve el compilador)

| Método | Petición | Respuesta observada |
|---|---|---|
| `definition(path, cursor, side)` | `{path, cursor, side}`. `side` es un entero (`1` o `-1`); con texto da error «expected i32». | `{kind: "source", path, pos}` para definiciones en el proyecto o en un paquete; `{kind: "url", url: "/reference/layout/align"}` para la biblioteca estándar; `undefined` si no hay definición (p. ej. `center`, un valor). **Ojo:** en archivos de paquetes no indica de qué paquete es (solo `src/canvas.typ`) y `pos` no es fiable (salía siempre la longitud del archivo abierto). Sobre la ruta de una importación (`"@preview/cetz:…"`) da el archivo de entrada del paquete con `pos: 0`. |
| `references()` | `{}` | `{list: [], split: 0}`. Sin argumentos: no busca usos de un identificador; parece la lista de etiquetas/referencias del documento. Pendiente de investigar. |
| `tooltip(path, cursor, side)` | `{path, cursor, side}` | La información que se ve al pasar el ratón. Sin probar. |
| `autocomplete(path, cursor, explicit)` | `{path, cursor, explicit}` | Las sugerencias del autocompletado: `{from, completions}`. Sin archivo principal rechaza con «no main file was set» (también `definition` y `tooltip`). Por eso la pausa y Battery saver no usan `setMain(null)`: dejan como principal un archivo vacío creado solo en el worker (`core.create("__typstext-idle.typ", "text/vnd.typst", "")` + `setMain(…, true)`), y descartan sus `pages`, `outline` y `diagnostics` envolviendo `core.handler.notify(nombre, datos)`. No existe ninguna llamada «compilar»: el worker compila solo al llegar `edit` o `setMain`. |
| `jumpFromCursor(path, cursor)` | `{path, cursor}` | Posiciones en la vista previa (lista; el método normaliza a array). Lo usa «Show cursor paragraph». |
| `jumpFromClick(args)` | `{kind: "paged", index, x, y}` (página, punto en pt) | `{kind: "source", path, pos[, package]}` o `null`. Lo usan la app y «Preview click skips template code». |
| `highlight(path)` | `{path}` | `{data: Uint32Array}` con tríos `(desde, hasta, etiqueta)` en posiciones UTF-16. Las etiquetas son índices de `tags()`. Solo archivos del proyecto: con un archivo de paquete da «file not found». Typst **no** etiqueta las variables simples, así que no sirve como lista completa de identificadores. La app pinta las etiquetas con clases globales `.typ-comment`, `.typ-func`… (variables `--text-c-*` del tema). |
| `tags()` | `{}` | `{names: ["typ-comment", "typ-punct", "typ-escape", "typ-strong", …]}`. |
| `eval(expr)` | `{expr}` | `{value}` con la representación del resultado. Solo ve la biblioteca estándar: no las variables del documento (`unknown variable`), ni archivos (`cannot access file system`), ni contexto (`here()` falla); el contenido sale como `{}`. |

### Eventos

`onStatus/offStatus` (solo `{status: "busy" | "idle"}`, para cualquier petición; no hay progreso de la compilación), `onDiagnostics/offDiagnostics` (`{diagnostics: [{severity: "error" | "warning" | "info" | "misspelling", path, range: {start, end}, message, hints}]}`; la app guarda la lista también en `ui.get().diagnostics.live`), `onOutline/offOutline` (`{entries: [{title, level, source: {path, range}, position}]}`; lo usa el outline flotante), `onPages/offPages`, y los genéricos `on(name, cb)` / `off`.

### Mundo del compilador (lo gestiona la app; no llamar)

Modifican el estado real del worker y afectan a la vista previa y a la compilación del proyecto: `create(path, mime, data)`, `move(from, to, mime)`, `delete(path)`, `edit(path, edits)`, `clear()`, `setMain(path, silent)`, `setTarget(target)`, `setFeatures(features)`, `setProjectId(id)`, `setRemotePackages(data, privateNamespaces)`, `setRemoteFonts(data)`, `configureSpellCheck(enabled, personalDictionary)`, `reconfigure`, `revive`, `updateAsk`, `destroy`.

### Exportación y otros

`ctx.compiler.restartCore()`: para el worker, crea otro y le vuelve a pasar archivos, fuentes y paquetes; la vista previa vuelve en ~1,5 s y se pierde la caché de compilación. `render(index, zoom)`, `export(options)`, `archive(format)` (el ZIP de File → Backup project), `startProfiling()` / `stopProfiling()`. Campos `font`, `package`, `spellcheck` (los proveedores a los que el worker pide fuentes y paquetes), `handler`, `listeners`.

## Vista previa: `ctx.ui.get().preview`

Controlador de la vista previa paginada (la HTML es otra clase). `scrollTo(left, top, smooth)` desplaza el panel (`behavior: smooth` si el tercer argumento es `true`); `scrollToOutlineEntry` lo llama con `true`. Métodos: `scrollToCursor`, `scrollToPosition`, `scrollToPositions(positions, …)`, `filterPositions(p)`, `positionCoordinates(p)`, `scrollToOutlineEntry(entry)`, `scrollToPageTop`, `scrollTo`, `nextPage`, `previousPage`, `getPage`, `getCurrentPage`, `getPageInfo`, `findCentermostPage`, `determineVisibleRange`, `verticalEdgesVisible`, `outOfSafeX`, `outOfSafeY`, `render`, `rescale`, `scale`, `setZoomMode`, `getZoomLevel`, `determineZoomLevel`, `setMaxPages`, `setColorBlindness`, `highlight`, `unfocus`, `getFreeCanvas`, `freeCanvas`, `destroy`. Campos: `pages`, `panel`, `window`, `gap`, `maxPages`, `zoomLevel`… «Smooth page loading» parchea el prototipo de esta clase.

## Analizador de Typst en la extensión: typstyle

`vendor/typstyle` (el mismo `typst-syntax` que usa el compilador) exporta, además de `format` y `format_range`:

- `parse(text)`: el árbol sintáctico completo como texto, con el tipo y la longitud de cada nodo (`ModuleImport: 42 [ … ImportItemPath: 6 [ Ident: "canvas" ] …]`). Sumando longitudes se obtiene la posición exacta de cada nodo.
- `parse_with_mapping(text)`: `{text, mapping}`, el mismo árbol con una tabla de posiciones.
- `get_range_ast(text, start, end)`: el árbol de un rango.

Funciona en el service worker (donde ya se carga typstyle) y en Node. Distingue `Ident` (código) de `MathIdent` (matemáticas), `ImportItemPath`, `RenamedImportItem`, `FieldAccess`…

## API HTTP de typst.app (con la sesión del usuario, desde la página)

| Endpoint | Uso en la extensión |
|---|---|
| `https://api.typst.app/v1/package/local/index.json?context=<id del proyecto>` | Índice de los paquetes `@local` (Check package updates). |
| `https://api.typst.app/v1/package/local/<nombre>-<versión>.tar.gz` | Archivos de una versión `@local`. |
| `https://api.typst.app/v1/graphql` | Campo `packages` del proyecto: qué se ha publicado desde él (File → Package versions…). |
| `https://packages.typst.org/preview/index.json` y `…/<nombre>-<versión>.tar.gz` | Público: índice y archivos de Typst Universe. Se pueden pedir desde la página (CORS permitido), sin permiso de la extensión. |
| `https://typst.app/docs/reference/…/` | Documentación (misma origen; `X-Frame-Options: DENY`, no se puede incrustar en un iframe). |

## Caso estudiado: «Remove unused imports» (no implementado)

Conclusión del 2026-12-13: hay un método determinista para las importaciones **con nombre**, pero no para las de `*`.

- **Con nombre** (`: canvas, draw`, `a as b`, `as módulo`): Typst resuelve los nombres de forma léxica y sin acceso dinámico (`eval` tiene su propio ámbito). Si el nombre importado (o su alias) no aparece como `Ident`/`MathIdent` fuera de la importación en el árbol que da `parse()`, no se usa en ese archivo. Lo que queda es el caso de que otro archivo del proyecto importe este (con `*` o por nombre), porque las importaciones forman parte del módulo y se reexportan. Esos archivos se pueden leer desde `world.files` y analizar igual. Con `definition()` se puede confirmar a qué resuelve cada uso, pero no hace falta para decidir que un nombre no se usa.
- **Con `*`**: no se sabe qué nombres aporta el paquete sin ejecutarlo. `definition()` no dice de qué paquete viene cada definición (solo la ruta dentro del paquete) y devuelve `undefined` para valores que no son funciones, así que no permite atribuir los usos con seguridad. No se tocarían.

## Hallazgos de la 0.8.0 (rendimiento, pausa y diagnósticos)

| Qué | Detalle |
|---|---|
| Workers | `handler.init()` crea `main`, `acceptor` y `3 + min(hardwareConcurrency, 16)` workers del pool, con memoria WebAssembly compartida (`maxMemory` 65536 páginas). Cambiar el número de hilos (redefiniendo `navigator.hardwareConcurrency` antes de `restartCore()`) apenas cambió los tiempos. |
| `core.setMain(null, true)` | Deja el compilador sin archivo principal: las ediciones siguen llegando (`edit`), pero no compila y la vista previa conserva sus páginas. `setMain(path)` vuelve a compilar reutilizando la caché (8 pulsaciones: 79 ms frente a 197 ms compilando cada una). Funciona igual en 0.11.1–0.15.1. |
| `core.edit(path, edits)` | Cada edición dispara una compilación. Los mensajes al worker mantienen el orden: un `setMain(null)` enviado antes de la edición evita compilarla. |
| `onStatus` | `busy` dura toda la compilación (sirve para medirla); también hay `busy`/`idle` cortos por cualquier petición. |
| `startProfiling()` / `stopProfiling()` | `{data}`: eventos en formato Chrome trace (`name`, `ph` B/E, `ts` en µs, `args.file/line`). |
| `core.jumpFromCursor(path, cursor)` | `[{kind: "paged", index, x, y}]`; sin archivo principal devuelve `[]`. Las entradas del outline (`onOutline`) traen `position` con la misma forma. |
| `RenderView.render()` | Dibuja cada página a `zoomLevel * this.window.devicePixelRatio`: cambiando `pv.window` se baja la resolución. Coste medido por página: 30 ms (1,75×), 12 ms (1×), 7 ms (0,5×). |
| `compiler.restartCore()` | `core.revive()` (termina y recrea los workers) + `initCore()` → `populateCore()`, que vuelve a llamar a `setMain(previewed)`. |
| `core.reconfigure(version)` | Carga el compilador de otra versión (0.1.0–0.15.1); hay que llamar después a `compiler.initCore()`. La app lo hace al cambiar `world.pinnedVersion`. |
| `world.previewed.get()` | Id del archivo principal; `world.files.get().getById(id).name` da su ruta. |
| Diagnósticos en la UI | `subscribeDiagnostics` guarda la lista con `ui.updateSlice(s => ({diagnostics: {...s.diagnostics, live}}))`. El panel Improve y el indicador de su botón (`useImprovePanelStatus`) leen `allDiagnostics(ui.diagnostics)` = `live` + `exporter.items` + errores del manifiesto. Un aviso de paquete tiene `package` no nulo (`isPackageWarning`). |
| Battery Status | `navigator.getBattery()` funciona en typst.app (sin permiso): `charging`, `level`, evento `chargingchange`. |

