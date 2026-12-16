# TecnoRastreo - Rastreo en tiempo real por número telefónico
# Requisitos: pip install flask
# Ejecutar: python3 app.py  -> abrir http://127.0.0.1:5000
# Páginas: / = inicio | /telefono = compartir ubicación | /admin = mapa en vivo

import sqlite3, math
from datetime import datetime
from flask import Flask, request, jsonify, render_template, g

app = Flask(__name__)
DB = "tecnorastreo.db"
ADMIN_PASS = "tecnoganadero"

# ---------------- BASE DE DATOS ----------------
def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB)
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close(e):
    d = g.pop("db", None)
    if d: d.close()

def init():
    con = sqlite3.connect(DB); c = con.cursor()
    # Teléfonos registrados por nombre + número
    c.execute("CREATE TABLE IF NOT EXISTS telefonos(id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT, numero TEXT UNIQUE, tipo TEXT, fecha_registro TEXT)")
    # Historial de ubicaciones
    c.execute("CREATE TABLE IF NOT EXISTS ubicaciones(id INTEGER PRIMARY KEY AUTOINCREMENT, numero TEXT, lat REAL, lon REAL, precision REAL, fecha TEXT, distancia_km REAL, alerta INTEGER)")
    # Punto central + radio (por defecto 2 km)
    c.execute("CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, lat REAL, lon REAL, radio_km REAL, nombre TEXT)")
    c.execute("INSERT OR IGNORE INTO config(id,lat,lon,radio_km,nombre) VALUES(1,16.75,-93.11,2.0,'Punto Central - TecNM Tuxtla')")
    # MEJORA 1: Control de compartir continuo - si está en 1 sigue mandando, si está en 0 está pausado
    c.execute("CREATE TABLE IF NOT EXISTS control_compartir(numero TEXT PRIMARY KEY, activo INTEGER, actualizado TEXT)")
    con.commit(); con.close()

def haversine(lat1, lon1, lat2, lon2):
    """Distancia en km entre 2 puntos GPS"""
    R = 6371.0
    dlat = math.radians(lat2 - lat1); dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat/2)**2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon/2)**2
    return 2 * R * math.asin(math.sqrt(a))

def calcular_alerta(lat, lon, centro):
    """MEJORA 2: Siempre calcula con el centro ACTUAL, nunca con la distancia vieja guardada"""
    dist = haversine(lat, lon, centro["lat"], centro["lon"])
    return round(dist, 3), (1 if dist > centro["radio_km"] else 0)

# ---------------- PÁGINAS ----------------
@app.route("/")
def index(): return render_template("index.html")
@app.route("/admin")
def admin(): return render_template("admin.html")
@app.route("/telefono")
def telefono(): return render_template("telefono.html")

# ---------------- REGISTRO ----------------
@app.route("/api/registrar", methods=["POST"])
def registrar():
    d = request.get_json(force=True)
    nombre = d.get("nombre","").strip(); numero = d.get("numero","").strip(); tipo = d.get("tipo","Ganado / Persona")
    if not nombre or not numero:
        return jsonify({"ok":False,"msg":"Falta nombre o número"}), 400
    try:
        db().execute("INSERT INTO telefonos(nombre,numero,tipo,fecha_registro) VALUES(?,?,?,?)",
                     (nombre, numero, tipo, datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
        # Al registrarse, queda en modo compartiendo
        db().execute("INSERT OR REPLACE INTO control_compartir(numero,activo,actualizado) VALUES(?,?,?)",
                     (numero, 1, datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
        db().commit()
    except sqlite3.IntegrityError:
        return jsonify({"ok":False,"msg":"Ese número ya está registrado"})
    return jsonify({"ok":True,"msg":"Registrado. Ahora pulsa Compartir ubicación."})

@app.route("/api/telefonos")
def telefonos():
    rows = db().execute("SELECT * FROM telefonos ORDER BY id DESC").fetchall()
    return jsonify([dict(r) for r in rows])

# ---------------- PUNTO CENTRAL ----------------
@app.route("/api/centro")
def centro():
    r = db().execute("SELECT * FROM config WHERE id=1").fetchone()
    return jsonify(dict(r))

@app.route("/api/centro", methods=["POST"])
def set_centro():
    d = request.get_json(force=True)
    lat = float(d["lat"]); lon = float(d["lon"]); radio = float(d.get("radio_km", 2.0))
    db().execute("UPDATE config SET lat=?,lon=?,radio_km=?,nombre=? WHERE id=1",
                 (lat, lon, radio, d.get("nombre","Punto Central")))
    db().commit()
    # MEJORA 3: Al mover el centro, actualiza la alerta de la última ubicación de cada teléfono
    # Así no queda distancia vieja y la alerta salta al instante
    ultimas = db().execute("SELECT numero,lat,lon FROM ubicaciones WHERE id IN (SELECT MAX(id) FROM ubicaciones GROUP BY numero)").fetchall()
    for u in ultimas:
        if u["lat"] is None: continue
        dist, alerta = calcular_alerta(u["lat"], u["lon"], {"lat":lat,"lon":lon,"radio_km":radio})
        db().execute("UPDATE ubicaciones SET distancia_km=?, alerta=? WHERE id=(SELECT MAX(id) FROM ubicaciones WHERE numero=?)",
                     (dist, alerta, u["numero"]))
    db().commit()
    return jsonify({"ok":True,"lat":lat,"lon":lon,"radio_km":radio})

# ---------------- CONTROL COMPARTIR CONTINUO ----------------
@app.route("/api/control", methods=["POST"])
def control():
    """El teléfono o el admin pueden pausar / reanudar. activo=1 sigue, activo=0 pausa."""
    d = request.get_json(force=True)
    numero = d.get("numero"); activo = int(d.get("activo", 1))
    db().execute("INSERT OR REPLACE INTO control_compartir(numero,activo,actualizado) VALUES(?,?,?)",
                 (numero, activo, datetime.now().strftime("%Y-%m-%d %H:%M:%S")))
    db().commit()
    return jsonify({"ok":True,"activo":bool(activo),"msg":"Pausado" if activo==0 else "Compartiendo"})

@app.route("/api/control/<numero>")
def get_control(numero):
    r = db().execute("SELECT * FROM control_compartir WHERE numero=?", (numero,)).fetchone()
    if not r: return jsonify({"activo":True})
    return jsonify({"activo":bool(r["activo"]), "actualizado":r["actualizado"]})

# ---------------- UBICACIÓN EN TIEMPO REAL ----------------
@app.route("/api/ubicacion", methods=["POST"])
def ubicacion():
    d = request.get_json(force=True)
    numero = d.get("numero")
    try:
        lat = float(d["lat"]); lon = float(d["lon"]); prec = float(d.get("precision", 0))
    except:
        return jsonify({"ok":False,"msg":"Coordenadas inválidas"}), 400

    # MEJORA 4: Si el admin lo pausó, no guardar ubicación
    ctrl = db().execute("SELECT activo FROM control_compartir WHERE numero=?", (numero,)).fetchone()
    if ctrl and ctrl["activo"] == 0:
        return jsonify({"ok":False,"pausado":True,"msg":"Pausado por el Admin"})

    cfg = db().execute("SELECT * FROM config WHERE id=1").fetchone()
    dist, alerta = calcular_alerta(lat, lon, cfg)
    db().execute("INSERT INTO ubicaciones(numero,lat,lon,precision,fecha,distancia_km,alerta) VALUES(?,?,?,?,?,?,?)",
                 (numero, lat, lon, prec, datetime.now().strftime("%Y-%m-%d %H:%M:%S"), dist, alerta))
    db().commit()
    # MEJORA 5: El teléfono también sabe al instante si está fuera
    return jsonify({"ok":True,"distancia_km":dist,"alerta":bool(alerta),"radio_km":cfg["radio_km"],
                    "mensaje":"🚨 FUERA DE RANGO - Pasaste los 2 km" if alerta else "🟢 Dentro del rango"})

# ---------------- ADMIN: ÚLTIMAS + ALERTAS ----------------
@app.route("/api/ultimas")
def ultimas():
    # MEJORA 6: Recalcular siempre con centro actual, no usar distancia guardada
    rows = db().execute("""
    SELECT t.nombre,t.numero,t.tipo,u.lat,u.lon,u.fecha,u.precision
    FROM telefonos t LEFT JOIN ubicaciones u ON u.id=(SELECT id FROM ubicaciones WHERE numero=t.numero ORDER BY id DESC LIMIT 1)
    ORDER BY t.id
    """).fetchall()
    cfg = db().execute("SELECT * FROM config WHERE id=1").fetchone()
    dispositivos = []
    for r in rows:
        d = dict(r)
        # Estado de compartir
        ctrl = db().execute("SELECT activo FROM control_compartir WHERE numero=?", (d["numero"],)).fetchone()
        d["compartiendo"] = True if not ctrl else bool(ctrl["activo"])
        if d["lat"] is not None:
            dist, alerta = calcular_alerta(d["lat"], d["lon"], cfg)
            d["distancia_km"] = dist; d["alerta"] = alerta
        else:
            d["distancia_km"] = None; d["alerta"] = 0
        dispositivos.append(d)
    return jsonify({"centro":dict(cfg),"dispositivos":dispositivos})

@app.route("/api/alertas")
def alertas():
    cfg = db().execute("SELECT * FROM config WHERE id=1").fetchone()
    rows = db().execute("""
    SELECT u.*,t.nombre FROM ubicaciones u LEFT JOIN telefonos t ON t.numero=u.numero
    WHERE u.id IN (SELECT MAX(id) FROM ubicaciones GROUP BY numero) ORDER BY u.id DESC
    """).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        if d["lat"] is not None:
            dist, alerta = calcular_alerta(d["lat"], d["lon"], cfg)
            d["distancia_km"] = dist; d["alerta"] = alerta
            if alerta == 1: out.append(d)
    return jsonify(out)

# ---------------- HISTORIAL ----------------
@app.route("/api/historial/<numero>")
def historial(numero):
    rows = db().execute("SELECT * FROM ubicaciones WHERE numero=? ORDER BY id DESC LIMIT 200", (numero,)).fetchall()
    return jsonify([dict(r) for r in rows])

@app.route("/api/historial_completo/<numero>")
def historial_completo(numero):
    """MEJORA 7: Historial completo en vivo - hasta 500 puntos, recalculado con centro actual"""
    limit = int(request.args.get("limit", 500))
    rows = db().execute("SELECT * FROM ubicaciones WHERE numero=? ORDER BY id DESC LIMIT ?", (numero, limit)).fetchall()
    cfg = db().execute("SELECT * FROM config WHERE id=1").fetchone()
    out = []
    for r in rows:
        d = dict(r)
        if d["lat"] is not None:
            dist, alerta = calcular_alerta(d["lat"], d["lon"], cfg)
            d["distancia_km"] = dist; d["alerta"] = alerta
        out.append(d)
    return jsonify(out)

@app.route("/api/historial_vivo")
def historial_vivo():
    """MEJORA 8: Últimos 50 movimientos de TODOS, para el feed que cambia cada 5 seg"""
    rows = db().execute("SELECT u.*,t.nombre FROM ubicaciones u LEFT JOIN telefonos t ON t.numero=u.numero ORDER BY u.id DESC LIMIT 50").fetchall()
    cfg = db().execute("SELECT * FROM config WHERE id=1").fetchone()
    out = []
    for r in rows:
        d = dict(r)
        if d["lat"] is not None:
            dist, alerta = calcular_alerta(d["lat"], d["lon"], cfg)
            d["distancia_km"] = dist; d["alerta"] = alerta
        out.append(d)
    return jsonify({"centro":dict(cfg),"movimientos":out})

if __name__ == "__main__":
    init()
    print("✅ TecnoRastreo en http://127.0.0.1:5000  |  Admin: /admin  |  Teléfono: /telefono")
    app.run(host="0.0.0.0", port=5000, debug=True)