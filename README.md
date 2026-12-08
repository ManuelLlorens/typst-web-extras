# Typst Web Extras

Extensión de Chrome (Manifest V3) que añade funciones al editor web de Typst (<https://typst.app>).

## Funciones

- **Edit → Format** (`Shift-Alt-F`): formatea el código con [typstyle](https://github.com/typstyle-rs/typstyle) (WebAssembly, se ejecuta en local, sin enviar el código a ningún servidor).
  - Sin selección: formatea el documento entero.
  - Con selección: formatea solo la selección. typstyle puede ampliarla hasta los nodos sintácticos completos que la contienen.
  - Solo se aplica a archivos `.typ`. Si hay errores de sintaxis no cambia nada y muestra un aviso.
  - Se puede deshacer con `Ctrl-Z`.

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
| `src/background.js` | Service worker (módulo) | Carga typstyle (WASM) bajo demanda y formatea el texto. |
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
