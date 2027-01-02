// Llavero de Yupana: la key del proveedor fuera del .env y fuera de la carpeta del código.
// Vive en la carpeta de configuración del usuario (%APPDATA%\Yupana en Windows, ~/.config/yupana en los demás).
// En Windows se cifra con la protección de datos del sistema (DPAPI, alcance del usuario): solo ese usuario de Windows,
// en esa PC, puede descifrarla; copiada a otra PC o leída por otro usuario no sirve. En otros sistemas se guarda
// con permisos 600 (solo el dueño la lee) y se marca como no cifrada.
//
// La key se guarda junto con el origen (protocolo, host y puerto) de la URL del proveedor. Se entrega solo a ese
// mismo origen: la regla de cargarEntorno («una key viaja solo al origen con el que vino») vale también aquí.
// Solo para los servidores locales (usa node:fs y node:child_process).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { origenProveedor } from './proveedor.mjs';

export const ARCHIVO_KEY = 'key.json';

// Carpeta de configuración. YUPANA_CONFIG_DIR la fija (pruebas, instalaciones portátiles). Dentro de «node --test»
// no hay carpeta por defecto: una prueba nunca lee ni escribe la key real de quien la corre.
export function carpetaConfig({ entorno = process.env, plataforma = process.platform, inicio = os.homedir() } = {}) {
  if (entorno.YUPANA_CONFIG_DIR) return path.resolve(entorno.YUPANA_CONFIG_DIR);
  if (entorno.NODE_TEST_CONTEXT) return '';
  if (plataforma === 'win32') return path.join(entorno.APPDATA || path.join(inicio, 'AppData', 'Roaming'), 'Yupana');
  return path.join(entorno.XDG_CONFIG_HOME || path.join(inicio, '.config'), 'yupana');
}

// DPAPI con PowerShell (viene con Windows). La key entra y sale por la entrada y salida estándar, en base64:
// nunca va en la línea de comandos, que otros procesos pueden leer.
const PS_PROTEGER = 'Add-Type -AssemblyName System.Security;' +
  '$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());' +
  '[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b,$null,"CurrentUser"))';
const PS_DESPROTEGER = 'Add-Type -AssemblyName System.Security;' +
  '$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());' +
  '[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,"CurrentUser"))';

function powershell(script, entrada, ejecutar = execFileSync) {
  const salida = ejecutar('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { input: entrada, encoding: 'utf8', windowsHide: true, timeout: 20000, stdio: ['pipe', 'pipe', 'pipe'] });
  return String(salida).trim();
}

// Protector según el sistema: { tipo, proteger(texto) → base64, desproteger(base64) → texto }.
export function protectorDelSistema(plataforma = process.platform, ejecutar = execFileSync) {
  if (plataforma === 'win32') {
    return {
      tipo: 'dpapi',
      proteger: (t) => powershell(PS_PROTEGER, Buffer.from(t, 'utf8').toString('base64'), ejecutar),
      desproteger: (b) => Buffer.from(powershell(PS_DESPROTEGER, b, ejecutar), 'base64').toString('utf8'),
    };
  }
  return {
    tipo: 'archivo',
    proteger: (t) => Buffer.from(t, 'utf8').toString('base64'),
    desproteger: (b) => Buffer.from(b, 'base64').toString('utf8'),
  };
}

// Crea el llavero de una carpeta. carpeta '' = sin llavero (guardar falla con un mensaje, leer no encuentra nada).
export function crearLlavero({ carpeta = carpetaConfig(), protector = protectorDelSistema() } = {}) {
  const archivo = carpeta ? path.join(carpeta, ARCHIVO_KEY) : '';
  let cache = null;   // { firma, valor }: descifrar con PowerShell cuesta, y PowerPoint relee la configuración en cada borrador

  function firma() {
    const st = fs.statSync(archivo);
    return `${st.mtimeMs}:${st.size}`;
  }

  // Devuelve { origen, apiKey, proteccion } o null si no hay key. Si el archivo existe pero no se puede leer ni
  // descifrar (otra PC, otro usuario, archivo dañado), devuelve { error } con el motivo, sin la key.
  function leer() {
    if (!archivo || !fs.existsSync(archivo)) return null;
    let f;
    try { f = firma(); } catch (e) { return { error: 'No pude leer la key guardada: ' + (e.code || e.message) }; }
    if (cache && cache.firma === f) return cache.valor;
    let valor;
    try {
      const d = JSON.parse(fs.readFileSync(archivo, 'utf8'));
      if (!d || d.version !== 1 || typeof d.dato !== 'string' || typeof d.origen !== 'string') throw new Error('formato desconocido');
      if (d.proteccion !== protector.tipo) throw new Error(`la key se guardó con otra protección (${d.proteccion})`);
      const apiKey = protector.desproteger(d.dato);
      if (!apiKey) throw new Error('la key está vacía');
      valor = { origen: d.origen, apiKey, proteccion: d.proteccion };
    } catch (e) {
      valor = { error: 'No pude descifrar la key guardada (' + String(e && e.message || e).split('\n')[0].slice(0, 120) + '). Vuelve a conectarla desde el botón «Modelo» del panel de Excel.' };
    }
    cache = { firma: f, valor };
    return valor;
  }

  // Guarda la key para el origen de baseUrl. Escritura atómica (temporal y renombrar) y permisos 600.
  // Lee de vuelta lo que guardó antes de dar por bueno el cambio.
  function guardar({ baseUrl, apiKey }) {
    if (!archivo) throw new Error('No hay carpeta de configuración para guardar la key.');
    const origen = origenProveedor(baseUrl);
    if (!origen) throw new Error('La URL del proveedor no es válida: no guardo la key.');
    if (!apiKey || typeof apiKey !== 'string') throw new Error('Falta la key.');
    fs.mkdirSync(carpeta, { recursive: true, mode: 0o700 });
    const datos = { version: 1, origen, proteccion: protector.tipo, dato: protector.proteger(apiKey), guardada: new Date().toISOString() };
    const tmp = archivo + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(datos, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, archivo);
    try { fs.chmodSync(archivo, 0o600); } catch { /* Windows: los permisos los da la carpeta del usuario */ }
    cache = null;
    const vuelta = leer();
    if (!vuelta || vuelta.error || vuelta.apiKey !== apiKey || vuelta.origen !== origen) throw new Error('La key guardada no se pudo leer de vuelta.');
    return { origen, proteccion: protector.tipo, archivo };
  }

  function borrar() {
    cache = null;
    if (archivo && fs.existsSync(archivo)) fs.rmSync(archivo);
  }

  return { archivo, carpeta, tipo: protector.tipo, leer, guardar, borrar };
}

// La key para una URL: solo si el llavero la guardó para ese mismo origen.
export function keyPara(llavero, baseUrl) {
  if (!llavero) return { apiKey: '' };
  const k = llavero.leer();
  if (!k) return { apiKey: '' };
  if (k.error) return { apiKey: '', error: k.error };
  const origen = origenProveedor(baseUrl);
  if (!origen || origen !== k.origen) return { apiKey: '', otroOrigen: k.origen };
  return { apiKey: k.apiKey, proteccion: k.proteccion };
}
