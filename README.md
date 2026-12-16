# TecnoRastreo GPS (100% Web • HTML + CSS + JavaScript + Supabase)

Aplicación web estática de rastreo en tiempo real **cada 3 segundos** para monitoreo de ganado / collares (Prototipo 2 de **Tecnoganadero**), lista para subir directamente a **GitHub** y publicar con **GitHub Pages**, usando **Supabase** (PostgreSQL en la nube) para sincronizar varios teléfonos en tiempo real.

## Archivos del proyecto
- `index.html`: Pantalla principal, configuración de conexión a **Supabase** y copiador de SQL.
- `telefono.html`: Vista del teléfono / collar que envía la ubicación GPS cada 3 segundos.
- `admin.html`: Panel administrador con mapa satelital en vivo, geocerca, alertas sonoras, dibujo de ruta e historial completo exportable a CSV.
- `app.js`: Motor de base de datos en **Supabase** (vía REST API) con respaldo local en `IndexedDB`.
- `styles.css`: Hoja de estilos responsiva.
- `supabase_setup.sql`: Script SQL para crear las 3 tablas (`tr_telefonos`, `tr_ubicaciones`, `tr_config`) en Supabase.

## Pasos rápidos de configuración
1. **En Supabase:** crea un proyecto gratuito, abre **SQL Editor**, pega el contenido de `supabase_setup.sql` y pulsa **Run**.
2. **Obtén tus llaves en Supabase:** ve a **Project Settings → API** y copia tu **Project URL** y tu **Anon Public Key**.
3. **En GitHub Pages:** sube todos los archivos de esta carpeta a la raíz de tu repositorio y activa **Settings → Pages → Branch: main / (root)**.
4. Abre tu página publicada en `index.html`, pega la **Project URL** y la **Anon Public Key** de Supabase y pulsa **Guardar conexión Supabase**.
