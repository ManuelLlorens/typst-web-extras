# Política de privacidad — Typst Web Extras

_Última actualización: 13 de diciembre de 2026 (versión 0.8.1)_

Typst Web Extras es una extensión de Chrome que añade funciones al editor web de Typst (<https://typst.app>). No es un producto oficial de Typst ni está afiliada a Typst GmbH. Su código es abierto: <https://github.com/ManuelLlorens/typst-web-extras>.

## Resumen

La extensión **no recoge, no guarda y no envía a ningún servidor propio** datos personales ni el contenido de tus documentos. No tiene analítica, publicidad ni seguimiento, y no vende ni comparte datos con terceros.

## Qué hace con tus datos

| Función | Qué datos usa | Dónde se procesan |
|---|---|---|
| **Format** | El texto del documento abierto. | En tu navegador, con typstyle (WebAssembly incluido en la extensión). El texto no sale del dispositivo. |
| **Check package updates** (`@preview`) | Los nombres y versiones de los paquetes importados en el documento. | La página de typst.app descarga el índice público completo de `packages.typst.org` (sin cookies, como hace la propia app) y la extensión compara las versiones en tu navegador. Para enlazar el registro de cambios de un paquete desactualizado, consulta si existe un archivo `CHANGELOG.md` en `raw.githubusercontent.com` (en el repositorio público `typst/packages` o en el repositorio público del autor del paquete). Esas peticiones incluyen el nombre del paquete en la URL. |
| **Check package updates** (`@local`) | La lista de tus paquetes privados de typst.app y el identificador del proyecto abierto. | La extensión hace la petición a `api.typst.app` desde la página de typst.app, de modo que el navegador la acompaña de tu sesión, igual que hace el autocompletado del editor. La extensión no lee ni guarda tus cookies ni tus credenciales, y la respuesta solo se usa para el informe. |
| **Versiones de paquetes** (Compare, All versions) | El nombre y las versiones del paquete elegido. | La lista de versiones sale del mismo índice de paquetes. Los archivos de cada versión se descargan desde la página: de `packages.typst.org` (`@preview`) o de `api.typst.app` con tu sesión (`@local`). Se comparan, descomprimen y empaquetan en ZIP en tu navegador, y solo se guardan en tu equipo si eliges descargarlos. |
| **File → Package versions** | La lista de versiones publicadas desde el proyecto abierto. | Al abrir un proyecto y el menú File, la extensión pregunta a `api.typst.app` (con tu sesión, como hace la propia página) qué paquetes se han publicado desde ese proyecto, para mostrar u ocultar la opción. Para comparar con el proyecto actual, lo lee con File → Backup project, en memoria. |
| **Menú contextual del editor** | El texto alrededor del puntero, para saber si es texto, código o matemáticas. | En tu navegador. Cortar, copiar, pegar y «Copy as LaTeX» usan el portapapeles solo cuando eliges esa opción; nada se envía fuera. |
| **Go to definition** | El nombre bajo el puntero y la posición en el archivo. | Lo resuelve el compilador de Typst que ya funciona en tu navegador. Si la definición está en un paquete, se descarga ese paquete como en «Versiones de paquetes»; si es de la biblioteca estándar, se descarga su página pública de la documentación de typst.app (sin cookies) y se muestra sin sus scripts. El código se colorea en tu navegador. |
| **Next / Previous problem** | Los errores y avisos que ya muestra typst.app. | En tu navegador; nada se envía. |
| **Battery saver «When on battery»** | Si el ordenador está enchufado o funciona con batería (API Battery Status del navegador). | Se lee en la página para activar o desactivar el modo; no se guarda ni se envía. |
| **Upload folder / Upload ZIP** | Los archivos que eliges. | Se leen (y, si es un ZIP, se descomprimen) en tu navegador y se entregan al diálogo de subida de typst.app. Los sube typst.app a tu proyecto cuando confirmas. Antes, para poder guardar una copia de lo que se sobrescribe, la extensión pide a typst.app la copia de seguridad del proyecto (File → Backup project) y la lee en memoria; solo se guarda en tu equipo si eliges descargarla. |

La extensión guarda sus preferencias de visualización (modo compacto, opciones del menú View, menú contextual, protección al subir archivos…) en el `localStorage` de typst.app, en tu navegador, con claves que empiezan por `typstext:`.

Los **colores de carpeta** que eliges se guardan en `chrome.storage.sync`: el identificador interno de la carpeta en typst.app (no su nombre ni su contenido) y el color elegido. Chrome los sincroniza con tu perfil de Google si tienes activada la sincronización, para verlos en tus otros equipos. La extensión no los envía a ningún otro sitio. No usa cookies propias. El índice de paquetes se guarda solo en memoria, unos minutos, para no descargarlo en cada consulta.

## Servicios de terceros

- **typst.app / api.typst.app / packages.typst.org** (Typst GmbH): el servicio que ya usas. Consulta su política de privacidad.
- **raw.githubusercontent.com** (GitHub): solo para comprobar si existe un registro de cambios público de un paquete.

## Permisos

- Acceso a `https://typst.app/*`: para añadir las opciones al editor.
- `storage`: para guardar y sincronizar los colores de carpeta.
- Acceso a `https://raw.githubusercontent.com/*`: para localizar el registro de cambios de los paquetes.

## Cambios y contacto

Esta política se publica en <https://manuelllorens.github.io/typst-web-extras/privacy/>. Si cambia, se actualizará esta página y su fecha. Para cualquier duda, abre una incidencia en el repositorio del proyecto: <https://github.com/ManuelLlorens/typst-web-extras/issues>.

---

# Privacy policy — Typst Web Extras (English)

_Last updated: 13 December 2026 (version 0.8.1)_

Typst Web Extras is a Chrome extension that adds features to the Typst web editor (<https://typst.app>). It is not an official Typst product and is not affiliated with Typst GmbH. Its source code is open: <https://github.com/ManuelLlorens/typst-web-extras>.

## Summary

The extension **does not collect, store or send personal data or the content of your documents to any server of its own**. It has no analytics, ads or tracking, and it does not sell or share data with third parties.

## What it does with your data

| Feature | Data used | Where it is processed |
|---|---|---|
| **Format** | The text of the open document. | In your browser, with typstyle (WebAssembly bundled with the extension). The text never leaves your device. |
| **Check package updates** (`@preview`) | The names and versions of the packages imported in the document. | The typst.app page downloads the complete public index from `packages.typst.org` (without cookies, as the app itself does) and the extension compares versions in your browser. To link the changelog of an outdated package, it checks whether a `CHANGELOG.md` file exists on `raw.githubusercontent.com` (in the public `typst/packages` repository or in the package author's public repository). Those requests include the package name in the URL. |
| **Check package updates** (`@local`) | The list of your private typst.app packages and the ID of the open project. | The extension sends the request to `api.typst.app` from within the typst.app page, so the browser attaches your session, just as the editor's autocompletion does. The extension does not read or store your cookies or credentials, and the response is only used for the report. |
| **Package versions** (Compare, All versions) | The name and versions of the chosen package. | The list of versions comes from the same package index. The files of each version are downloaded from within the page: from `packages.typst.org` (`@preview`) or from `api.typst.app` with your session (`@local`). They are compared, decompressed and zipped in your browser, and saved on your computer only if you choose to download them. |
| **File → Package versions** | The list of versions published from the open project. | When you open a project and the File menu, the extension asks `api.typst.app` (with your session, as the page itself does) which packages were published from that project, to show or hide the entry. To compare with the current project, it reads it with File → Backup project, in memory. |
| **Editor context menu** | The text around the pointer, to tell text, code and math apart. | In your browser. Cut, copy, paste and "Copy as LaTeX" use the clipboard only when you pick that option; nothing is sent anywhere. |
| **Go to definition** | The name under the pointer and its position in the file. | Resolved by Typst's compiler, which already runs in your browser. If the definition is in a package, that package is downloaded as in "Package versions"; if it is in the standard library, its public documentation page on typst.app is downloaded (without cookies) and shown without its scripts. The code is coloured in your browser. |
| **Next / Previous problem** | The errors and warnings typst.app already shows. | In your browser; nothing is sent. |
| **Battery saver "When on battery"** | Whether the computer is plugged in or on battery (the browser's Battery Status API). | Read in the page to turn the mode on or off; neither stored nor sent. |
| **Upload folder / Upload ZIP** | The files you choose. | They are read (and, for a ZIP, decompressed) in your browser and handed to typst.app's own upload dialog. typst.app uploads them to your project when you confirm. Before that, so it can keep a copy of what will be overwritten, the extension asks typst.app for the project backup (File → Backup project) and reads it in memory; it is saved on your computer only if you choose to download it. |

The extension keeps its display preferences (compact layout, View menu options, context menu, upload protection…) in typst.app's `localStorage`, in your browser, under keys that start with `typstext:`.

The **folder colors** you choose are stored in `chrome.storage.sync`: the folder's internal typst.app ID (not its name or contents) and the chosen color. Chrome syncs them with your Google profile if sync is on, so they show on your other computers. The extension sends them nowhere else. It uses no cookies of its own. The package index is kept in memory only, for a few minutes, so it is not downloaded on every check.

## Third-party services

- **typst.app / api.typst.app / packages.typst.org** (Typst GmbH): the service you already use. See its privacy policy.
- **raw.githubusercontent.com** (GitHub): only to check whether a package has a public changelog.

## Permissions

- Access to `https://typst.app/*`: to add the options to the editor.
- `storage`: to keep and sync folder colors.
- Access to `https://raw.githubusercontent.com/*`: to find package changelogs.

## Changes and contact

This policy is published at <https://manuelllorens.github.io/typst-web-extras/privacy/>. If it changes, this page and its date will be updated. For any question, open an issue in the project repository: <https://github.com/ManuelLlorens/typst-web-extras/issues>.
