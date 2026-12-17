# Publicación — Typst Web Extras

## 0.8.2 — estado a 2026-12-17

**Estado:** paquete preparado en local (`dist/typst-web-extras-0.8.2.zip`). **No enviado** a Chrome Web Store; la 0.8.1 sigue en revisión.

| Dato | Valor |
|---|---|
| Versión | 0.8.2 (manifest, package.json y package-lock.json) |
| Comando | `npm run zip` |
| ZIP | `dist/typst-web-extras-0.8.2.zip` (323 KB) |
| SHA-256 | `397d0c64c7a8d7742e3537dd2171a208cd4c3eaa4f963f8e9ce2b89f8edbf240` |
| Permisos | Sin cambios respecto a 0.8.1 |

### Cambios

- **Autocompletado, Go to definition y tooltips con Battery saver y con la vista previa en pausa.** El compilador los rechaza sin archivo principal («no main file was set»), y la pausa y Battery saver se lo quitaban. Ahora se le deja un archivo principal vacío (`__typstext-idle.typ`, creado solo en el worker con `core.create` + `setMain`), y se descartan sus `pages`, `outline` y `diagnostics` (envolviendo `handler.notify`). No existe ninguna llamada «compilar» que interceptar. Si el archivo vacío desaparece, se recrea y se repite la petición una vez; si no se puede crear, queda el comportamiento anterior.
- Go to definition ya no se pone en gris con la vista previa en pausa.

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| `autocomplete` sin archivo principal | Rechazado: «no main file was set» |
| Con el archivo vacío: `autocomplete` (5576 sugerencias en un `#import "@preview/c`) y `definition` (`#showybox` → `showy.typ:654`) | OK en typst.app |
| Canvas de la vista previa antes, durante y después del archivo vacío | Sin cambios (medido en píxeles) |
| Autocompletado, definición, vista previa y problemas con la extensión 0.8.2 cargada, con Battery saver y en pausa | OK (comprobado por el usuario) |
| Sintaxis (`node --check`) | OK |

## 0.8.1 — estado a 2026-12-13

**Estado:** paquete listo para la tienda (`dist/typst-web-extras-0.8.1.zip`). Publicada en GitHub como release v0.8.1. **Enviada a revisión** en Chrome Web Store el 2026-12-13.

| Dato | Valor |
|---|---|
| Versión | 0.8.1 (manifest, package.json y package-lock.json) |
| Comando | `npm run zip` |
| ZIP | `dist/typst-web-extras-0.8.1.zip` (322 KB) |
| SHA-256 | `66c19cf6c116e7f127dec359ba615480dec90462e09030d78caf676088e44f2d` |
| Permisos | Sin cambios respecto a 0.8.0 |

### Cambios

- **Coloreado en Go to definition:** el lector del árbol de typstyle no admitía los nodos vacíos (`Markup: 0,`, de un `[]`) y el archivo entero quedaba sin color. Además, si `core.highlight` no devuelve nada, se usa el árbol.
- **Go to definition en pausa:** la entrada del menú sale desactivada, porque el compilador no tiene archivo principal y no responde.

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| Árbol de una plantilla de paquete con `[]`: la regla nueva lee todas las líneas | OK en Node |
| `core.definition` de `#pregunta` en typst.app: archivo de un paquete local | OK |
| Colores y entrada en gris con la extensión 0.8.1 cargada | OK (comprobado por el usuario) |
| Sintaxis (`node --check`) | OK |

## 0.8.0 — estado a 2026-12-13

**Estado:** paquete listo para la tienda (`dist/typst-web-extras-0.8.0.zip`, SHA-256 `d7c4db20ef0731c1c75c9e822ccbc7c196c12d6485d0da35365a2a67ac1b081d`). Publicada en GitHub como release v0.8.0. **No enviada** a Chrome Web Store: se sube a mano cuando termine la revisión de la 0.7.0. Cambios en inglés: [`../CHANGELOG.md`](../CHANGELOG.md).

### Cambios

- **Sin permiso de acceso a `packages.typst.org`.** El índice de Typst Universe lo descarga la propia página de typst.app (el servidor lo permite, como hace la app) y la comparación se hace en la página. El service worker solo busca changelogs en `raw.githubusercontent.com` (operación `changelogLink`, con nombre y versión validados). Antes: operaciones `checkPackages` y `packageVersions` en el service worker.
- **Go to definition** en el menú contextual (sobre un nombre en código o matemáticas), con la respuesta del compilador (`core.definition`). Se muestra en un cuadro de diálogo:
  - código del proyecto: las líneas alrededor, coloreadas con `core.highlight` y las clases `.typ-*` de la app, y un botón «Open file» (`ui.setSlice({activeFile})`);
  - código de un paquete: el archivo se busca en los paquetes que importa el documento (el compilador no dice de cuál es) y se colorea con el árbol de typstyle (`parse`, operación `syntaxTree`) y las reglas de `highlight.rs`;
  - biblioteca estándar: la página de la documentación de typst.app, descargada y mostrada sin scripts en un shadow DOM (typst.app envía `X-Frame-Options: DENY`, así que no cabe un iframe), con enlace para abrirla en otra pestaña.
- **Edit → Next problem (F8) / Previous problem (Mayús+F8):** errores y avisos de todos los archivos (`ui.diagnostics.live`), cambiando de archivo si hace falta; sin las faltas de ortografía ni las trazas (`info`).
- **Outline flotante:** el salto a un título ya no anima el scroll de la vista previa (mismo cálculo que `scrollToOutlineEntry`, con `scrollTo(…, false)`).
- **Resolución de la vista previa** (botón en la barra de la vista previa, a la derecha de «Show preview in popup»): Quality, Balanced, Speed y Draft = 100, 85, 65 y 50 % del `devicePixelRatio` (el controlador recibe un `window` con el valor escalado).
- **Battery saver** (Off / On / When on battery, con su propia resolución; también en View): resolución propia (Speed por defecto); compila al dejar de escribir 1 s (`setMain(null)` antes de la edición y el main de nuevo al parar); no compila con la página oculta; apaga la precarga de páginas, la marca de párrafo, el resaltado de palabra y los corchetes de colores (en gris en los menús), sin tocar los ajustes guardados. «When on battery» usa `navigator.getBattery()`.
- **Pause preview** (View y menú de resolución) y **Cancel** tras 3 s de compilador ocupado (`restartCore()` + pausa). En pausa, «Scroll preview to cursor position» usa el título de la sección (outline de la última compilación).
- **Improve → Ignore warnings in packages:** filtra los avisos de paquetes de `ui.diagnostics.live` (envolviendo `ui.updateSlice`), así salen del panel y del indicador de su botón.
- Versión 0.8.0 en `manifest.json`, `package.json` y `package-lock.json`.

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| Check package updates sin el permiso: cetz 0.5.2 → 0.5.3 detectado, enlace a `CHANGES.md` de cetz encontrado en GitHub, «Update selected» | OK en typst.app con la extensión cargada |
| Package versions (20 versiones de cetz) y Show changes 0.5.2 → 0.5.3 (descarga de dos archivos de `packages.typst.org`) | OK |
| Go to definition: `portada` (proyecto, y «Open file» selecciona el nombre en `plantilla.typ`), `showybox` (paquete, `showy.typ:30`), `align` (documentación) | OK |
| F8 / Mayús+F8 con un error en `main.typ` y un aviso en `plantilla.typ`: cambia de archivo, da la vuelta y muestra «Error 1 of 2» / «Warning 2 of 2» | OK |
| Coloreado propio frente a `core.highlight` en `main.typ` (posiciones 0–516) | Idéntico, en Node |
| Coloreado en el cuadro de diálogo y salto sin animación del outline | OK (comprobado por el usuario) |
| Resolución, Battery saver (también «When on battery»), Pause preview, Cancel e Ignore warnings in packages | OK (comprobado por el usuario) |
| Pausa, definición y coloreado con compiladores 0.14.2, 0.13.1, 0.12.0 y 0.11.1 (`core.reconfigure`, solo en la página) | OK; anteriores a 0.11 sin probar |
| Hilos del compilador (16, 4, 1) en un documento de 150 páginas | Sin diferencias claras: no se toca |

## 0.7.0 — estado a 2026-12-13

**Estado:** paquete preparado en local. **No enviado** a Chrome Web Store. Incluye los cambios de 0.6.0, que no llegó a enviarse.

| Dato | Valor |
|---|---|
| Versión | 0.7.0 (manifest, package.json y package-lock.json) |
| Comando | `npm ci && npm run zip` |
| ZIP | `dist/typst-web-extras-0.7.0.zip` (306 KB) |
| SHA-256 | `41838bbcccba85c7f84e18092df832a0a1ad93be0109dc5a32d2be7cbec6417c` |
| Carpeta empaquetada | `dist/build/` |
| Permisos | **Nuevo:** `storage` (colores de carpeta en `chrome.storage.sync`). Justificado en las fichas de la tienda y en `PRIVACY.md` |

`dist/typst-web-extras-0.6.0.zip` se regeneró durante el desarrollo de 0.7.0 y ya no coincide con el SHA-256 anotado para 0.6.0. No se envió, así que no hace falta conservarlo.

### Cambios

- **Menú contextual del editor** (clic derecho en un `.typ`; View → Editor context menu, activado por defecto, `typstext:context-menu`): menú propio con las medidas y los colores de los de Typst. Las opciones dependen del contexto: matemáticas (bloque/línea, envolver en `frac`, `sqrt`, `vec`, `abs`, `norm`, `lr`, etiqueta `<eq:…>`, copiar como LaTeX aproximado), texto (negrita, cursiva y subrayado con los botones de Typst, `#highlight`, `#text`, títulos 1–4, listas, pasar a `$…$`) e importaciones de paquete (versiones, actualizaciones). Siempre: cortar, copiar, pegar, formatear, mostrar en la vista previa y Add comment. Mayús+clic derecho: menú del navegador. El contexto lo decide un analizador ligero propio (la app no expone árbol sintáctico).
- **Colores de carpeta** (clic derecho en una carpeta del panel de proyectos): 12 colores o ninguno. En la cuadrícula tiñen el degradado de la forma de la carpeta y el icono de la etiqueta; en la lista, el icono de la fila. Se guardan en `chrome.storage.sync` por identificador de carpeta y se actualizan en vivo en otras pestañas y equipos.
- **Nombre entero en las carpetas:** centrado en el frente de la carpeta (bajo la pestaña), más tenue, y reducido hasta caber entero (a varias líneas si ni a 15 px cabe).
- **View → Folder names and colors** (solo en el panel de proyectos, activado por defecto, `typstext:folder-extras`): activa o desactiva las dos mejoras de las carpetas. Nueva marca `dashboardOnly` en las opciones del menú View.

### Ficha y capturas

- Resumen del manifiesto (129/132): «Extras for the Typst web editor: typstyle formatting, package versions, context menu, folder colors, ZIP uploads, compact layout.»
- Cinco capturas nuevas de 1280×800 en `store/screenshots/` (menú contextual, versiones de paquetes, menú View, carpetas, subida a la raíz), anonimizadas: sin nombre ni avatar del propietario, sin logo del equipo y sin nombres reales de carpetas, proyectos ni paquetes `@local`. Las capturas originales y el script que las monta están en `store/screenshots/source/`; las de versiones anteriores, en `store/screenshots/previous/`.

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| Analizador de contexto (17 posiciones: importaciones, títulos, texto, `$…$` en línea y en bloque, `#func(…)[…]`, etiquetas, comentarios, raw, URLs, `#let`) | OK en Node |
| Conversión a LaTeX (9 expresiones: sumas, fracciones con `/`, `vec`, `mat`, límites, griegas, integrales con `dif`, cadenas, `RR`) | OK en Node |
| Tinte de carpetas (cuadrícula, degradado y borde) y nombre centrado en el frente | OK en typst.app con el CSS inyectado (tema oscuro); confirmado por el autor con la extensión cargada |
| Icono coloreado en la vista de lista | OK en typst.app con el CSS inyectado |
| Relleno del icono de la etiqueta en la cuadrícula | OK con la extensión cargada (se ve en la captura 4) |
| Menú contextual del editor (matemáticas con «Wrap in ›», texto con «Heading ›»), menú de color y opciones del menú View con la extensión cargada | OK en typst.app (capturas de la tienda) |
| Sincronización de colores entre pestañas y equipos | **Pendiente** |
| Tema claro con los degradados definitivos | OK, revisado por el autor con la extensión cargada |
| ZIP: `manifest.json` (0.7.0, `storage`) en la raíz, solo `icons/`, `src/`, `vendor/`; `typst-ui.js` idéntico al de `src/` | OK |
| Sintaxis de los cuatro scripts (`node --check`), sin `eval` ni `new Function` en `src/` | OK |

## 0.6.0 — estado a 2026-12-13

**Estado:** paquete preparado en local. **No enviado** a Chrome Web Store.

| Dato | Valor |
|---|---|
| Versión | 0.6.0 (manifest, package.json y package-lock.json) |
| Comando | `npm run zip` |
| ZIP | `dist/typst-web-extras-0.6.0.zip` (291 KB) |
| SHA-256 | `d4595733e464e105b2bd3a988614f6b61ced78ab30c4f8d1ff76a3f1136d810f` |
| Carpeta empaquetada | `dist/build/` |
| Permisos | Sin cambios respecto a 0.5.1 |

### Cambios

- **View → Zen mode** (`Shift-Alt-Z`, solo en un proyecto, bajo Compact layout): solo el editor y la vista previa (si está visible), a pantalla completa. Se sale con Esc o con la barra «Exit zen mode» que baja desde el borde superior. Independiente de Compact layout; no se recuerda al recargar.
- **View → Editor extras ›** (submenú bajo «Cursor size», solo en un proyecto): Typewriter scrolling, Focus mode, Highlight word under cursor, Show trailing spaces, Indent guides y Rainbow brackets, cada uno con su check (`typstext:editor-extras`). Extensiones de CodeMirror 6 añadidas al editor de la app con las clases del propio editor.
- **View → Floating outline** (check, bajo «Settings panel», `typstext:floating-outline`): los títulos del documento flotando sobre la vista previa (o el editor, si está oculta), plegados en rayitas con sangría por nivel y desplegados al pasar el ratón; un clic salta como el panel Outline de Typst. Datos de `compiler.core.onOutline`; sigue en su sitio en modo zen.
- **Menú View reordenado:** Floating outline bajo «Settings panel»; Preview click skips template code, Show cursor paragraph in preview y Smooth page loading in preview bajo «Show both panels». Si falta la entrada de Typst, vuelven bajo «Wrap lines».
- **Renombrada:** «Preview click jumps to my text» pasa a «Preview click skips template code», que dice lo que evita (con texto propio Typst ya salta a él). Misma clave `typstext:smart-jump`; el aviso al activarla y su tooltip lo explican igual.
- **Smooth page loading:** el parche pasa del controlador de la vista previa a su prototipo, así que las vistas previas que la app crea después quedan cubiertas desde su primer dibujo; hasta que se aplica por primera vez se comprueba cada 200 ms (antes, cada segundo).

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| Página incorrecta al saltar (26 páginas, 12 saltos instantáneos y 3 suaves, comprobando cada fotograma qué página tiene dibujada el canvas visible de cada página en pantalla) | Sin la extensión: 250 fotogramas con una página ajena visible (p. ej. la 18 en el sitio de la 2). Con el parche de ocultar los canvas reutilizados hasta su `draw()`: 0. Ningún `draw()` pinta una página en un canvas de otra |
| CSS del modo zen inyectado en typst.app | OK: editor y vista previa ocupan la ventana, también con el panel Files abierto |
| Pantalla completa, Esc, barra superior y Shift-Alt-Z con la extensión cargada | **Pendiente** de un recorrido manual |
| Submenú Editor extras: el menú de Typst sigue abierto al pulsar en el submenú (frena `pointerdown`/`mousedown`) | OK en typst.app |
| Editor extras con la extensión cargada | OK confirmado por el autor salvo trailing spaces; esa opción, comprobada en typst.app (marca generada y visible), ahora marca también las líneas de solo espacios |
| Outline flotante: `compiler.core.onOutline` responde al suscribirse (22 títulos en un proyecto de apuntes), `scrollToOutlineEntry` mueve la vista previa y una caja en el panel queda visible sobre el documento | OK en typst.app |
| Outline flotante, aspecto (sangría, colores, grosor, scroll) y orden del menú View con la extensión cargada | Ajustado con el autor; recorrido final **pendiente** |
| Corchetes: anidamiento, comentarios anidados, cadenas, raw, URLs, `\(` y cierres que no casan | OK en Node con 8 casos |
| Sintaxis (`node --check`) | OK |

## 0.5.1 — estado a 2026-12-11

**Estado:** paquete preparado en local y probado por el autor. **No enviado**: se enviará cuando la Chrome Web Store termine de revisar la versión anterior.

| Dato | Valor |
|---|---|
| Versión | 0.5.1 (manifest, package.json y package-lock.json) |
| Comando | `npm ci && npm run zip` |
| ZIP | `dist/typst-web-extras-0.5.1.zip` (278 KB) |
| SHA-256 | `89eef50c9fac6df3437b56bf179c4438a24d2de3c14bb1b978b2cd7cd6b85d88` |
| Carpeta empaquetada | `dist/build/` |
| Permisos | Sin cambios respecto a 0.5.0 |

### Cambios

- **View → Smooth page loading in preview** (check, activado por defecto): la vista previa pinta las páginas una pantalla antes de que entren en el sentido del scroll y muestra un marcador de carga en vez de la página anterior que quedaba en el canvas reutilizado. Mide las páginas en el DOM.
- **Compact layout:** el hueco entre páginas y el margen superior de la vista previa solo se reducen mientras está activo el parche anterior; antes, la página siguiente se quedaba en blanco hasta avanzar el scroll.
- **Menús en pantallas pequeñas** (siempre activo): un menú que las entradas de la extensión hacen más alto que la ventana recibe altura y scroll; con scroll, la lista tiene 12 px de margen para que las flechas de Typst no tapen la primera y la última entrada.
- **Menú View:** sin proyecto abierto solo muestra Compact layout, bajo Grid view / List view y tras un separador; en un proyecto, Compact layout va bajo «Split views horizontally».
- **Hover:** las entradas de la extensión ya no dejan resaltada a la vez la entrada de Typst anterior.
- **Barra de título de la app instalada** (siempre activo, `src/content/theme-color.js`, al inicio de la carga): mantiene `<meta name="theme-color">` en sintonía con el tema (`data-theme`), con los colores y la regla de Typst. El HTML de typst.app la trae en claro y Typst solo la cambia al montar React (y no al cambiar el tema del sistema con «system»), así que con tema oscuro la barra salía clara un rato o se quedaba así.
- **Destello blanco al recargar** (mismo script): mientras React carga, el estilo inicial de typst.app oscurece `:root` y el marcador `.app-root-dummy` en los temas oscuros pero deja `body{background:#eff0f3}`, que asomaba en la barra lateral y la de menús. Mientras existe el marcador, el `body` toma el color del tema.
- **Extensión recargada con la página abierta:** Format y Check package updates mostraban «Cannot read properties of undefined (reading 'sendMessage')»; ahora el puente detecta que perdió la conexión y avisa de recargar la página.
- **Icono nuevo:** engranaje blanco sobre cuadrado redondeado con un degradado parecido al de Typst (sin su logotipo). Promos regeneradas con el mismo fondo.

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| Lógica de la vista previa de typst.app (`determineVisibleRange`, `getFreeCanvas`, `Canvas.adopt`) | Leída en el bundle de la app |
| Carga suave y modo compacto | OK con la extensión cargada (probado por el autor) |
| Barra de título y destello al recargar | OK en typst.app con la lógica inyectada: `theme-color` vuelve a `#2a2934` con tema oscuro; con el estilo inicial de Typst y el marcador presente, el `body` pasa de `#eff0f3` a `#2a2934` y deja de aplicarse al quitar el marcador. Barra de título confirmada por el autor en la app instalada |
| Ajuste de menús | OK en typst.app con 30 entradas simuladas: el menú queda dentro de la ventana y la última entrada se ve entera |
| Hover | OK en typst.app: una sola entrada resaltada |
| Sintaxis (`node --check`) | OK |

## 0.5.0 — estado a 2026-12-11

**Estado:** paquete preparado en local. **No enviado** a Chrome Web Store. Incluye los cambios de 0.4.0, que no llegó a enviarse.

| Dato | Valor |
|---|---|
| Versión | 0.5.0 (manifest, package.json y package-lock.json) |
| Comando | `npm ci && npm run zip` |
| ZIP | `dist/typst-web-extras-0.5.0.zip` (277 KB) |
| SHA-256 | `d7644fed14dad361c604c5c93f8e3c00d73cc606b02c64ab3162fc520ea46b2c` |
| Carpeta empaquetada | `dist/build/` |
| Permisos | Sin cambios respecto a 0.3.0/0.4.0 |

### Cambios

- **View → Show cursor paragraph in preview** (check, desactivado por defecto): barra azul suave a 5 px del borde izquierdo de la vista previa que marca el párrafo del cursor. Usa las consultas `jumpFromCursor` y `jumpFromClick` del compilador y `positionCoordinates` de la vista previa de la app.
- **View → Double-click shows it in preview** (check, desactivado por defecto): el doble clic en el editor pulsa el botón nativo «Scroll preview to cursor position» (o llama a su función si la barra está oculta).
- **Scroll on type más fiable** (siempre activo, sin opción): si el usuario ha editado desde la compilación anterior, la vista previa sigue al cursor también al borrar, sustituir, autocompletar o escribir acentos. Si faltan los métodos de la app, actúa la lógica de Typst sin cambios.
- Ficha de la tienda (es/en) e instrucciones para la revisión actualizadas (pasos 8 y 9).

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| ZIP: `manifest.json` en la raíz, solo `icons/`, `src/`, `vendor/`; `typst-ui.js` idéntico al de `src/` | OK |
| Sintaxis de los tres scripts (`node --check`), sin `eval` ni `new Function` en `src/` | OK |
| `jumpFromCursor` / `jumpFromClick` en typst.app («Test WASM») | OK con prototipo inyectado: posición de carácter exacta, ~15 ms por actualización |
| Causa de los fallos de «Scroll on type» | Reproducida en «Test WASM»: escribir desplaza; borrar no (el registro de la app solo anota inserciones) |
| Botón «Scroll preview to cursor position» pulsado por código | OK en «Test WASM» (sin la extensión): desplaza de 0 a 411 px y muestra el destello |
| Barra de párrafo, corrección de Scroll on type y doble clic con la extensión recargada desde `dist/build/` | **Pendiente** de un recorrido manual |

## 0.4.0 — estado a 2026-12-10

**Estado:** paquete preparado en local. **No enviado** a Chrome Web Store.

| Dato | Valor |
|---|---|
| Versión | 0.4.0 (manifest, package.json y package-lock.json) |
| ZIP | `dist/typst-web-extras-0.4.0.zip` |
| SHA-256 | `dbaa3ac553d9c01a5e9b5a032207fdb69c12676994c240cfed8441eba4161519` |
| Carpeta empaquetada | `dist/build/` |

### Cambios

- **View → Preview click jumps to my text** (check, desactivado por defecto): el clic en la vista previa sobre contenido de una plantilla o paquete salta al texto más cercano del archivo abierto; Mayús+clic mantiene el salto de Typst.
- Modo compacto: en el panel de proyectos, los avatares de usuario y equipos caben en la barra de 40 px.

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| Protocolo `jumpFromClick` con el worker del compilador | OK en typst.app: consultas propias sin efectos en la app ni errores en consola; respuesta con `package` para paquetes. |
| Salto al texto propio (código inyectado, activado) | OK en un proyecto con plantilla `@local`: título de portada (atribuido a la plantilla) → `main.typ` línea 16 en ~0,1 s; texto fijo de la plantilla sin texto propio cerca → salto original (~0,4 s); Mayús+clic → sin tocar. |
| Barra del panel de proyectos en modo compacto | OK con el CSS aplicado en vivo: avatares (contenedor e imagen) de 28 px dentro de 40 px, sin solaparse; aviso del equipo visible. |
| Recorrido con la extensión recargada desde `dist/build/` | **Pendiente** (check del menú View y persistencia). |

## 0.3.0 — estado a 2026-12-10

**Estado:** paquete preparado en local. **No enviado** a Chrome Web Store.

| Dato | Valor |
|---|---|
| Versión | 0.3.0 (manifest y package.json) |
| Manifest | V3, `minimum_chrome_version` 111 |
| Comando | `npm ci && npm run zip` |
| Carpeta empaquetada | `dist/build/` (es la que hay que cargar para probar el paquete exacto) |
| ZIP | `dist/typst-web-extras-0.3.0.zip` |
| SHA-256 | `028be7c50b19c574ce9810ec4b292c47e29a664f62a707dbaa0de3be5ee91f6a` |
| Contenido | `manifest.json`, `icons/`, `src/`, `vendor/typstyle/` (wasm + glue + LICENSE Apache-2.0) |
| Dependencia | `@typstyle/typstyle-wasm-bundler` fijada por `package-lock.json` |

### Comprobaciones

| Comprobación | Resultado |
|---|---|
| ZIP con `manifest.json` en la raíz, rutas con `/`, sin `node_modules`, fuentes de tienda ni documentación | OK |
| `check_extension.py` (heurística estática) | 1 aviso: patrón `Function(` en `vendor/typstyle/typstyle_wasm_bg.js`. **Falso positivo**: es un texto de depuración (`` `Function(${name})` ``) y una función normal (`function (arg, view)`); no hay `eval` ni `new Function`. Además el CSP de MV3 lo impediría. |
| Ordenación de importaciones (casos límite, idempotencia) | OK (Node) |
| Lector de ZIP contra copia de seguridad real de typst.app | OK, 8/8 archivos idénticos byte a byte (Node) |
| Consulta de paquetes `@preview` y `@local` | OK (Node e índice real; `@local` en la sesión del navegador) |
| Diálogo de subida de Typst acepta archivos con ruta | OK (comprobado en typst.app sin subir) |
| Versiones de paquetes | Lector `.tar.gz` contra cetz y showybox reales (coincide con `tar`) y contra 3 paquetes `@local` reales en typst.app; diff comprobado contra LCS en 3000 casos aleatorios; ZIP generado leído por el lector de la extensión y por `tar`; diálogo renderizado con el código real en tema claro y oscuro. Modo proyecto (File → Package versions…) renderizado con comparación frente al proyecto. Consulta GraphQL `project.packages` comprobada en typst.app (4 proyectos publicados, número de versiones igual al índice). Pendiente: recorrido con la extensión recargada. |
| File → Package versions… con la extensión cargada | OK en un proyecto con un paquete `@local`: lista sus 3 versiones y la comparación 0.3.2 → proyecto actual da archivos idénticos. |
| View → Compact layout | OK en typst.app (código inyectado): check como los de Typst, divisores a 6 px, se guarda y se quita. Barras de scroll de 6 px que aparecen al desplazar (vista previa ampliada). |
| Copia de seguridad antes de sobrescribir | OK en typst.app sin subir: captura del Backup project en memoria, diálogo de opciones, opción c (subcarpeta `old_…`) cargada en el diálogo de Typst; opciones a y c comprobadas con nombres repetidos. Opción b (descarga) no probada en vivo. |
| Recorrido completo en Chrome cargando `dist/build/` | OK (probado por el autor; Format, informe de paquetes y diálogo de subida vistos también al hacer las capturas) |
| Capturas de pantalla reales | 3 y 4 listas en inglés; **1 y 2 pendientes** (hay que recargar la extensión con la interfaz en inglés) |

### Material de la tienda

- Ficha, propósito único, permisos, uso de datos e instrucciones para revisión: [`store-listing.md`](store-listing.md) (español) y [`store-listing.en.md`](store-listing.en.md) (inglés).
- Política de privacidad: [`../PRIVACY.md`](../PRIVACY.md) (español e inglés).
- Imágenes: `icons/icon128.png`, `store/promo-small-440x280.png`, `store/promo-marquee-1400x560.png`.
  Fuentes editables: `store/icon.svg` (128/48 px), `store/icon-small.svg` (32/16 px), `store/promo.html`.
  Se regeneran con `node scripts/render.mjs <entrada> <salida.png> <ancho> <alto>` (usa Chrome headless).

### Pendiente antes de enviar

1. **URL pública** para la política de privacidad, la página principal y el soporte. El repositorio es privado: hacerlo público o alojar `PRIVACY.md` en otro sitio y actualizar `homepage_url` del manifiesto.
2. **Nombre**: «Typst» es una marca de Typst GmbH. El texto deja claro que es no oficial; valorar un nombre como «Extras for Typst» si la revisión lo objeta.
3. Cuenta de desarrollador de Chrome Web Store (registro y cuota de alta: consultar el importe vigente en el panel).

### Tras enviar

- Anotar aquí el id del elemento, la versión y el estado que muestre el panel. «Pendiente de revisión» no significa aprobada.
- Volver atrás requiere publicar una versión nueva (con número mayor) y pasar otra revisión.
- Si Typst cambia su interfaz, revisar `menuBarButton`, `openMenuList`, `currentFileName`, el `aria-label` «Upload a new file» los ids `input-upload-dir` y la opción «Backup project» del menú File, que se abre con `pointerdown` (ver README).
