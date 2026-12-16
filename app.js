/* ============================================================================
 * TecnoRastreo - Motor directo en Supabase (sin formulario visible de nube)
 * 100% compatible con GitHub Pages (HTML + CSS + JS puro)
 * ============================================================================ */

const TecnoDB = (() => {
  const DB_NAME = "TecnoRastreoDB_Supabase_v2";
  const DB_VERSION = 1;
  const CFG_KEY = "tecnorastreo_cfg_supabase_v2";
  const CHANNEL_NAME = "tecnorastreo_live_3s";

  // CONFIGURA AQUÍ TU PROYECTO DE SUPABASE
  const SUPABASE_CONFIG = {
    url: "https://idfgcyhdnvgqzgdmlobm.supabase.co",
    anonKey: "sb_publishable_tCE7KbhTPRF68dby7dEOEg_V1q3ViwN"
  };

  const DEFAULT_CFG = {
    lat: 16.75,
    lon: -93.11,
    radio_km: 2.0,
    nombre: "Rancho / Punto Central - Tecnoganadero",
    supabase_url: SUPABASE_CONFIG.url,
    supabase_key: SUPABASE_CONFIG.anonKey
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

  function cleanUrl(url) {
    return String(url || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/i, "");
  }

  function getConfig() {
    const hardcodedUrl = cleanUrl(SUPABASE_CONFIG.url);
    const hardcodedKey = String(SUPABASE_CONFIG.anonKey || "").trim();
    try {
      const raw = localStorage.getItem(CFG_KEY);
      const saved = raw ? JSON.parse(raw) : {};
      return {
        ...DEFAULT_CFG,
        ...saved,
        supabase_url: hardcodedUrl || cleanUrl(saved.supabase_url || ""),
        supabase_key: hardcodedKey || String(saved.supabase_key || "").trim()
      };
    } catch (_) {
      return {
        ...DEFAULT_CFG,
        supabase_url: hardcodedUrl,
        supabase_key: hardcodedKey
      };
    }
  }

  function tieneSupabase(cfg = getConfig()) {
    return Boolean(cfg.supabase_url && cfg.supabase_key);
  }

  async function sbFetch(path, options = {}, cfgOverride = null) {
    const cfg = cfgOverride || getConfig();
    if (!tieneSupabase(cfg)) return null;

    const baseUrl = cleanUrl(cfg.supabase_url);
    const headers = {
      apikey: cfg.supabase_key,
      Authorization: `Bearer ${cfg.supabase_key}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    };

    const res = await fetch(`${baseUrl}/rest/v1/${path}`, {
      ...options,
      headers
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw new Error(`Supabase HTTP ${res.status}: ${errTxt}`);
    }

    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  async function setConfig(nuevaCfg) {
    const actual = getConfig();
    const merged = {
      ...actual,
      ...nuevaCfg,
      lat: Number(nuevaCfg.lat ?? actual.lat),
      lon: Number(nuevaCfg.lon ?? actual.lon),
      radio_km: Number(nuevaCfg.radio_km ?? actual.radio_km),
      nombre: String(nuevaCfg.nombre ?? actual.nombre).trim() || "Punto Central"
    };
    localStorage.setItem(CFG_KEY, JSON.stringify(merged));
    notificarCambio("config");

    if (tieneSupabase(merged)) {
      try {
        await sbFetch(
          "tr_config?on_conflict=id",
          {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify({
              id: 1,
              lat: merged.lat,
              lon: merged.lon,
              radio_km: merged.radio_km,
              nombre: merged.nombre
            })
          },
          merged
        );
      } catch (_) {}
    }
    return merged;
  }

  async function syncConfigDesdeNube() {
    const cfg = getConfig();
    if (!tieneSupabase(cfg)) return cfg;
    try {
      const rows = await sbFetch("tr_config?id=eq.1&select=*", { method: "GET" }, cfg);
      if (Array.isArray(rows) && rows.length > 0) {
        const actualizado = { ...cfg, ...rows[0] };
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
      activo: true,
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
    if (tieneSupabase(cfg)) {
      try {
        await sbFetch(
          "tr_telefonos?on_conflict=numero",
          {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify(reg)
          },
          cfg
        );
      } catch (err) {
        return { ok: false, msg: `Guardado localmente, pero falló Supabase: ${err.message}` };
      }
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
    if (tieneSupabase(cfg)) {
      try {
        await sbFetch(
          `tr_telefonos?numero=eq.${encodeURIComponent(num)}`,
          {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ activo: Boolean(activo) })
          },
          cfg
        );
      } catch (_) {}
    }
    notificarCambio("control");
  }

  async function getControl(numero) {
    const num = String(numero || "").trim();
    const cfg = getConfig();
    if (tieneSupabase(cfg)) {
      try {
        const rows = await sbFetch(
          `tr_telefonos?numero=eq.${encodeURIComponent(num)}&select=numero,activo`,
          { method: "GET" },
          cfg
        );
        if (Array.isArray(rows) && rows.length > 0) {
          return { numero: num, activo: rows[0].activo !== false };
        }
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
            activo: true,
            fecha_registro: fecha
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (tieneSupabase(cfg)) {
      try {
        if (punto.nombre) {
          await sbFetch(
            "tr_telefonos?on_conflict=numero",
            {
              method: "POST",
              headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
              body: JSON.stringify({
                numero: num,
                nombre: punto.nombre,
                tipo: "Ganado (Collar / Teléfono)",
                collar_id: punto.collar_id,
                activo: true,
                fecha_registro: fecha
              })
            },
            cfg
          );
        }
        await sbFetch(
          "tr_ubicaciones",
          {
            method: "POST",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify(punto)
          },
          cfg
        );
      } catch (err) {
        return {
          ok: true,
          fecha,
          distancia_km,
          alerta: Boolean(alerta),
          radio_km: cfg.radio_km,
          aviso_nube: err.message
        };
      }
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

    if (tieneSupabase(cfg)) {
      try {
        const [tels, ultimasRows] = await Promise.all([
          sbFetch("tr_telefonos?select=*&order=fecha_registro.desc", { method: "GET" }, cfg),
          sbFetch("tr_ubicaciones?select=*&order=id.desc&limit=500", { method: "GET" }, cfg)
        ]);

        const ultPorNum = new Map();
        for (const u of (ultimasRows || [])) {
          if (!ultPorNum.has(u.numero)) {
            ultPorNum.set(u.numero, u);
          }
        }

        const mapaTels = new Map((tels || []).map((t) => [t.numero, t]));
        for (const [num, u] of ultPorNum.entries()) {
          if (!mapaTels.has(num)) {
            mapaTels.set(num, {
              numero: num,
              nombre: u.nombre || num,
              tipo: "Ganado (Collar / Teléfono)",
              collar_id: u.collar_id || "",
              activo: true
            });
          }
        }

        const dispositivos = [];
        for (const t of mapaTels.values()) {
          const u = ultPorNum.get(t.numero) || null;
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
            compartiendo: t.activo !== false
          });
        }

        return { centro: cfg, dispositivos, modo: "supabase" };
      } catch (_) {}
    }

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

    return { centro: cfg, dispositivos, modo: "local" };
  }

  async function obtenerHistorial(numero) {
    const num = String(numero || "").trim();
    if (!num) return [];
    const cfg = getConfig();

    if (tieneSupabase(cfg)) {
      try {
        const rows = await sbFetch(
          `tr_ubicaciones?numero=eq.${encodeURIComponent(num)}&select=*&order=id.desc&limit=5000`,
          { method: "GET" },
          cfg
        );
        if (Array.isArray(rows)) {
          return rows.map((p) => {
            const calc = calcularAlerta(p.lat, p.lon, cfg);
            return { ...p, distancia_km: calc.distancia_km, alerta: calc.alerta };
          });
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
    if (tieneSupabase(cfg)) {
      try {
        await sbFetch(
          `tr_ubicaciones?numero=eq.${encodeURIComponent(num)}`,
          { method: "DELETE", headers: { Prefer: "return=minimal" } },
          cfg
        );
      } catch (_) {}
    }
    notificarCambio("historial");
  }

  return {
    getConfig,
    setConfig,
    tieneSupabase,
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
