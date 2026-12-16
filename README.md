
# TecnoRastreo - GPS Tiempo Real por Número Telefónico

## Qué hace
- Registra teléfonos por **nombre + número telefónico** en base de datos SQLite (`tecnorastreo.db`)
- El teléfono comparte su ubicación con 1 clic (geolocalización del navegador)
- El administrador ve en mapa todos los teléfonos en **tiempo real** (cada 5 seg)
- Guarda **historial** de ubicaciones en la BD
- Administrador elige **punto central** y radio (por defecto 2 km)
- Si un teléfono pasa los 2 km -> **ALERTA ROJA + sonido**, si está dentro -> monitoreo normal verde

## Cómo usar en VS Code
1. Abrir carpeta `TecnoRastreo` en VS Code
2. Terminal: `pip install -r requirements.txt`
3. Terminal: `python app.py`
4. Abrir `http://127.0.0.1:5000`

## Páginas
- `/` Inicio
- `/telefono` Vista del teléfono: pone su nombre y número, pulsa Compartir Ubicación
- `/admin` Vista administrador: mapa, lista, alertas, elegir punto central haciendo clic en mapa o buscando

## Subir a GitHub
```
git init
git add .
git commit -m "TecnoRastreo v1"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/TecnoRastreo.git
git push -u origin main
```
Nota: GitHub Pages NO corre Python. Para que funcione en línea usa Render / Railway / PythonAnywhere. En local funciona completo.
