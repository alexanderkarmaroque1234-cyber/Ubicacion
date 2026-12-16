# TecnoRastreo GPS (100% Web • HTML + CSS + JavaScript)

Aplicación web estática de rastreo en tiempo real **cada 3 segundos** para monitoreo de ganado / collares (Prototipo 2 de **Tecnoganadero**), lista para subir directamente a **GitHub** y publicar con **GitHub Pages** sin necesidad de Python, C ni servidores backend.

## Archivos del proyecto
- `index.html`: Pantalla principal y configuración opcional de sincronización en nube.
- `telefono.html`: Vista del teléfono / collar que envía la ubicación GPS cada 3 segundos.
- `admin.html`: Panel administrador con mapa satelital en vivo, geocerca, alertas sonoras, dibujo de ruta e historial completo exportable a CSV.
- `app.js`: Motor de base de datos local (`IndexedDB` + `BroadcastChannel`) y soporte opcional para **Firebase Realtime Database**.
- `styles.css`: Hoja de estilos responsiva.

## Cómo subirlo a GitHub y activarlo en GitHub Pages
1. Crea un repositorio nuevo en GitHub (por ejemplo, `TecnoRastreo`).
2. Sube los 5 archivos (`index.html`, `telefono.html`, `admin.html`, `app.js`, `styles.css` y `README.md`) a la raíz del repositorio.
3. Ve a **Settings → Pages** en tu repositorio de GitHub.
4. En **Branch**, selecciona `main` y carpeta `/ (root)`, y pulsa **Save**.
5. En unos segundos tendrás tu enlace HTTPS listo (necesario para que los navegadores móviles permitan el uso del GPS).
