/* ============================================================================
 * TecnoRastreo - Motor de Base de Datos en el Navegador + Sincronización Opcional
 * 100% compatible con GitHub Pages (HTML + CSS + JS puro, sin Python ni C)
 *
 * Modos de almacenamiento:
 * 1. Local / Multi-pestaña en tiempo real: IndexedDB + BroadcastChannel (instantáneo)
 * 2. Nube multi-teléfono gratis (sin servidor propio): Firebase Realtime Database
 *    (solo pega tu URL de Firebase en Config -> Sincronización Nube)
 * ============================================================================ */

const TecnoDB = (() => {
  const DB_NAME = "TecnoRastreoDB_v2";
  const DB_VERSION = 1;
  const CFG_KEY = "tecnorastreo_cfg_v2";
  const CHANNEL_NAME = "tecnorastreo_live_3s";

  const DEFAULT_CFG = {
    lat: 16.75,
    lon: -93.11,
    radio_km: 2.0,
    nombre: "Rancho / Punto Central - Tecnoganadero",
    firebase_url: "" // Opcional: ej. https://tu-proyecto-default-rtdb.firebaseio.com
  };

  let dbPromise = null;
  const channel = ("BroadcastChannel" in window) ? new BroadcastChannel(CHANNEL_NAME) : null;

  function abrirDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains("telefonos")) {
          const sTel = db.createObjectStore("telefonos", { keyPath: "numero" });
          sTel.createIndex("fecha_registro", "fecha_registro", { unique: false });
        }
        if (!db.objectStoreNames.contains("ubicaciones")) {
          const sUb = db.createObjectStore("ubicaciones", { keyPath: "id", autoIncrement: true });
          sUb.createIndex("numero", "numero", { unique: false });
          sUb.createIndex("numero_fecha", ["numero", "id"], { unique: false });
        }
        if (!db.objectStoreNames.contains("control")) {
          db.createObjectStore("control", { keyPath: "numero" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function notificarCambio(evento) {
    if (channel) {
      try { channel.postMessage({ tipo: evento, ts: Date.now() }); } catch (_) {}
    }
  }

  function onCambio(cb) {
    if (channel) {
      channel.onmessage = (ev) => cb(ev.data);
    }
    window.addEventListener("storage", (ev) => {
      if (ev.key === CFG_KEY) cb({ tipo: "config" });
    });
  }

  function ahoraStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371.0;
    const toRad = (g) => (g * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function calcularAlerta(lat, lon, cfg) {
    const dist = haversine(Number(lat), Number(lon), Number(cfg.lat), Number(cfg.lon));
    const alerta = dist > Number(cfg.radio_km) ? 1 : 0;
    return { distancia_km: Number(dist.toFixed(4)), alerta };
  }

  function getConfig() {
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (!raw) return { ...DEFAULT_CFG };
      return { ...DEFAULT_CFG, ...JSON.parse(raw) };
    } catch (_) {
      return { ...DEFAULT_CFG };
    }
  }

  function cleanFirebaseUrl(url) {
    return String(url || "").trim().replace(/\/+$/, "");
  }

  async function setConfig(nuevaCfg) {
    const actual = getConfig();
    const merged = {
      ...actual,
      ...nuevaCfg,
      lat: Number(nuevaCfg.lat ?? actual.lat),
      lon: Number(nuevaCfg.lon ?? actual.lon),
      radio_km: Number(nuevaCfg.radio_km ?? actual.radio_km),
      nombre: String(nuevaCfg.nombre ?? actual.nombre).trim() || "Punto Central",
      firebase_url: cleanFirebaseUrl(nuevaCfg.firebase_url ?? actual.firebase_url)
    };
    localStorage.setItem(CFG_KEY, JSON.stringify(merged));
    notificarCambio("config");

    if (merged.firebase_url) {
      try {
        await fetch(`${merged.firebase_url}/config.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lat: merged.lat,
            lon: merged.lon,
            radio_km: merged.radio_km,
            nombre: merged.nombre
          })
        });
      } catch (_) {}
    }
    return merged;
  }

  async function syncConfigDesdeNube() {
    const cfg = getConfig();
    if (!cfg.firebase_url) return cfg;
    try {
      const r = await fetch(`${cfg.firebase_url}/config.json`);
      const data = await r.json();
      if (data && typeof data.lat === "number" && typeof data.lon === "number") {
        const actualizado = { ...cfg, ...data };
        localStorage.setItem(CFG_KEY, JSON.stringify(actualizado));
        return actualizado;
      }
    } catch (_) {}
    return cfg;
  }

  async function registrarTelefono({ nombre, numero, tipo = "Ganado (Collar / Teléfono)", collar_id = "" }) {
    const nom = String(nombre || "").trim();
    const num = String(numero || "").trim();
    if (!nom || !num) {
      return { ok: false, msg: "Falta nombre o número telefónico." };
    }

    const db = await abrirDB();
    const fecha = ahoraStr();
    const reg = {
      nombre: nom,
      numero: num,
      tipo: String(tipo || "Ganado (Collar / Teléfono)").trim(),
      collar_id: String(collar_id || "").trim(),
      fecha_registro: fecha
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(["telefonos", "control"], "readwrite");
      tx.objectStore("telefonos").put(reg);
      tx.objectStore("control").put({ numero: num, activo: true, actualizado: fecha });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    const cfg = getConfig();
    if (cfg.firebase_url) {
      try {
        await fetch(`${cfg.firebase_url}/telefonos/${encodeURIComponent(num)}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(reg)
        });
        await fetch(`${cfg.firebase_url}/control/${encodeURIComponent(num)}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activo: true, actualizado: fecha })
        });
      } catch (_) {}
    }

    notificarCambio("registro");
    return { ok: true, msg: "Registrado correctamente. Pulsa Iniciar envío cada 3s." };
  }

  async function setControl(numero, activo) {
    const num = String(numero || "").trim();
    if (!num) return;
    const db = await abrirDB();
    const estado = { numero: num, activo: Boolean(activo), actualizado: ahoraStr() };

    await new Promise((resolve, reject) => {
      const tx = db.transaction("control", "readwrite");
      tx.objectStore("control").put(estado);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    const cfg = getConfig();
    if (cfg.firebase_url) {
      try {
        await fetch(`${cfg.firebase_url}/control/${encodeURIComponent(num)}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(estado)
        });
      } catch (_) {}
    }
    notificarCambio("control");
  }

  async function getControl(numero) {
    const num = String(numero || "").trim();
    const cfg = getConfig();
    if (cfg.firebase_url) {
      try {
        const r = await fetch(`${cfg.firebase_url}/control/${encodeURIComponent(num)}.json`);
        const d = await r.json();
        if (d && typeof d.activo === "boolean") return d;
      } catch (_) {}
    }
    const db = await abrirDB();
    return new Promise((resolve) => {
      const tx = db.transaction("control", "readonly");
      const req = tx.objectStore("control").get(num);
      req.onsuccess = () => resolve(req.result || { numero: num, activo: true });
      req.onerror = () => resolve({ numero: num, activo: true });
    });
  }

  async function guardarUbicacion({ numero, nombre = "", collar_id = "", lat, lon, precision = 0, velocidad = 0 }) {
    const num = String(numero || "").trim();
    if (!num) return { ok: false, msg: "Falta el número." };

    const ctrl = await getControl(num);
    if (ctrl && ctrl.activo === false) {
      return { ok: false, pausado: true, msg: "Rastreo pausado por el Administrador." };
    }

    const cfg = await syncConfigDesdeNube();
    const { distancia_km, alerta } = calcularAlerta(lat, lon, cfg);
    const fecha = ahoraStr();

    const punto = {
      numero: num,
      nombre: String(nombre || "").trim(),
      collar_id: String(collar_id || "").trim(),
      lat: Number(lat),
      lon: Number(lon),
      precision: Number(precision || 0),
      velocidad: Number(velocidad || 0),
      fecha,
      distancia_km,
      alerta
    };

    const db = await abrirDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["ubicaciones", "telefonos"], "readwrite");
      tx.objectStore("ubicaciones").add(punto);
      const sTel = tx.objectStore("telefonos");
      const getReq = sTel.get(num);
      getReq.onsuccess = () => {
        if (!getReq.result && punto.nombre) {
          sTel.put({
            nombre: punto.nombre,
            numero: num,
            tipo: "Ganado (Collar / Teléfono)",
            collar_id: punto.collar_id,
            fecha_registro: fecha
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (cfg.firebase_url) {
      try {
        await fetch(`${cfg.firebase_url}/ultimas/${encodeURIComponent(num)}.json`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(punto)
        });
        await fetch(`${cfg.firebase_url}/historial/${encodeURIComponent(num)}.json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(punto)
        });
      } catch (_) {}
    }

    notificarCambio("ubicacion");
    return {
      ok: true,
      fecha,
      distancia_km,
      alerta: Boolean(alerta),
      radio_km: cfg.radio_km
    };
  }

  async function obtenerEstadoGeneral() {
    const cfg = await syncConfigDesdeNube();

    // Si hay Firebase configurado, leemos directo de la nube para ver todos los teléfonos en tiempo real
    if (cfg.firebase_url) {
      try {
        const [rTel, rUlt, rCtrl] = await Promise.all([
          fetch(`${cfg.firebase_url}/telefonos.json`),
          fetch(`${cfg.firebase_url}/ultimas.json`),
          fetch(`${cfg.firebase_url}/control.json`)
        ]);
        const tels = (await rTel.json()) || {};
        const ults = (await rUlt.json()) || {};
        const ctrls = (await rCtrl.json()) || {};

        const numeros = new Set([...Object.keys(tels), ...Object.keys(ults)]);
        const dispositivos = [];
        numeros.forEach((num) => {
          const t = tels[num] || { nombre: num, numero: num, tipo: "Ganado" };
          const u = ults[num] || null;
          const c = ctrls[num] || { activo: true };
          let dist = null;
          let alerta = 0;
          if (u && typeof u.lat === "number" && typeof u.lon === "number") {
            const calc = calcularAlerta(u.lat, u.lon, cfg);
            dist = calc.distancia_km;
            alerta = calc.alerta;
          }
          dispositivos.push({
            ...t,
            lat: u ? u.lat : null,
            lon: u ? u.lon : null,
            precision: u ? u.precision : null,
            fecha: u ? u.fecha : null,
            distancia_km: dist,
            alerta,
            compartiendo: c.activo !== false
          });
        });
        return { centro: cfg, dispositivos };
      } catch (_) {}
    }

    // Modo local IndexedDB
    const db = await abrirDB();
    const [telefonos, controles, ubicaciones] = await Promise.all([
      new Promise((res) => {
        const req = db.transaction("telefonos", "readonly").objectStore("telefonos").getAll();
        req.onsuccess = () => res(req.result || []);
      }),
      new Promise((res) => {
        const req = db.transaction("control", "readonly").objectStore("control").getAll();
        req.onsuccess = () => res(req.result || []);
      }),
      new Promise((res) => {
        const req = db.transaction("ubicaciones", "readonly").objectStore("ubicaciones").getAll();
        req.onsuccess = () => res(req.result || []);
      })
    ]);

    const mapaCtrl = new Map(controles.map((c) => [c.numero, c.activo !== false]));
    const ultimasPorNum = new Map();
    for (const u of ubicaciones) {
      const prev = ultimasPorNum.get(u.numero);
      if (!prev || u.id > prev.id) {
        ultimasPorNum.set(u.numero, u);
      }
    }

    const dispositivos = telefonos.map((t) => {
      const u = ultimasPorNum.get(t.numero);
      let dist = null;
      let alerta = 0;
      if (u && typeof u.lat === "number" && typeof u.lon === "number") {
        const calc = calcularAlerta(u.lat, u.lon, cfg);
        dist = calc.distancia_km;
        alerta = calc.alerta;
      }
      return {
        ...t,
        lat: u ? u.lat : null,
        lon: u ? u.lon : null,
        precision: u ? u.precision : null,
        fecha: u ? u.fecha : null,
        distancia_km: dist,
        alerta,
        compartiendo: mapaCtrl.has(t.numero) ? mapaCtrl.get(t.numero) : true
      };
    });

    return { centro: cfg, dispositivos };
  }

  async function obtenerHistorial(numero) {
    const num = String(numero || "").trim();
    if (!num) return [];
    const cfg = getConfig();

    if (cfg.firebase_url) {
      try {
        const r = await fetch(`${cfg.firebase_url}/historial/${encodeURIComponent(num)}.json`);
        const obj = await r.json();
        if (obj && typeof obj === "object") {
          return Object.values(obj)
            .map((p) => {
              const calc = calcularAlerta(p.lat, p.lon, cfg);
              return { ...p, distancia_km: calc.distancia_km, alerta: calc.alerta };
            })
            .reverse();
        }
      } catch (_) {}
    }

    const db = await abrirDB();
    const todos = await new Promise((res) => {
      const idx = db.transaction("ubicaciones", "readonly").objectStore("ubicaciones").index("numero");
      const req = idx.getAll(num);
      req.onsuccess = () => res(req.result || []);
    });

    return todos
      .sort((a, b) => b.id - a.id)
      .map((p) => {
        const calc = calcularAlerta(p.lat, p.lon, cfg);
        return { ...p, distancia_km: calc.distancia_km, alerta: calc.alerta };
      });
  }

  async function limpiarHistorial(numero) {
    const num = String(numero || "").trim();
    if (!num) return;
    const db = await abrirDB();
    await new Promise((resolve) => {
      const tx = db.transaction("ubicaciones", "readwrite");
      const store = tx.objectStore("ubicaciones");
      const req = store.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          if (cursor.value.numero === num) cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
    });

    const cfg = getConfig();
    if (cfg.firebase_url) {
      try {
        await fetch(`${cfg.firebase_url}/historial/${encodeURIComponent(num)}.json`, { method: "DELETE" });
        await fetch(`${cfg.firebase_url}/ultimas/${encodeURIComponent(num)}.json`, { method: "DELETE" });
      } catch (_) {}
    }
    notificarCambio("historial");
  }

  return {
    getConfig,
    setConfig,
    registrarTelefono,
    setControl,
    getControl,
    guardarUbicacion,
    obtenerEstadoGeneral,
    obtenerHistorial,
    limpiarHistorial,
    onCambio
  };
})();
