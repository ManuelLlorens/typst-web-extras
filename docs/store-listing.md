# Ficha de Chrome Web Store — Typst Web Extras 0.8.0

Textos listos para copiar en el panel de desarrollador (<https://chrome.google.com/webstore/devconsole>). Requisitos comprobados en developer.chrome.com el 2026-12-09.

> **La ficha principal es la inglesa: [`store-listing.en.md`](store-listing.en.md).** La interfaz de la extensión y su manifiesto están solo en inglés, como Typst web. Este documento es la traducción de referencia; si se añade el español como segundo idioma en el panel, la descripción de aquí sirve tal cual, pero el resumen que muestra la tienda seguirá siendo el inglés del manifiesto.

## Pestaña «Package»

- ZIP: `dist/typst-web-extras-0.8.0.zip` (`npm run zip`).
- El nombre, la versión, los iconos y el resumen salen del `manifest.json` y no se pueden editar en el panel.

## Pestaña «Store listing»

**Idioma principal:** inglés (este texto, como idioma adicional opcional).
**Categoría:** Herramientas para desarrolladores (alternativa: Productividad / Workflow & Planning).

**Resumen** (del manifiesto, en inglés, 129/132 caracteres):

> Extras for the Typst web editor: typstyle formatting, package versions, context menu, folder colors, ZIP uploads, compact layout.

Traducción: «Extras para el editor web de Typst: formateo con typstyle, versiones de paquetes, menú contextual, colores de carpeta, subida de ZIP y diseño compacto».

**Descripción:**

```text
Añade al editor web de Typst (typst.app) funciones que echaba en falta. Extensión no oficial, sin relación con Typst GmbH.

FORMATEAR CÓDIGO (Edit → Format, Shift+Alt+F)
• Formatea el documento o la selección con typstyle, que se ejecuta en tu navegador.
• Ordena los bloques de importaciones: primero los archivos del proyecto, luego tus paquetes (@local) y al final los de Typst Universe (@preview).
• Se deshace con Ctrl+Z.

IR A LOS ERRORES (Edit → Next problem, F8; Previous problem, Mayús+F8)
• Recorre los errores y avisos de todos los archivos del proyecto, abriendo el archivo si hace falta y mostrando el mensaje.

REVISAR ACTUALIZACIONES DE PAQUETES (Edit → Check package updates…)
• Revisa los paquetes @preview y tus paquetes @local importados en el documento.
• Informe con la versión usada, la más reciente, su fecha, la versión de Typst que requiere y un enlace a su registro de cambios.
• Marca los que quieras y actualízalos de una vez.
• Consulta todas las versiones publicadas: qué cambió en los archivos entre dos versiones cualesquiera, cambia el documento a cualquier versión (también a una anterior) o descárgala como ZIP. Tus paquetes @local también se pueden volver a cargar en el proyecto.
• En el proyecto desde el que publicas un paquete @local, File → Package versions… compara el proyecto con cualquier versión publicada (por defecto, lo que ha cambiado desde la última publicación) y restaura cualquier versión.

MODO COMPACTO (View → Compact layout)
• Quita paddings y márgenes alrededor de los paneles y entre las páginas de la vista previa para dar más espacio al editor y a la vista previa, con barras de scroll finas que solo se ven al desplazar. Se activa y desactiva con un check y se recuerda. También está en el panel de proyectos.

MODO ZEN (View → Zen mode, Shift+Alt+Z)
• Solo el editor y la vista previa (si la tienes visible), a pantalla completa: sin menús, barra lateral, paneles ni barras de herramientas. Se sale con Esc o con la barra que baja al llevar el ratón al borde superior.

EXTRAS DEL EDITOR (View → Editor extras)
• Seis opciones con su check: scroll de máquina de escribir (la línea en la que escribes queda centrada), modo foco (atenúa todo menos el párrafo actual), resaltar la palabra bajo el cursor, marcar espacios al final de línea, guías de sangría y corchetes de colores por nivel.

VISTA PREVIA SIN PARPADEOS (View → Smooth page loading in preview, activado por defecto)
• Las páginas se generan un poco antes de que aparezcan al hacer scroll, así que ya están listas cuando llegan a la pantalla.
• Mientras una página se genera se ve un marcador de carga, en lugar de otra página del documento.

RESOLUCIÓN DE LA VISTA PREVIA, AHORRO DE BATERÍA Y PAUSA (botón en la barra de la vista previa; menú View)
• Typst compila y dibuja en tu propio ordenador. Elige la resolución de la vista previa: Quality, Balanced, Speed o Draft; cuanto más baja, menos trabajo por página.
• Battery saver: menos resolución, compila cuando dejas de escribir y no mientras la pestaña está oculta, y apaga las opciones más costosas de la extensión. Activado, desactivado o solo cuando el ordenador funciona con batería.
• Pause preview: deja de compilar mientras escribes; Resume compila una vez. Una compilación que tarda más de 3 segundos se puede cancelar desde la vista previa.

PANEL IMPROVE
• Ignore warnings in packages: los avisos que vienen de los paquetes dejan de contar en el panel y en su indicador.

EL CLIC EN LA VISTA PREVIA NO TE LLEVA AL CÓDIGO DE LA PLANTILLA (View → Preview click skips template code, desactivado por defecto)
• Al hacer clic en la vista previa sobre algo que ha generado una plantilla o un paquete (una portada, un rótulo «Ejercicio 1»…), salta al texto más cercano del archivo abierto en el editor en vez de al código de la plantilla. Con Mayús+clic se mantiene el salto habitual de Typst.

OUTLINE FLOTANTE (View → Floating outline)
• Los títulos del documento flotan sobre él, como en Google Docs, sin ocupar espacio lateral: una columna discreta de rayitas que se despliega al pasar el ratón; un clic lleva la vista previa y el editor a ese título. También en modo zen.

EDITOR Y VISTA PREVIA A LA PAR (menú View)
• Show cursor paragraph in preview (desactivado por defecto): una barra suave en el borde de la vista previa marca el párrafo donde está el cursor.
• Double-click shows it in preview (desactivado por defecto): el doble clic en una palabra del editor pulsa el botón nativo de Typst «Scroll preview to cursor position».
• «Scroll on type» de Typst también sigue a la vista previa al borrar, sustituir una selección, aceptar un autocompletado o escribir acentos.

SUBIR CARPETAS Y ZIP A LA RAÍZ (panel Files y menú File)
• Sube una carpeta o un .zip directamente a la raíz del proyecto, recreando las subcarpetas y sobrescribiendo los archivos que ya existen.
• Ideal para restaurar una copia de seguridad (File → Backup) o crear un proyecto nuevo a partir de ella.
• Revisas la lista en el diálogo de subida de Typst antes de confirmar.
• Copia de seguridad antes de sobrescribir (a tu elección, se recuerda): copiar el proyecto actual a una subcarpeta old_ (por defecto), conservar cada archivo sobrescrito como old_<nombre>, descargar una copia o no hacer nada.

MENÚ CONTEXTUAL DEL EDITOR (clic derecho en un archivo .typ; View → Editor context menu)
• Opciones según lo que hay bajo el puntero, con el aspecto de los menús de Typst.
• En matemáticas: pasar a ecuación en bloque o en línea, envolver en frac, sqrt, vec, abs, norm o paréntesis, añadir una etiqueta <eq:…> y copiar como LaTeX (aproximado).
• En el texto: negrita, cursiva, subrayado, resaltado, #text, títulos de nivel 1–4, listas y pasar a matemáticas.
• Sobre una importación de paquete: ver sus versiones o revisar actualizaciones.
• Sobre un nombre en código o matemáticas: Go to definition, en un cuadro de diálogo para no perder el sitio. Tu código se muestra coloreado alrededor de la definición, con un botón para abrir el archivo; el código de un paquete se busca en los paquetes que importa el documento; un nombre de la biblioteca estándar muestra su página de la documentación de Typst.
• Siempre: cortar, copiar, pegar, formatear y mostrar en la vista previa. Mayús+clic derecho abre el menú del navegador.

CARPETAS CON NOMBRE ENTERO Y COLOR (panel de proyectos; View → Folder names and colors)
• El nombre de cada carpeta se centra en su tarjeta y se reduce lo justo para verse entero.
• Clic derecho en una carpeta para darle uno de 12 colores: tiñe la carpeta en la cuadrícula y su icono en la lista. Los colores se sincronizan con tu perfil de Chrome.

PEQUEÑOS ARREGLOS DE TYPST (siempre activos)
• Con el tema oscuro, la barra de título de Typst instalado como aplicación y las barras lateral y de menús ya no salen en blanco al cargar.
• Los menús largos caben en pantallas pequeñas: se pueden desplazar y la primera y la última opción se ven enteras.

PRIVACIDAD
• Sin analítica, sin publicidad y sin servidores propios. El contenido de tus documentos no sale del navegador.
• Política de privacidad: https://manuelllorens.github.io/typst-web-extras/privacy/

CÓDIGO ABIERTO Y «VIBE CODED»
• Código fuente, incidencias y soporte: https://github.com/ManuelLlorens/typst-web-extras
• Esta extensión se ha hecho con «vibe coding»: la ha escrito un asistente de programación con IA (Claude Code), dirigido, revisado y probado por su autor.

Las opciones añadidas por la extensión se distinguen por un pequeño punto azul.
```

**Imágenes**

| Recurso | Archivo | Estado |
|---|---|---|
| Icono de la tienda 128×128 | `store/store-icon-128x128.png` (copia de `icons/icon128.png`; engranaje blanco sobre degradado, dibujo de 96×96 con margen transparente de 16 px; fuente `store/icon.svg`) | Listo (nuevo en 0.5.1) |
| Capturas 1280×800 (5, el máximo) | `store/screenshots/1-editor-context-menu.png`, `2-package-versions.png`, `3-view-menu.png`, `4-folder-colors.png`, `5-upload-zip-root.png` | Listas (0.7.0, en inglés). Las anteriores están en `store/screenshots/previous/` |
| Mosaico promocional pequeño 440×280 (opcional) | `store/promo-small-440x280.png` | Listo (regenerado en 0.5.1 con el icono nuevo) |
| Marquesina 1400×560 (opcional) | `store/promo-marquee-1400x560.png` | Listo (regenerado en 0.5.1 con el icono nuevo) |

Capturas de la 0.7.0, hechas con la extensión cargada desde `dist/build/` en typst.app (tema oscuro) y montadas con título por `store/screenshots/source/compose.mjs` (`node store/screenshots/source/compose.mjs <repo>`). Antes de capturar se sustituyeron en pantalla el nombre y el avatar del propietario, el logo del equipo y los nombres reales de carpetas, proyecto y paquete @local (Alex Doe, Courses, Calculus worksheet, `@local/graphkit`…); no se cambió nada en la cuenta ni en los documentos.

1. **Right-click in the editor**: menú «Math» con «Wrap in ›» desplegado sobre una fórmula seleccionada y, aparte, el menú «Text» con «Heading ›».
2. **Package updates and versions**: todas las versiones de cetz, los cambios de archivos entre 0.5.2 y 0.5.3 y el informe de actualizaciones.
3. **View menu**: todas las opciones de la extensión (con punto azul) y el submenú Editor extras.
4. **Folder names and colors**: carpetas con color y nombre entero, el menú de color abierto y la vista de lista.
5. **Upload a folder or a ZIP to the project root**: la captura anterior de subida, sin la cabecera con el nombre del proyecto.

**Enlaces**

- Página principal: `https://github.com/ManuelLlorens/typst-web-extras` (repositorio público).
- Soporte: `https://github.com/ManuelLlorens/typst-web-extras/issues`.
- Ficha publicada: <https://chromewebstore.google.com/detail/typst-web-extras/flcibicnbaemmpdfhchapndjejkbmfee>.

## Pestaña «Privacy practices»

**Propósito único:**

> Ampliar el editor web de Typst (typst.app) con herramientas de edición: formatear el código Typst, revisar, comparar y actualizar las versiones de los paquetes importados y publicados, subir carpetas o archivos ZIP a la raíz del proyecto, ofrecer un menú contextual según el contenido (con ir a la definición), recorrer los errores y avisos, colores para las carpetas, un diseño más compacto, una vista previa sin parpadeos y hacer que el clic en la vista previa lleve al texto propio.

**Justificación de permisos:**

| Permiso | Justificación |
|---|---|
| Host `https://typst.app/*` (content scripts) | Añadir las opciones a los menús Edit, File y View y al panel Files del editor de Typst, aplicar los cambios en el documento abierto y leer de typst.app, con la sesión del usuario, sus propios paquetes @local y la copia del proyecto (solo para comparar, restaurar o hacer la copia de seguridad en el navegador). |
| Host `https://raw.githubusercontent.com/*` | Comprobar si un paquete desactualizado publica un archivo CHANGELOG para enlazarlo en el informe. |
| `storage` | Guardar el color que el usuario elige para cada carpeta del panel de proyectos (identificador interno de la carpeta → color) en `chrome.storage.sync`, para que se conserve y se sincronice con su perfil de Chrome. No se guarda nada más. |

**Código remoto:** «No, no uso código remoto». typstyle se incluye en el paquete como WebAssembly (`vendor/typstyle`); el CSP permite solo `'self'` y `'wasm-unsafe-eval'`.

**Uso de datos:** no marcar ninguna categoría de datos recogidos. El texto del documento, los archivos del proyecto y los que se suben se procesan solo en el navegador. Las peticiones a packages.typst.org y raw.githubusercontent.com solo contienen nombres de paquetes públicos; las peticiones a typst.app (paquetes @local del usuario, paquetes publicados desde el proyecto abierto, copia del proyecto) se hacen desde la propia página con la sesión del usuario y su resultado no sale del navegador. Los colores de carpeta (identificador interno de la carpeta y color) se guardan en `chrome.storage.sync`, que Chrome sincroniza con el perfil del usuario. No se envía nada al desarrollador ni a terceros. Marcar las tres certificaciones (no se venden datos a terceros, no se usan para fines ajenos al propósito único, no se usan para evaluar solvencia).

**URL de la política de privacidad:** `https://manuelllorens.github.io/typst-web-extras/privacy/` (`PRIVACY.md` publicado con GitHub Pages desde `main`; ver `_config.yml`).

## Instrucciones para la revisión (campo de notas, si se pide)

```text
La extensión solo actúa en https://typst.app (requiere una cuenta gratuita de Typst; no hay cuenta propia).
1. Abre o crea un proyecto en typst.app y escribe por ejemplo:
   #import "@preview/cetz:0.3.4": canvas
   #import "utils.typ": *
2. Edit → Format (Shift+Alt+F): formatea y deja la importación local antes de la de @preview.
3. Edit → Check package updates…: muestra que cetz tiene una versión más reciente; "Update selected" cambia la versión en el documento.
4. Panel Files → iconos junto a "Upload a new file" (o File → Upload folder to root… / Upload ZIP to root…): eligen una carpeta o un ZIP; un diálogo pide la copia de seguridad (por defecto, copiar los archivos actuales a una subcarpeta old_) y los archivos se cargan en el diálogo de subida de Typst, con rutas relativas a la raíz.
5. En el informe de actualizaciones, "All versions" lista todas las versiones publicadas de cetz; "Changes" muestra qué cambió en los archivos entre dos versiones.
6. View → Compact layout: activa un diseño con menos márgenes y barras de scroll finas que solo aparecen al desplazar.
7. View → Preview click skips template code: con una plantilla que añade portada o rótulos, un clic sobre ellos lleva a tu propio texto del archivo abierto; Mayús+clic lleva al código de la plantilla.
8. View → Show cursor paragraph in preview: una barra azul suave en el borde izquierdo de la vista previa marca el párrafo donde está el cursor del editor; al mover el cursor a otro párrafo, la barra lo sigue.
9. View → Double-click shows it in preview: doble clic en una palabra del editor; la vista previa va hasta ella con un destello, como el botón «Scroll preview to cursor position» de la barra del editor.
10. View → Smooth page loading in preview (activado por defecto): en un documento de varias páginas, al hacer scroll las páginas ya están dibujadas cuando aparecen; al saltar lejos (por ejemplo, desde el índice) se ve un marcador de carga hasta que la página está lista.
11. View → Zen mode (Shift+Alt+Z): con un proyecto abierto, deja solo el editor y la vista previa a pantalla completa; Esc o la barra que aparece al llevar el ratón al borde superior vuelven a la vista normal.
12. View → Editor extras ›: activa por ejemplo Indent guides y Rainbow brackets; aparecen las guías de sangría y los corchetes se colorean por nivel.
13. View → Floating outline: en un documento con títulos aparecen unas rayitas arriba a la izquierda de la vista previa; al pasar el ratón se ven los títulos y un clic lleva a cada uno.
14. Clic derecho en el editor sobre $x^2$: aparece el menú «Math»; «Make block equation» lo cambia a $ x^2 $ y «Copy as LaTeX» copia x^{2}. Sobre texto normal aparece «Text» (Bold, Heading ›…). Mayús+clic derecho abre el menú del navegador.
15. En el panel de proyectos (sin proyecto abierto), clic derecho en una carpeta: elige un color; la carpeta se tiñe en la cuadrícula y su icono en la lista (View → List view). «No color» lo quita. View → Folder names and colors desactiva estas mejoras.
16. Barra de la vista previa → botón de resolución (a la derecha de «Show preview in popup»): elige Draft; las páginas se ven más borrosas. Al volver a Quality, nítidas. En el mismo menú, Battery saver → On deja los niveles en gris y muestra «(battery)».
17. View → Pause preview: aparece una barra «Preview paused» sobre la vista previa; al editar el texto la vista previa no cambia; Resume la actualiza.
18. En un documento cuyos paquetes dan avisos, el panel Improve muestra «Ignore warnings in packages»; al marcarlo desaparecen del panel y del indicador de su botón.
File → Package versions… solo está activo en un proyecto publicado como paquete @local (File → Package project); en los demás aparece en gris a propósito.
```
