/**
 * CODEC POS v2.0 - Electron Main Process
 * Sistema POS de alto tráfico para minimercados colombianos
 *
 * FIX v2.1:
 *   - Búsqueda robusta de index.html dentro de ASAR y fuera
 *   - Splash screen premium con HTML puro (no depende de React)
 *   - Flags GPU para glassmorphism en Windows 10/11
 *   - Ícono buscado en múltiples rutas
 */

import { app, BrowserWindow, ipcMain, Notification, shell, Menu, dialog, session, screen } from 'electron';
import path       from 'path';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';
import os         from 'os';
import crypto     from 'crypto';
import dgram      from 'dgram';
import http       from 'http';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { promises as fsPromises } from 'fs';
import { deviceManager } from './hardware/deviceManager.js';
import { SerialPort } from 'serialport';
import { lanServer } from './lan/lanServer.js';
import { lanClient } from './lan/lanClient.js';
import * as backupManager from './backupManager.js';
import * as archivoHistorico from './archivoHistorico.js';
import * as fileLogger from './fileLogger.js';
import { iniciarAutoUpdater, checarActualizaciones, instalarActualizacionAhora } from './autoUpdater.js';
import * as dianSecrets from './dianSecrets.js';
import * as dianSigner from './dianSigner.js';
import * as dianSoapClient from './dianSoapClient.js';
import {
  rutaPantallaAlArrancar, vigilarVentana, iniciarPantallaRemota, revisarPantalla, estadoPantalla, volverDeFabrica,
  limpiarCacheNavegador, ventanaDe,
} from './pantallaRemota.js';

const STORAGE_PARTITION = 'persist:codecpos';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const require    = createRequire(import.meta.url);
const execAsync  = promisify(exec);
const fs         = require('fs');

const PRINTER_TARGET_NAME = 'POS-80';
const PRINTER_FALLBACK_PORT = 'USB008';

// ── BLINDAJE: modo seguro de GPU ─────────────────────────────────────────────
// Si el proceso de render se cae (pantalla negra) dos veces seguidas, se
// escribe esta bandera y el próximo arranque deshabilita la aceleración por
// hardware por completo (app.disableHardwareAcceleration() SOLO puede
// llamarse antes de app.whenReady(), por eso se decide aquí arriba, leyendo
// un archivo en vez de un estado en memoria de la sesión anterior).
const GPU_SAFE_MODE_FLAG = path.join(app.getPath('userData'), 'gpu-safe-mode.flag');
let gpuSafeModeActivo = false;
try {
  gpuSafeModeActivo = fs.existsSync(GPU_SAFE_MODE_FLAG);
} catch { /* no-op */ }

if (gpuSafeModeActivo) {
  console.warn('⚠️ Modo seguro de GPU activo (crashes previos detectados): aceleración por hardware desactivada.');
  app.disableHardwareAcceleration();
} else {
  // ── FLAGS GPU para Glassmorphism / backdrop-filter en Windows ──────────────
  // Sin esto, backdrop-blur aparece como blanco sólido en Windows.
  // NOTA: ya NO se usan 'ignore-gpu-blacklist' ni 'disable-software-rasterizer'
  // — esas dos banderas fuerzan el compositing por hardware incluso en GPUs
  // que Chromium marca como problemáticas y eliminan la caída a renderizado
  // por software, que es exactamente lo que produce pantalla NEGRA (no un
  // error de React) en equipos con drivers de GPU viejos o inestables.
  app.commandLine.appendSwitch('enable-features',
    'CSSBackdropFilter,UseSkiaRenderer,VaapiVideoDecoder');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
  // 🚀 FIX CPU/GPU: se quitó 'disable-gpu-vsync'. Sin vsync Chromium dibuja
  // cuadros sin límite (cientos por segundo) durante cualquier animación,
  // modal o scroll, saturando CPU/GPU en equipos modestos sin que se vea más
  // fluido: la pantalla solo muestra 60 cuadros por segundo de todas formas.
  // 🛡️ 'ignore-gpu-blocklist' SÍ fuerza compositing por hardware en GPUs que
  // Chromium marca como problemáticas (lo que el comentario de arriba decía
  // evitar) — pero a diferencia de cuando se escribió ese comentario, ahora
  // hay DOS redes de seguridad que atrapan el caso malo automáticamente:
  // 1) el chequeo de app.getGPUFeatureStatus() más abajo, que detecta si el
  //    compositing real no quedó activo y relanza en modo seguro ANTES de
  //    que el usuario vea nada raro; y
  // 2) el contador de render-process-gone (2 caídas en <15s → modo seguro
  //    permanente), para el caso más raro de que el driver crashee en vez de
  //    solo fallar en silencio. Con esas redes, el peor caso es 1-2 arranques
  //    feos que se autocorrigen, no una pantalla negra permanente.
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}

// ⚡ OPTIMIZACIONES EXTREMAS PARA BAJOS RECURSOS (NUEVO)
app.commandLine.appendSwitch('disable-background-timer-throttling'); // Mejor rendimiento
app.commandLine.appendSwitch('disable-renderer-backgrounding'); // No pausar renderer
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows'); // Mejor UX
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); // Menos CPU
// 🛡️ FIX CIERRE TOTAL: '--js-flags' es un switch de Chromium, no solo de Node —
// Electron lo reenvía a CADA proceso renderer al lanzarlo, así que este límite
// no acotaba el proceso principal (la intención original) sino el heap de V8
// del renderer que pinta toda la UI. Con 512MB, la app moría con
// render-process-gone(reason:"crashed") ~15-30s después del login (justo
// cuando el renderer empieza a cargar catálogo/empleados en memoria), lo que
// el usuario percibía como "la app se cierra sola y vuelve al escritorio".
// Evidencia: C:\CodecStudio\CODECPOS\logs\codecpos-*.log, mismo patrón en
// 3 arranques consecutivos. Se retira el límite artificial.
app.commandLine.appendSwitch('disable-dev-shm-usage'); // Menos memoria compartida
app.commandLine.appendSwitch('no-sandbox'); // ⚡ Más rápido (menos seguro pero OK para POS local)

// ─────────────────────────────────────────────────────────────────────────────

let mainWindow   = null;
let splashWindow = null;
let isRunningAsAdmin = false;
let renderCrashCount = 0;
let lastRenderCrashAt = 0;

// ── Estado de red LAN ─────────────────────────────────────────────────────────
let lanMode = 'none'; // 'none' | 'server' | 'client'
let lanListenersAttached = false;

// ── Recuperar foco de teclado tras diálogos/ventanas nativas ──────────────────
// 🛡️ FIX BUG CRÍTICO: "inputs dejan de aceptar escritura hasta reiniciar".
// Causa raíz: cualquier diálogo nativo de Windows (el diálogo de impresión de
// webContents.print() con silent:false, o dialog.showMessageBox) toma el foco
// de teclado a nivel de SISTEMA OPERATIVO. Cuando ese diálogo pertenece a una
// ventana oculta (printWin, creada con show:false para imprimir HTML) y esa
// ventana se destruye apenas el diálogo se cierra, Windows no tiene a quién
// devolverle el foco — mainWindow queda visible y clicable, pero sin foco de
// teclado real, así que NINGÚN input en NINGÚN formulario recibe eventos de
// teclado hasta que el usuario fuerce un cambio de foco manual (alt-tab, clic
// en la barra de título) — algo que un cajero normalmente no sabe hacer, por
// eso el único "arreglo" que encontraban era reiniciar la app por completo.
// La ventana Chromium NO se re-sincroniza sola: hay que pedirle explícitamente
// el foco de vuelta después de que el diálogo nativo termina. El setTimeout
// deja que el message loop nativo de Windows termine de cerrar el diálogo
// antes de reclamar el foco (pedirlo en el mismo tick a veces no tiene efecto).
function refocusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  setTimeout(() => {
    try {
      if (mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.webContents.focus();
    } catch (e) {
      console.warn('[Focus] No se pudo recuperar el foco de mainWindow:', e.message);
    }
  }, 80);
}

// ── Verificar privilegios de administrador ────────────────────────────────────
// 🛡️ FIX FLUIDEZ: antes usaba execSync('net session', ...) — un subproceso
// SÍNCRONO que bloquea el proceso principal completo de Electron (incluida la
// coordinación de la ventana) hasta que Windows responde, en CADA arranque.
// El resultado (isRunningAsAdmin) solo se consulta bajo demanda vía IPC
// ('is-admin', línea ~1124) — nada necesita el valor antes de mostrar la
// ventana, así que no hay razón para bloquear el arranque esperándolo.
async function checkAdminPrivileges() {
  if (process.platform !== 'win32') { isRunningAsAdmin = true; return true; }
  try {
    await execAsync('net session', { windowsHide: true });
    isRunningAsAdmin = true;
    return true;
  } catch {
    isRunningAsAdmin = false;
    return false;
  }
}

// ── Configurar Firewall de Windows para puertos LAN (silencioso) ─────────────
// 🛡️ FIX ARRANQUE: antes esto se ejecutaba en CADA arranque, incluso cuando
// las 6 reglas ya existían de una corrida anterior — igual lanzaba 6
// procesos "netsh" secuenciales (uno por regla) solo para confirmar "ya
// existe". Eso es CPU/IO gastado en cada inicio, en cualquier PC, para nada.
// Ahora, tras la primera configuración exitosa, se guarda una bandera y los
// arranques siguientes se saltan esto por completo.
const FIREWALL_CONFIGURED_FLAG = path.join(app.getPath('userData'), 'firewall-configured.flag');

async function setupWindowsFirewall() {
  if (process.platform !== 'win32') return;
  try {
    if (fs.existsSync(FIREWALL_CONFIGURED_FLAG)) return;
  } catch { /* no-op */ }
  const rules = [
    { name: 'CODEC-POS-LAN-TCP-4000-IN', port: 4000, protocol: 'TCP', dir: 'in' },
    { name: 'CODEC-POS-LAN-UDP-4001-IN', port: 4001, protocol: 'UDP', dir: 'in' },
    { name: 'CODEC-POS-HTTP-4002-IN',    port: 4002, protocol: 'TCP', dir: 'in' },
    { name: 'CODEC-POS-PUSH-4003-IN',    port: 4003, protocol: 'TCP', dir: 'in' },
    { name: 'CODEC-POS-LAN-TCP-4000-OUT', port: 4000, protocol: 'TCP', dir: 'out' },
    { name: 'CODEC-POS-LAN-UDP-4001-OUT', port: 4001, protocol: 'UDP', dir: 'out' },
  ];
  for (const { name, port, protocol, dir } of rules) {
    try {
      const { stdout = '' } = await execAsync(
        `netsh advfirewall firewall show rule name="${name}"`,
        { windowsHide: true, timeout: 3000, encoding: 'utf8' }
      ).catch(() => ({ stdout: '' }));
      if (stdout.includes(name)) continue;
      await execAsync(
        `netsh advfirewall firewall add rule name="${name}" protocol=${protocol} dir=${dir} action=allow localport=${port}`,
        { windowsHide: true, timeout: 5000 }
      );
      console.log(`[Firewall] Regla creada: ${name}`);
    } catch (e) {
      console.warn(`[Firewall] No se pudo configurar ${name}:`, e.message);
    }
  }
  try { fs.writeFileSync(FIREWALL_CONFIGURED_FLAG, String(Date.now()), 'utf8'); } catch { /* no-op */ }
}

// ── Obtener UUID real del equipo (MEJORADO - SIEMPRE OBTIENE UUID REAL) ──────
async function getRealMachineUUID() {
  console.log('🔍 Intentando obtener UUID real del hardware...');
  
  try {
    if (process.platform === 'win32') {
      // ✅ MÉTODO 1: WMIC (más rápido, no requiere admin si el usuario tiene permisos)
      try {
        console.log('📌 Método 1: Intentando WMIC...');
        const { stdout } = await execAsync('wmic csproduct get uuid', { 
          windowsHide: true, 
          timeout: 3000,
          encoding: 'utf8'
        });
        const lines = stdout.split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.length >= 2 && lines[1] !== 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF') {
          const uuid = lines[1].trim().toUpperCase();
          console.log('✅ UUID obtenido con WMIC:', uuid);
          return uuid;
        }
      } catch (e) {
        console.log('⚠️ WMIC falló:', e.message);
      }

      // ✅ MÉTODO 2: PowerShell Win32_ComputerSystemProduct
      try {
        console.log('📌 Método 2: Intentando PowerShell Win32_ComputerSystemProduct...');
        const { stdout } = await execAsync(
          'powershell.exe -NoProfile -Command "(Get-CimInstance -Class Win32_ComputerSystemProduct).UUID"',
          { windowsHide: true, timeout: 3000, encoding: 'utf8' }
        );
        const uuid = stdout.trim().toUpperCase();
        if (uuid && uuid !== 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF' && uuid.length > 10) {
          console.log('✅ UUID obtenido con PowerShell:', uuid);
          return uuid;
        }
      } catch (e) {
        console.log('⚠️ PowerShell falló:', e.message);
      }

      // ✅ MÉTODO 3: Registry (NO requiere permisos de admin) - MÁS CONFIABLE
      try {
        console.log('📌 Método 3: Intentando Registry MachineGuid...');
        const { stdout } = await execAsync(
          'reg query HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography /v MachineGuid',
          { windowsHide: true, timeout: 2000, encoding: 'utf8' }
        );
        const match = stdout.match(/MachineGuid\s+REG_SZ\s+([A-Fa-f0-9-]+)/);
        if (match && match[1]) {
          const guid = match[1].toUpperCase();
          console.log('✅ MachineGuid obtenido del Registry:', guid);
          return guid;
        }
      } catch (e) {
        console.log('⚠️ Registry falló:', e.message);
      }

      // ✅ MÉTODO 4: Volume Serial Number + MAC (más confiable que fingerprint)
      try {
        console.log('📌 Método 4: Intentando Volume Serial + MAC...');
        const { stdout } = await execAsync('vol C:', { 
          windowsHide: true, 
          timeout: 2000,
          encoding: 'utf8'
        });
        const volMatch = stdout.match(/Serial Number is ([A-F0-9]{4}-[A-F0-9]{4})/i);
        if (volMatch) {
          const volSerial = volMatch[1].replace('-', '');
          const macHash = getMACBasedHash();
          const combined = `${volSerial}${macHash}`.padEnd(32, '0').substring(0, 32);
          const uuid = formatMachineIdAsUUID(combined);
          console.log('✅ UUID generado con Vol Serial + MAC:', uuid);
          return uuid;
        }
      } catch (e) {
        console.log('⚠️ Volume Serial falló:', e.message);
      }

    } else if (process.platform === 'darwin') {
      // macOS - system_profiler
      try {
        const { stdout } = await execAsync(
          "system_profiler SPHardwareDataType | grep 'Hardware UUID' | awk '{print $3}'",
          { timeout: 3000 }
        );
        if (stdout.trim()) {
          const uuid = stdout.trim().toUpperCase();
          console.log('✅ UUID obtenido en macOS:', uuid);
          return uuid;
        }
      } catch (e) {
        console.log('⚠️ macOS UUID falló:', e.message);
      }
      
    } else {
      // Linux - machine-id
      try {
        const { stdout } = await execAsync('cat /etc/machine-id', { timeout: 2000 });
        if (stdout.trim()) {
          const uuid = formatMachineIdAsUUID(stdout.trim()).toUpperCase();
          console.log('✅ UUID obtenido en Linux:', uuid);
          return uuid;
        }
      } catch (e) {
        console.log('⚠️ Linux machine-id falló:', e.message);
      }
    }
  } catch (e) {
    console.error('❌ Error crítico obteniendo UUID:', e.message);
  }
  
  // ✅ FALLBACK ROBUSTO: Basado en hardware real (MAC + hostname + CPU)
  console.log('⚠️ Usando fallback robusto basado en hardware...');
  return generateFallbackUUID();
}

// ── Helper: Obtener hash basado en MAC ────────────────────────────────────────
function getMACBasedHash() {
  const ifaces = os.networkInterfaces();
  let mac = '';
  for (const iface of Object.values(ifaces)) {
    for (const cfg of iface) {
      if (!cfg.internal && cfg.mac && cfg.mac !== '00:00:00:00:00:00') {
        mac = cfg.mac.replace(/:/g, '');
        break;
      }
    }
    if (mac) break;
  }
  return mac || 'UNKNOWN';
}

function formatMachineIdAsUUID(id) {
  const p = id.padEnd(32, '0').substring(0, 32);
  return `${p.slice(0,8)}-${p.slice(8,12)}-${p.slice(12,16)}-${p.slice(16,20)}-${p.slice(20,32)}`;
}

function generateFallbackUUID() {
  const hostname = os.hostname();
  const ifaces   = os.networkInterfaces();
  let mac = '';
  for (const iface of Object.values(ifaces)) {
    for (const cfg of iface) {
      if (!cfg.internal && cfg.mac && cfg.mac !== '00:00:00:00:00:00') { mac = cfg.mac; break; }
    }
    if (mac) break;
  }
  const hash = crypto.createHash('md5')
    .update(`${hostname}-${mac}-${os.type()}-${os.arch()}`)
    .digest('hex');
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`.toUpperCase();
}

// ── Buscar ícono en múltiples rutas ────────────────────────────────────────────
function findIcon() {
  const candidates = [
    path.join(__dirname, '..', 'public', 'logo.png'),
    path.join(__dirname, '..', 'public', 'icon.png'),
    path.join(__dirname, 'assets', 'icon.png'),
    path.join(__dirname, 'assets', 'icon.ico'),
    // Dentro de ASAR empaquetado
    path.join(app.getAppPath(), 'public', 'logo.png'),
    path.join(app.getAppPath(), 'public', 'icon.png'),
    path.join(app.getAppPath(), 'electron', 'assets', 'icon.png'),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch { /* skip */ }
  }
  return null;
}

// ── Buscar index.html del build de Vite ─────────────────────────────────────
function findIndexHtml() {
  const candidates = [
    path.join(app.getAppPath(), 'dist', 'index.html'),
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(__dirname, 'dist', 'index.html'),
    // En resourcesPath (portable / asar)
    path.join(process.resourcesPath || '', 'app.asar', 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'app', 'dist', 'index.html'),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch { /* skip */ }
  }
  // Fallback: la primera candidata aunque no exista (dará error descriptivo)
  return candidates[0];
}

// ── Buscar preload ─────────────────────────────────────────────────────────────
function findPreload() {
  const candidates = [
    path.join(__dirname, 'preload.cjs'),
    path.join(__dirname, 'preload.js'),
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch { /* skip */ }
  }
  return candidates[0];
}

async function listSystemPrinters() {
  try {
    const win = mainWindow || BrowserWindow.getAllWindows()[0];
    if (!win) return [];
    return await win.webContents.getPrintersAsync();
  } catch (error) {
    console.error('❌ Error obteniendo impresoras del sistema:', error);
    return [];
  }
}

async function resolvePrinterTarget() {
  const printers = await listSystemPrinters();

  const exact = printers.find((p) => p.name === PRINTER_TARGET_NAME);
  if (exact) {
    return {
      found: true,
      deviceName: exact.name,
      reason: 'exact-name',
      fallbackPort: PRINTER_FALLBACK_PORT,
    };
  }

  const byName = printers.find((p) => (p.name || '').toUpperCase().includes(PRINTER_TARGET_NAME));
  if (byName) {
    return {
      found: true,
      deviceName: byName.name,
      reason: 'name-contains-pos-80',
      fallbackPort: PRINTER_FALLBACK_PORT,
    };
  }

  const byPort = printers.find((p) => {
    const port = `${p.options?.['printer-info'] || ''} ${p.description || ''}`.toUpperCase();
    return port.includes(PRINTER_FALLBACK_PORT);
  });
  if (byPort) {
    return {
      found: true,
      deviceName: byPort.name,
      reason: 'fallback-usb008',
      fallbackPort: PRINTER_FALLBACK_PORT,
    };
  }

  // 🖨️ Auto-configuración: si ninguna impresora coincide con el modelo Codec
  // esperado (nombre "POS-80" / puerto USB008), usa la impresora predeterminada
  // del sistema operativo en vez de fallar. Antes esto devolvía found:false y
  // bloqueaba toda impresión térmica en cualquier instalación cuya impresora
  // real tuviera otro nombre/puerto — es decir, la mayoría de negocios.
  const byDefault = printers.find((p) => p.isDefault);
  if (byDefault) {
    return {
      found: true,
      deviceName: byDefault.name,
      reason: 'system-default',
      fallbackPort: PRINTER_FALLBACK_PORT,
    };
  }

  return {
    found: false,
    deviceName: PRINTER_TARGET_NAME,
    reason: 'no-printers-found',
    fallbackPort: PRINTER_FALLBACK_PORT,
  };
}

async function resolvePrinterTargetByPreference(preferredPrinterName) {
  const printers = await listSystemPrinters();

  if (preferredPrinterName) {
    const exactPreferred = printers.find((p) => p.name === preferredPrinterName);
    if (exactPreferred) {
      return {
        found: true,
        deviceName: exactPreferred.name,
        reason: 'preferred-exact-name',
        fallbackPort: PRINTER_FALLBACK_PORT,
      };
    }

    // 🖨️ FIX: el nombre guardado (elegido antes en Dispositivos, o proveniente
    // de una detección USB genérica tipo "USB POS-80 Printer") puede dejar de
    // coincidir EXACTO con el nombre real de Windows tras reinstalar el driver,
    // renombrar la impresora, o simplemente porque el usuario seleccionó la
    // entrada de escaneo USB en vez de la entrada real del spooler. Antes esto
    // devolvía found:false y BLOQUEABA toda impresión (ticket de venta, cajón
    // monedero) hasta que el usuario reconfigurara manualmente — el síntoma
    // reportado era "dejó de imprimir de un día para otro" sin causa aparente.
    // Ahora se intenta una coincidencia parcial insensible a mayúsculas en
    // cualquier dirección (el nombre guardado contiene al real, o viceversa)
    // antes de recurrir a la misma cadena de resolución inteligente que ya usa
    // resolvePrinterTarget() (nombre POS-80 → puerto USB008 → predeterminada
    // del sistema), en vez de fallar duro.
    const preferredUpper = String(preferredPrinterName).toUpperCase();
    const byPartialName = printers.find((p) => {
      const nameUpper = (p.name || '').toUpperCase();
      return nameUpper.includes(preferredUpper) || preferredUpper.includes(nameUpper);
    });
    if (byPartialName) {
      return {
        found: true,
        deviceName: byPartialName.name,
        reason: 'preferred-partial-name',
        fallbackPort: PRINTER_FALLBACK_PORT,
      };
    }

    const fallback = await resolvePrinterTarget();
    if (fallback.found) {
      return { ...fallback, reason: `preferred-not-found-fallback-${fallback.reason}` };
    }

    return {
      found: false,
      deviceName: preferredPrinterName,
      reason: 'preferred-not-found',
      fallbackPort: PRINTER_FALLBACK_PORT,
    };
  }

  return resolvePrinterTarget();
}

// 🚀 FIX rendimiento (popup de factura → botón Imprimir, causa raíz real de
// "el sistema se traba al cobrar"): la versión anterior lanzaba un proceso
// `powershell.exe` NUEVO en cada tirilla — incluso con el .dll ya compilado
// y cacheado, arrancar PowerShell tiene un costo real (cientos de ms a
// varios segundos), y un script .ps1 recién escrito a disco con P/Invoke a
// winspool.Drv es justo el patrón que un antivirus/Defender suele
// escanear en tiempo real antes de dejarlo correr — de ahí que el freeze
// fuera intermitente en vez de constante. Ahora se mantiene UN SOLO proceso
// PowerShell vivo durante toda la sesión de la app (worker persistente,
// ver `ensurePrinterWorker()`), con el helper .NET ya cargado en memoria;
// cada impresión solo le manda un trabajo por stdin y espera la respuesta
// por stdout — sin volver a pagar el costo de arrancar un proceso. El
// mecanismo de impresión en sí (WinSpool RAW vía P/Invoke, WritePrinter)
// no cambia en absoluto.
let printerWorkerProcess = null;
let printerWorkerReadyPromise = null;
let printerWorkerScriptPath = null;
let printerWorkerStdoutBuffer = '';
const printerWorkerPending = new Map();
const PRINTER_WORKER_TIMEOUT_MS = 10000;
// 🖨️ FIX "se queda cargando al imprimir": el worker esperaba su señal de
// listo sin límite. Si PowerShell no arrancaba o el antivirus frenaba la
// compilación del helper (Add-Type), la impresión quedaba colgada para
// siempre y todas las siguientes también, hasta cerrar la app. Ahora hay un
// tope y, si falla, se deja de intentar un rato para que la impresión HTML
// de respaldo salga rápido en vez de esperar de nuevo en cada tirilla.
const PRINTER_WORKER_READY_TIMEOUT_MS = 25000;
const PRINTER_WORKER_REINTENTO_MS = 2 * 60 * 1000;
let printerWorkerFalloEn = 0;
let printerWorkerUltimoError = '';

function buildPrinterWorkerScript(dllPath) {
  const escapedDllPath = dllPath.replace(/'/g, "''");
  return `
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}

function Send-Respuesta($id, $ok, $error) {
  $obj = @{ id = $id; success = $ok }
  if ($error) { $obj.error = [string]$error }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

$dllPath = '${escapedDllPath}'
try {
  if (-not (Test-Path $dllPath)) {
    Add-Type -OutputAssembly $dllPath -OutputType Library -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class RawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }

  [DllImport("winspool.Drv", EntryPoint="OpenPrinterA", SetLastError=true, CharSet=CharSet.Ansi, ExactSpelling=true)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);

  [DllImport("winspool.Drv", EntryPoint="ClosePrinter", SetLastError=true, ExactSpelling=true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterA", SetLastError=true, CharSet=CharSet.Ansi, ExactSpelling=true)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);

  [DllImport("winspool.Drv", EntryPoint="EndDocPrinter", SetLastError=true, ExactSpelling=true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint="StartPagePrinter", SetLastError=true, ExactSpelling=true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint="EndPagePrinter", SetLastError=true, ExactSpelling=true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint="WritePrinter", SetLastError=true, ExactSpelling=true)]
  public static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, Int32 dwCount, out Int32 dwWritten);
}
"@
  } else {
    Add-Type -Path $dllPath
  }
  Send-Respuesta '__ready__' $true $null
} catch {
  Send-Respuesta '__ready__' $false $_.Exception.Message
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line -eq '__EXIT__') { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }

  $req = $null
  try { $req = $line | ConvertFrom-Json } catch { continue }

  try {
    $bytes = [System.IO.File]::ReadAllBytes($req.dataPath)
    $h = [IntPtr]::Zero

    if (-not [RawPrinterHelper]::OpenPrinter($req.printerName, [ref]$h, [IntPtr]::Zero)) {
      throw "No se pudo abrir la impresora: $($req.printerName)"
    }

    try {
      $doc = New-Object RawPrinterHelper+DOCINFOA
      $doc.pDocName = 'CODECPOS_ESC_POS_RAW'
      $doc.pDataType = 'RAW'

      if (-not [RawPrinterHelper]::StartDocPrinter($h, 1, $doc)) { throw 'StartDocPrinter falló' }
      if (-not [RawPrinterHelper]::StartPagePrinter($h)) { throw 'StartPagePrinter falló' }

      $written = 0
      if (-not [RawPrinterHelper]::WritePrinter($h, $bytes, $bytes.Length, [ref]$written)) {
        throw 'WritePrinter falló'
      }

      [RawPrinterHelper]::EndPagePrinter($h) | Out-Null
      [RawPrinterHelper]::EndDocPrinter($h) | Out-Null
    } finally {
      [RawPrinterHelper]::ClosePrinter($h) | Out-Null
    }

    Send-Respuesta $req.id $true $null
  } catch {
    Send-Respuesta $req.id $false $_.Exception.Message
  }
}
`;
}

// Mata el worker actual (si existe) y limpia todo su estado — cualquier
// trabajo pendiente en ese momento se rechaza. La siguiente impresión
// arranca uno nuevo desde cero (mismo costo único que antes se pagaba en
// CADA impresión).
function derribarPrinterWorker(motivo) {
  const proc = printerWorkerProcess;
  printerWorkerProcess = null;
  printerWorkerReadyPromise = null;
  printerWorkerStdoutBuffer = '';
  for (const pendiente of printerWorkerPending.values()) {
    clearTimeout(pendiente.timeoutHandle);
    pendiente.reject(new Error(motivo || 'El proceso de impresión terminó inesperadamente'));
  }
  printerWorkerPending.clear();
  if (proc && !proc.killed) {
    try { proc.kill(); } catch { /* no-op */ }
  }
}

async function ensurePrinterWorker() {
  if (printerWorkerProcess && printerWorkerReadyPromise) {
    return printerWorkerReadyPromise;
  }
  if (printerWorkerFalloEn && Date.now() - printerWorkerFalloEn < PRINTER_WORKER_REINTENTO_MS) {
    throw new Error(`Impresión directa no disponible: ${printerWorkerUltimoError || 'el proceso de impresión no inició'}`);
  }

  if (!printerWorkerScriptPath) {
    printerWorkerScriptPath = path.join(app.getPath('userData'), 'printer-worker.ps1');
  }
  const dllPath = path.join(app.getPath('userData'), 'RawPrinterHelper.dll');
  await fsPromises.writeFile(printerWorkerScriptPath, buildPrinterWorkerScript(dllPath), 'utf8');

  const proc = spawn(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', printerWorkerScriptPath],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
  );
  printerWorkerProcess = proc;

  // Vaciar stderr: si nadie lo lee y PowerShell escribe errores, el pipe se
  // llena y el proceso se bloquea sin responder.
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (chunk) => {
    const texto = String(chunk || '').trim();
    if (texto) fileLogger.writeLog('WARN', 'Worker de impresión (stderr)', { texto: texto.slice(0, 500) });
  });

  const readyPromise = new Promise((resolve, reject) => {
    let resuelto = false;
    const guardListo = setTimeout(() => {
      if (resuelto) return;
      resuelto = true;
      reject(new Error('El proceso de impresión no respondió al iniciar'));
      derribarPrinterWorker('El proceso de impresión no respondió al iniciar');
    }, PRINTER_WORKER_READY_TIMEOUT_MS);

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      printerWorkerStdoutBuffer += chunk;
      let idx;
      while ((idx = printerWorkerStdoutBuffer.indexOf('\n')) >= 0) {
        const linea = printerWorkerStdoutBuffer.slice(0, idx).trim();
        printerWorkerStdoutBuffer = printerWorkerStdoutBuffer.slice(idx + 1);
        if (!linea) continue;

        let msg;
        try { msg = JSON.parse(linea); } catch { continue; }

        if (msg.id === '__ready__') {
          clearTimeout(guardListo);
          resuelto = true;
          if (msg.success) resolve(proc);
          else reject(new Error(msg.error || 'No se pudo inicializar el worker de impresión'));
          continue;
        }

        const pendiente = printerWorkerPending.get(msg.id);
        if (pendiente) {
          clearTimeout(pendiente.timeoutHandle);
          printerWorkerPending.delete(msg.id);
          if (msg.success) pendiente.resolve();
          else pendiente.reject(new Error(msg.error || 'Fallo desconocido al imprimir'));
        }
      }
    });

    proc.on('error', (error) => {
      clearTimeout(guardListo);
      if (!resuelto) { resuelto = true; reject(error); }
      derribarPrinterWorker(`Proceso de impresión falló: ${error.message}`);
    });

    proc.on('exit', () => {
      clearTimeout(guardListo);
      if (!resuelto) { resuelto = true; reject(new Error('El proceso de impresión terminó antes de inicializar')); }
      derribarPrinterWorker('El proceso de impresión terminó');
    });
  });

  printerWorkerReadyPromise = readyPromise;
  readyPromise.then(
    () => { printerWorkerFalloEn = 0; printerWorkerUltimoError = ''; },
    (error) => {
      printerWorkerFalloEn = Date.now();
      printerWorkerUltimoError = error?.message || '';
      fileLogger.writeLog('ERROR', 'No inició el worker de impresión', { error: printerWorkerUltimoError });
    }
  );
  return readyPromise;
}

async function sendRawEscPosToWindowsSpool(printerName, rawBuffer) {
  const tempDir = app.getPath('temp');
  const dataPath = path.join(tempDir, `codecpos-${Date.now()}-${crypto.randomUUID()}.bin`);
  await fsPromises.writeFile(dataPath, rawBuffer);

  try {
    await ensurePrinterWorker();

    await new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timeoutHandle = setTimeout(() => {
        printerWorkerPending.delete(id);
        reject(new Error('La impresora no respondió a tiempo'));
        // El worker sigue trabado en ese trabajo (spooler colgado): si no se
        // reinicia, cada tirilla siguiente espera detrás de él.
        derribarPrinterWorker('Trabajo de impresión sin respuesta');
      }, PRINTER_WORKER_TIMEOUT_MS);

      printerWorkerPending.set(id, { resolve, reject, timeoutHandle });

      try {
        printerWorkerProcess.stdin.write(JSON.stringify({ id, printerName, dataPath }) + '\n');
      } catch (error) {
        clearTimeout(timeoutHandle);
        printerWorkerPending.delete(id);
        reject(error);
      }
    });
  } finally {
    await fsPromises.unlink(dataPath).catch(() => {});
  }
}

// ── Impresoras por puerto COM (Bluetooth / USB-serial) ────────────────────────
// 🖨️ Las impresoras pequeñas Bluetooth y las USB con chip serial (CH340,
// PL2303…) no aparecen como impresora de Windows sino como un puerto COM.
// Antes se podían elegir en Dispositivos pero al imprimir el nombre no
// coincidía con ninguna impresora del sistema y el ticket se iba a la
// predeterminada (o a ninguna). Ahora, si la impresora configurada es un
// puerto COM, los bytes ESC/POS se escriben directo en ese puerto.
function esPuertoSerialImpresora(nombre) {
  return /^COM\d+$/i.test(String(nombre || '').trim());
}

function conTiempoLimite(promesa, ms, mensaje) {
  let guard;
  return Promise.race([
    promesa,
    new Promise((_, reject) => { guard = setTimeout(() => reject(new Error(mensaje)), ms); }),
  ]).finally(() => clearTimeout(guard));
}

async function sendRawToSerialPort(portPath, rawBuffer, baudRate = 9600) {
  const port = new SerialPort({ path: String(portPath).trim().toUpperCase(), baudRate, autoOpen: false });
  // Un puerto Bluetooth sin la impresora encendida puede no contestar nunca.
  await conTiempoLimite(
    new Promise((resolve, reject) => port.open((err) => (err ? reject(err) : resolve()))),
    10000,
    'La impresora no respondió (puerto COM)'
  );
  try {
    await conTiempoLimite(
      new Promise((resolve, reject) => port.write(rawBuffer, (err) => (err ? reject(err) : resolve()))),
      15000,
      'La impresora no respondió (puerto COM)'
    );
    await conTiempoLimite(
      new Promise((resolve, reject) => port.drain((err) => (err ? reject(err) : resolve()))),
      15000,
      'La impresora no respondió (puerto COM)'
    );
  } finally {
    await conTiempoLimite(new Promise((resolve) => port.close(() => resolve())), 3000, 'cierre COM').catch(() => {});
  }
}

/**
 * Envía bytes ESC/POS a la impresora elegida, sea impresora de Windows
 * (spool RAW) o puerto COM. Lanza un error con code PRINTER_NOT_AVAILABLE si
 * no hay a dónde imprimir.
 */
async function enviarRawAImpresora(printerName, rawBuffer) {
  if (esPuertoSerialImpresora(printerName)) {
    await sendRawToSerialPort(printerName, rawBuffer);
    return { printer: String(printerName).toUpperCase(), reason: 'serial-port' };
  }
  const resolved = await resolvePrinterTargetByPreference(printerName || undefined);
  if (!resolved?.found || !resolved.deviceName) {
    const error = new Error('La impresora predeterminada no está conectada. Por favor, verifícala en el área de Dispositivos');
    error.code = 'PRINTER_NOT_AVAILABLE';
    throw error;
  }
  await sendRawEscPosToWindowsSpool(resolved.deviceName, rawBuffer);
  return { printer: resolved.deviceName, reason: resolved.reason };
}

// ── Impresoras USB conectadas que Windows no instaló ─────────────────────────
// 🖨️ Muchas térmicas pequeñas (58mm) se venden sin CD de driver: al
// conectarlas Windows carga "USB Printing Support" y crea un puerto USB00x,
// pero NO crea la impresora, así que no aparece en la lista de impresoras
// del sistema ni en Dispositivos. Se detectan leyendo las interfaces de
// impresora USB activas (GUID_DEVINTERFACE_USBPRINT) y se pueden instalar con
// el driver "Generic / Text Only" que trae Windows: como el sistema imprime en
// RAW (ESC/POS o imagen), ese driver basta para cualquier térmica.
const PS_USB_PRINTERS_SIN_INSTALAR = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$usados = @(Get-Printer | ForEach-Object { $_.PortName })
$base = 'HKLM:\SYSTEM\CurrentControlSet\Control\DeviceClasses\{28d78fad-5a12-11d1-ae5b-0000f803a8c2}'
$out = @()
foreach ($k in (Get-ChildItem -LiteralPath $base)) {
  $inst = Join-Path $k.PSPath '#'
  $linked = (Get-ItemProperty -LiteralPath (Join-Path $inst 'Control')).Linked
  $pp = Get-ItemProperty -LiteralPath (Join-Path $inst 'Device Parameters')
  if ($null -eq $pp.'Port Number') { continue }
  $port = 'USB{0:D3}' -f [int]$pp.'Port Number'
  $vidpid = ''
  if ($k.PSChildName -match 'VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})') { $vidpid = ($Matches[1] + ':' + $Matches[2]).ToLower() }
  $out += [pscustomobject]@{
    puerto = $port
    presente = ($linked -eq 1)
    enUso = ($usados -contains $port)
    descripcion = [string]$pp.'Port Description'
    vidpid = $vidpid
  }
}
ConvertTo-Json -Compress -InputObject @($out)
`;

function runPowerShellScript(script, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    exec(
      `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encoded}`,
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) { error.stderr = stderr; reject(error); return; }
        resolve(String(stdout || '').trim());
      }
    );
  });
}

async function listarImpresorasUsbSinInstalar() {
  if (process.platform !== 'win32') return [];
  const raw = await runPowerShellScript(PS_USB_PRINTERS_SIN_INSTALAR);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  const lista = Array.isArray(parsed) ? parsed : [parsed];
  // Solo las conectadas ahora y sin impresora de Windows asociada.
  return lista.filter((p) => p && p.presente && !p.enUso);
}

async function instalarImpresoraUsbGenerica(puerto, nombreSugerido) {
  if (process.platform !== 'win32') throw new Error('Solo disponible en Windows');
  const port = String(puerto || '').trim().toUpperCase();
  if (!/^USB\d{3}$/.test(port)) throw new Error('Puerto USB inválido');
  const base = String(nombreSugerido || '').replace(/[\\,!"'`$]/g, ' ').replace(/\s+/g, ' ').trim() || 'Impresora POS';
  const nombre = `${base} (${port})`;
  const nombrePs = nombre.replace(/'/g, "''");
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$drv = 'Generic / Text Only'",
    'if (-not (Get-PrinterDriver -Name $drv -ErrorAction SilentlyContinue)) { Add-PrinterDriver -Name $drv }',
    `if (-not (Get-Printer -Name '${nombrePs}' -ErrorAction SilentlyContinue)) { Add-Printer -Name '${nombrePs}' -DriverName $drv -PortName '${port}' }`,
  ].join('\r\n');

  try {
    await runPowerShellScript(script, 60000);
  } catch {
    // Agregar impresoras suele requerir permisos de administrador: se repite
    // el mismo script elevado (Windows muestra el aviso de UAC una vez).
    const tmp = path.join(app.getPath('temp'), `codecpos-instalar-impresora-${Date.now()}.ps1`);
    await fsPromises.writeFile(tmp, '﻿' + script, 'utf8');
    try {
      const tmpPs = tmp.replace(/'/g, "''");
      await runPowerShellScript(
        `Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"${tmpPs}"'`,
        120000
      );
    } finally {
      fsPromises.unlink(tmp).catch(() => {});
    }
  }

  const verificado = await runPowerShellScript(`if (Get-Printer -Name '${nombrePs}' -ErrorAction SilentlyContinue) { 'OK' }`);
  if (verificado !== 'OK') throw new Error('Windows no permitió instalar la impresora (¿se canceló el permiso de administrador?)');
  return nombre;
}

// ── Splash Screen Premium ─────────────────────────────────────────────────────
function createSplash() {
  splashWindow = new BrowserWindow({
    width:           480,
    height:          320,
    frame:           false,
    transparent:     true,
    alwaysOnTop:     true,
    center:          true,
    resizable:       false,
    skipTaskbar:     true,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  });

  // Splash inline — no depende de ningún archivo externo
  const splashHtml = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: transparent;
      display: flex; align-items: center; justify-content: center;
      height: 100vh; overflow: hidden;
      -webkit-app-region: drag;
    }
    .card {
      background: linear-gradient(135deg, rgba(15,23,42,0.98) 0%, rgba(30,41,59,0.98) 100%);
      border: 1px solid rgba(16,185,129,0.3);
      border-radius: 24px;
      padding: 40px 48px;
      text-align: center;
      box-shadow: 0 25px 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.05),
                  inset 0 1px 0 rgba(255,255,255,0.1);
      animation: slideIn .4s cubic-bezier(.34,1.56,.64,1);
      width: 440px;
    }
    @keyframes slideIn {
      from { opacity:0; transform: scale(.92) translateY(16px); }
      to   { opacity:1; transform: scale(1)  translateY(0); }
    }
    .logo-wrap {
      width: 88px; height: 88px;
      margin: 0 auto 20px;
      background: linear-gradient(135deg, #10b981 0%, #059669 60%, #047857 100%);
      border-radius: 22px;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 16px 40px rgba(16,185,129,.45), 0 0 0 1px rgba(16,185,129,.2);
      animation: breathe 2.4s ease-in-out infinite;
      position: relative;
      overflow: hidden;
    }
    .logo-wrap::before {
      content: '';
      position: absolute;
      top: -30%; left: -30%;
      width: 70%; height: 70%;
      background: rgba(255,255,255,.18);
      border-radius: 50%;
      filter: blur(8px);
    }
    @keyframes breathe {
      0%,100% { transform: scale(1); box-shadow: 0 16px 40px rgba(16,185,129,.45); }
      50%      { transform: scale(1.04); box-shadow: 0 20px 50px rgba(16,185,129,.6); }
    }
    .logo-text {
      font-size: 32px; font-weight: 900;
      color: white; letter-spacing: -1px;
      text-shadow: 0 2px 8px rgba(0,0,0,.4);
      position: relative; z-index: 1;
    }
    h1 {
      color: #f1f5f9; font-size: 22px; font-weight: 700;
      letter-spacing: -.5px; margin-bottom: 4px;
    }
    .sub {
      color: #64748b; font-size: 12px; font-weight: 500;
      text-transform: uppercase; letter-spacing: 1.5px;
      margin-bottom: 28px;
    }
    .bar-wrap {
      width: 100%; height: 3px;
      background: rgba(255,255,255,.08);
      border-radius: 99px; overflow: hidden;
    }
    .bar {
      height: 100%;
      background: linear-gradient(90deg, #10b981, #34d399, #10b981);
      background-size: 200% 100%;
      border-radius: 99px;
      animation: load 2.4s ease-in-out forwards, shimmer 1.2s linear infinite;
    }
    @keyframes load {
      0%   { width: 5%; }
      40%  { width: 65%; }
      80%  { width: 90%; }
      100% { width: 99%; }
    }
    @keyframes shimmer {
      0%   { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    .status {
      margin-top: 14px; color: #475569;
      font-size: 11px; font-weight: 500; letter-spacing: .5px;
    }
    .dots span {
      display: inline-block;
      animation: dot .8s ease-in-out infinite;
    }
    .dots span:nth-child(2) { animation-delay: .15s; }
    .dots span:nth-child(3) { animation-delay: .3s; }
    @keyframes dot { 0%,80%,100%{opacity:.2;transform:scale(.8)} 40%{opacity:1;transform:scale(1)} }
    .badge {
      display: inline-flex; align-items: center; gap: 5px;
      margin-top: 20px; padding: 4px 12px;
      background: rgba(16,185,129,.1); border: 1px solid rgba(16,185,129,.2);
      border-radius: 99px; color: #34d399;
      font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;
    }
    .dot-green { width: 6px; height: 6px; background: #10b981; border-radius: 50%; animation: breathe 1s ease-in-out infinite; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo-wrap"><div class="logo-text">CP</div></div>
    <h1>CODEC POS</h1>
    <p class="sub">Sistema Punto de Venta</p>
    <div class="bar-wrap"><div class="bar"></div></div>
    <p class="status" id="st">Iniciando sistema<span class="dots"><span>.</span><span>.</span><span>.</span></span></p>
    <div class="badge"><div class="dot-green"></div>v2.0 · Codec Studio</div>
  </div>
  <script>
    const msgs = ['Cargando módulos','Inicializando POS','Conectando hardware','Preparando interfaz','¡Sistema listo!'];
    let i = 0;
    const el = document.getElementById('st');
    setInterval(() => {
      if (i < msgs.length) { el.innerHTML = msgs[i++] + '<span class="dots"><span>.</span><span>.</span><span>.</span></span>'; }
    }, 550);
  </script>
</body>
</html>`;

  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml)}`);
  splashWindow.on('closed', () => { splashWindow = null; });
}

// ── Ventana principal (OPTIMIZADA PARA BAJOS RECURSOS) ───────────────────────
// ── Báscula por Web Serial (navigator.serial) ────────────────────────────────
// En Electron, requestPort() no muestra selector propio: si nadie atiende
// 'select-serial-port' la petición se cancela y la báscula nunca conecta.
// Aquí se elige el puerto (con un cuadro si hay varios) y se deja recordar el
// permiso para que getPorts() la reabra sola al volver a abrir el programa.
// El puerto elegido (p. ej. "COM3") se guarda en userData: con una tarjeta
// serie PCI suele haber varios COM y el cajero no sabe cuál es la báscula,
// así que la próxima vez se toma solo. Si en ese puerto la báscula no
// responde, el renderer lo olvida (bascula:olvidar-puerto) y se vuelve a
// preguntar.
const PUERTO_BASCULA_FILE = path.join(app.getPath('userData'), 'bascula-puerto.json');

// Lo de la báscula también va al registro en disco: así el soporte remoto ve
// qué puertos encontró y por qué no conectó.
function logBascula(nivel, mensaje, datos) {
  (nivel === 'WARN' ? console.warn : console.log)('[Báscula] ' + mensaje, datos ?? '');
  try { fileLogger.writeLog(nivel, '[Báscula] ' + mensaje, datos); } catch { /* sin registro */ }
}

// Copia en memoria: setDevicePermissionHandler es síncrono y solo debe
// dejar ver este puerto (si no, getPorts() devuelve todos los COM y
// Bluetooth del equipo y la reconexión les manda el comando de peso, p. ej.
// a una impresora serie). Ese handler no recibe el "COM3" sino el
// device_instance_id de Windows, por eso se guardan los dos.
let basculaGuardada = null; // { portName, deviceInstanceId }
try {
  const g = JSON.parse(fs.readFileSync(PUERTO_BASCULA_FILE, 'utf8'));
  if (g?.portName) basculaGuardada = { portName: g.portName, deviceInstanceId: g.deviceInstanceId || null };
} catch { /* aún no se ha elegido */ }

async function leerPuertoBascula() {
  return basculaGuardada?.portName || null;
}

function esPuertoBascula(device) {
  const id = basculaGuardada?.deviceInstanceId;
  return !!id && String(device?.device_instance_id || device?.deviceInstanceId || '').toUpperCase() === id.toUpperCase();
}

/** `puerto`: el de select-serial-port ({ portName, deviceInstanceId }) o null para olvidarlo. */
async function guardarPuertoBascula(puerto) {
  basculaGuardada = puerto?.portName ? { portName: puerto.portName, deviceInstanceId: puerto.deviceInstanceId || null } : null;
  try {
    if (basculaGuardada) await fsPromises.writeFile(PUERTO_BASCULA_FILE, JSON.stringify(basculaGuardada), 'utf8');
    else await fsPromises.rm(PUERTO_BASCULA_FILE, { force: true });
  } catch (e) {
    logBascula('WARN', 'No se pudo guardar el puerto', { error: e?.message });
  }
}

ipcMain.handle('bascula:olvidar-puerto', async () => { await guardarPuertoBascula(null); return true; });

// ── Controlador del puerto de la báscula ──────────────────────────────────
// Si el puerto COM (tarjeta serie PCI/PCIe o cable USB-serie) no tiene
// controlador, Windows no lo muestra y la báscula "no existe". Aquí se
// detecta ese caso, se identifica el chip por su VEN/VID y se ofrece
// instalarlo: pnputil /scan-devices hace que Windows lo busque en su
// almacén de controladores y en Windows Update (pide permiso de administrador).
const CHIPS_SERIE = {
  'PCI:1C00': 'WCH CH382/CH384/CH351 (tarjeta serie PCIe)',
  'PCI:4348': 'WCH CH351/CH352/CH353 (tarjeta serie PCI)',
  'PCI:9710': 'MosChip MCS9865/MCS9901/MCS9922 (tarjeta serie PCI)',
  'PCI:125B': 'ASIX AX99100 (tarjeta serie PCIe)',
  'PCI:1415': 'Oxford OXPCIe952/OX16PCI954 (tarjeta serie)',
  'PCI:1393': 'Moxa (tarjeta serie)',
  'PCI:14DB': 'Avlab (tarjeta serie PCI)',
  'PCI:131F': 'SIIG (tarjeta serie PCI)',
  'USB:1A86': 'WCH CH340/CH341 (cable USB-serie)',
  'USB:067B': 'Prolific PL2303 (cable USB-serie)',
  'USB:0403': 'FTDI FT232 (cable USB-serie)',
  'USB:10C4': 'Silicon Labs CP210x (cable USB-serie)',
};
const DESCARGA_CHIP = {
  'USB:1A86': 'https://www.wch-ic.com/downloads/CH341SER_EXE.html',
  'USB:0403': 'https://ftdichip.com/drivers/vcp-drivers/',
  'USB:10C4': 'https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers',
};

function chipDeDispositivo(instanceId) {
  const m = String(instanceId || '').toUpperCase().match(/^(PCI)\\VEN_([0-9A-F]{4})|^(USB)\\VID_([0-9A-F]{4})/);
  if (!m) return null;
  const clave = m[1] ? `PCI:${m[2]}` : `USB:${m[4]}`;
  return { clave, nombre: CHIPS_SERIE[clave] || null };
}

/** Dispositivos de puerto serie presentes pero sin controlador o con error (solo Windows). */
async function diagnosticarPuertosSerie() {
  if (process.platform !== 'win32') return [];
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$out = @(Get-PnpDevice -PresentOnly | Where-Object {
  $_.Status -ne 'OK' -and ($_.InstanceId -like 'PCI\\*' -or $_.InstanceId -like 'USB\\*') -and
  (-not $_.Class -or $_.Class -in @('Ports', 'MultiFunction'))
} | ForEach-Object { [pscustomobject]@{ nombre = [string]$_.FriendlyName; clase = [string]$_.Class; id = [string]$_.InstanceId } })
ConvertTo-Json -Compress -InputObject $out
`;
  try {
    const crudo = await runPowerShellScript(script, 20000);
    const lista = JSON.parse(crudo || '[]');
    return (Array.isArray(lista) ? lista : [lista])
      .map((d) => ({ ...d, chip: chipDeDispositivo(d.id) }))
      // Intel/AMD sin controlador es el chipset (Management Engine, "PCI Serial
      // Port" de AMT): nunca es la báscula y pnputil no lo arregla.
      .filter((d) => !['PCI:8086', 'PCI:1022'].includes(d.chip?.clave))
      .filter((d) => d.chip?.nombre || d.clase === 'Ports' || /seri|com\b|ch3[0-9]|pl2303|ft232|cp210|comunicaci|communication/i.test(d.nombre || ''));
  } catch (e) {
    logBascula('WARN', 'Diagnóstico de controladores falló', { error: e?.message });
    return [];
  }
}

/**
 * Ofrece instalar el controlador que falta. Devuelve 'continuar' si el
 * usuario quiere seguir con los puertos que ya hay, o 'reintentar' si debe
 * volver a pulsar "Conectar báscula" después de instalar.
 */
async function ofrecerControladorBascula(parent, problemas, hayPuertos) {
  const principal = problemas.find((d) => d.chip?.nombre) || problemas[0];
  const chip = principal.chip?.nombre || principal.nombre || 'puerto serie';
  const url = DESCARGA_CHIP[principal.chip?.clave]
    || `https://www.google.com/search?q=${encodeURIComponent(`${chip.replace(/\s*\(.*\)$/, '')} driver Windows`)}`;
  const lista = problemas.map((d) => `• ${d.nombre || 'Dispositivo desconocido'}${d.chip?.nombre ? ` — ${d.chip.nombre}` : ''}`).join('\n');
  logBascula('WARN', 'Dispositivos serie sin controlador', { ids: problemas.map((d) => d.id) });

  const { response } = await dialog.showMessageBox(parent, {
    type: 'warning',
    title: 'Báscula',
    message: 'Falta el controlador del puerto de la báscula',
    detail: `Windows tiene estos dispositivos sin controlador, por eso el puerto de la báscula puede no aparecer:\n\n${lista}\n\n«Instalar automáticamente» le pide a Windows que busque e instale el controlador (te pedirá permiso de administrador).`,
    buttons: ['Instalar automáticamente', 'Descargar controlador', hayPuertos ? 'Continuar sin instalar' : 'Cerrar'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  if (response === 2) return 'continuar';
  if (response === 1) { shell.openExternal(url).catch(() => {}); return 'reintentar'; }

  try {
    await runPowerShellScript(
      "Start-Process pnputil.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '/scan-devices'",
      180000
    );
  } catch (e) {
    logBascula('WARN', 'pnputil /scan-devices falló', { error: e?.message });
  }
  await new Promise((r) => setTimeout(r, 4000)); // Windows termina de instalar en segundo plano
  const pendientes = await diagnosticarPuertosSerie();
  if (pendientes.length === 0) {
    await dialog.showMessageBox(parent, {
      type: 'info', title: 'Báscula', message: 'Controlador instalado',
      detail: 'Vuelve a pulsar «Conectar báscula».',
    }).catch(() => {});
  } else {
    const { response: r2 } = await dialog.showMessageBox(parent, {
      type: 'warning', title: 'Báscula', message: 'Windows no encontró el controlador automáticamente',
      detail: `Hay que instalarlo a mano para: ${chip}.\n\nSe abrirá la página de descarga. Instálalo, reinicia el computador si lo pide y vuelve a pulsar «Conectar báscula».`,
      buttons: ['Abrir página de descarga', 'Cerrar'], defaultId: 0, cancelId: 1, noLink: true,
    }).catch(() => ({ response: 1 }));
    if (r2 === 0) shell.openExternal(url).catch(() => {});
  }
  return 'reintentar';
}

ipcMain.handle('bascula:diagnostico', async () => diagnosticarPuertosSerie());

// ── Báscula automática ────────────────────────────────────────────────────
// Al abrir CodecPOS sin báscula recordada, se busca sola en los COM del
// equipo: se escucha cada puerto (las que mandan el peso solas) y se le
// manda ENQ (0x05, el pedido de CAS/Dibal). ENQ es un carácter de control
// que las impresoras ignoran: nunca se manda texto como "P", así una
// impresora serie no imprime basura. Las que solo responden a P/W/R/$ se
// conectan con el botón (el renderer prueba todos los comandos en el puerto
// que el usuario elige).
const SERIES_AUTO = [
  { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1 },
  { baudRate: 9600, dataBits: 7, parity: 'even', stopBits: 1 },
  { baudRate: 4800, dataBits: 8, parity: 'none', stopBits: 1 },
  { baudRate: 2400, dataBits: 8, parity: 'none', stopBits: 1 },
  { baudRate: 19200, dataBits: 8, parity: 'none', stopBits: 1 },
  { baudRate: 4800, dataBits: 7, parity: 'even', stopBits: 1 },
  { baudRate: 2400, dataBits: 7, parity: 'even', stopBits: 1 },
  { baudRate: 1200, dataBits: 8, parity: 'none', stopBits: 1 },
];

/** Igual criterio que tramaLegible + interpretarTrama de basculaWeb.ts: texto legible con un número. */
function tramaConPeso(linea) {
  const l = String(linea).replace(/[\x00-\x1f]/g, ' ').trim();
  return l.length > 0 && /^[\x20-\x7e]+$/.test(l) && /\d/.test(l);
}

// Comandos con los que se pide el peso, en orden. ENQ (0x05) lo usan muchas
// básculas de mostrador; P lo usa Torrey (PCR, L-EQ) y W otras. Mismos de
// bytesComando en basculaWeb.ts. Manantiales, 2026-12-18: la Torrey PCR no
// respondía porque solo se le mandaba ENQ.
const COMANDOS_SONDEO_MAIN = [
  { comando: 'ENQ', bytes: Buffer.from([0x05]) },
  { comando: 'P', bytes: Buffer.from('P\r\n', 'latin1') },
  { comando: 'W', bytes: Buffer.from('W\r\n', 'latin1') },
];

/** Abre `ruta` con `serie` ~2,8 s. Devuelve { comando } si llegaron dos tramas con peso; si no, los bytes recibidos. */
function sondearPuertoMain(ruta, serie) {
  return new Promise((resolve) => {
    let bytes = 0, validas = 0, enqEnviado = false, buffer = '', listo = false;
    let ultimoComando = '', indiceComando = 0;
    let comandoDetectado = null, timerEnq = null, timerFin = null, timerEscucha = null;
    const port = new SerialPort({ path: ruta, ...serie, autoOpen: false });
    const terminar = (resultado) => {
      if (listo) return;
      listo = true;
      clearInterval(timerEnq); clearTimeout(timerFin); clearTimeout(timerEscucha);
      port.removeAllListeners('data');
      if (port.isOpen) port.close(() => resolve(resultado)); else resolve(resultado);
    };
    port.on('error', () => terminar({ bytes }));
    port.on('data', (data) => {
      bytes += data.length;
      buffer += data.toString('latin1');
      // Igual que partirTramas (basculaWeb.ts): termina en salto de línea, CR o
      // ETX; empieza en STX o en "=" (las que mandan "=05.2100" sin salto de línea).
      const partes = buffer.split(/[\r\n\x03]+|(?=[\x02=])/);
      buffer = (partes.pop() || '').slice(-64);
      for (const p of partes) {
        if (!tramaConPeso(p)) continue;
        if (comandoDetectado === null) comandoDetectado = enqEnviado ? ultimoComando : '';
        if (++validas >= 2) terminar({ bytes, comando: comandoDetectado });
      }
    });
    port.open((err) => {
      if (err) { terminar({ bytes, error: err.message }); return; }
      // Primero solo se escucha; si en 700 ms no llegó peso, se pide con cada
      // comando (ENQ, P, W), dos veces cada uno. Si ya respondió a uno, se le
      // sigue pidiendo con ese para la segunda trama.
      timerEscucha = setTimeout(() => {
        let envios = 0;
        const pedir = () => {
          if (validas === 0) {
            const c = COMANDOS_SONDEO_MAIN[Math.floor(envios / 2) % COMANDOS_SONDEO_MAIN.length];
            ultimoComando = c.comando;
            envios++;
          }
          const c = COMANDOS_SONDEO_MAIN.find((x) => x.comando === ultimoComando) || COMANDOS_SONDEO_MAIN[0];
          enqEnviado = true;
          port.write(c.bytes, () => {});
        };
        pedir();
        timerEnq = setInterval(pedir, 300);
      }, 700);
      timerFin = setTimeout(() => terminar({ bytes }), 2800);
    });
  });
}

let busquedaBascula = null;
// Mientras la persona conecta la báscula a mano (Dispositivos), la búsqueda
// automática no abre puertos: si los tenía abiertos, la conexión a mano decía
// «puerto ocupado» aunque no hubiera otro programa (Manantiales, 2026-12-18).
let busquedaPausadaHasta = 0;
// Puertos ya revisados sin encontrar báscula: no se les vuelve a mandar nada
// hasta que se desenchufen y vuelvan a aparecer.
let puertosRevisados = new Set();
async function autodetectarBascula() {
  if (Date.now() < busquedaPausadaHasta) return null;
  // La pantalla solo pide buscar cuando no tiene báscula guardada. Si aquí quedó
  // un puerto recordado (p. ej. uno equivocado de antes), no se conectaría nunca:
  // se olvida y se busca de nuevo en todos los puertos.
  if (basculaGuardada) {
    logBascula('INFO', 'La pantalla no tiene báscula guardada: se olvida el puerto recordado y se busca de nuevo', { antes: basculaGuardada.portName });
    await guardarPuertoBascula(null);
    puertosRevisados = new Set();
  }
  let puertos = [];
  try { puertos = await SerialPort.list(); } catch { return null; }
  const candidatos = puertos.filter((p) => {
    const id = String(p.pnpId || '').toUpperCase();
    if (id.startsWith('BTHENUM')) return false;                // Bluetooth: impresoras portátiles, no básculas
    if (/^PCI\\VEN_(8086|1022)/.test(id)) return false;        // puerto de administración de Intel/AMD
    return true;
  });
  const claveDe = (p) => `${p.path}|${p.pnpId || ''}`;
  const presentes = new Set(candidatos.map(claveDe));
  puertosRevisados = new Set([...puertosRevisados].filter((k) => presentes.has(k)));
  const nuevos = candidatos.filter((p) => !puertosRevisados.has(claveDe(p)));
  if (nuevos.length === 0) return null;
  logBascula('INFO', 'Búsqueda automática', { puertos: nuevos.map((p) => `${p.path} ${p.pnpId || ''}`) });
  for (const p of nuevos) {
    puertosRevisados.add(claveDe(p));
    let bytesTotales = 0;
    for (let i = 0; i < SERIES_AUTO.length; i++) {
      if (Date.now() < busquedaPausadaHasta) { puertosRevisados.delete(claveDe(p)); return null; }
      const r = await sondearPuertoMain(p.path, SERIES_AUTO[i]);
      if (r.error) {
        // Ocupado (otro programa, p. ej. el sistema anterior) o no abre: se vuelve a intentar en la próxima búsqueda.
        puertosRevisados.delete(claveDe(p));
        logBascula('WARN', `${p.path} no se pudo abrir`, { error: String(r.error).slice(0, 200) });
        break;
      }
      if (r.comando !== undefined) {
        await guardarPuertoBascula({ portName: p.path, deviceInstanceId: p.pnpId || null });
        logBascula('INFO', `Encontrada en ${p.path} a ${SERIES_AUTO[i].baudRate} baudios, comando ${r.comando || 'ninguno'}`);
        return { portName: p.path, ...SERIES_AUTO[i], comando: r.comando };
      }
      bytesTotales += r.bytes;
      // Mudo a 9600 (8N1 y 7E1): ahí no hay nada que mande peso ni responda a ENQ.
      if (i === 1 && bytesTotales === 0) break;
    }
  }
  logBascula('INFO', 'No se encontró báscula automáticamente');
  return null;
}

// Soporte remoto: estado de la báscula y nueva búsqueda desde cero.
ipcMain.handle('bascula:estado', async () => {
  let puertos = [];
  try { puertos = (await SerialPort.list()).map((p) => ({ path: p.path, pnpId: p.pnpId || null, fabricante: p.manufacturer || null })); } catch (e) { puertos = [{ error: e?.message }]; }
  return { guardada: basculaGuardada, puertos, revisados: [...puertosRevisados] };
});
ipcMain.handle('bascula:buscar-de-nuevo', async (_e, olvidar) => {
  if (olvidar) await guardarPuertoBascula(null);
  puertosRevisados = new Set();
  if (!busquedaBascula) busquedaBascula = autodetectarBascula().catch(() => null).finally(() => { busquedaBascula = null; });
  return { encontrada: await busquedaBascula, guardada: basculaGuardada };
});

// La pantalla va a abrir la báscula a mano: se pausa la búsqueda y se espera
// a que suelte el puerto que tenga abierto.
ipcMain.handle('bascula:pausar-busqueda', async (_e, ms) => {
  busquedaPausadaHasta = Date.now() + Math.min(Math.max(Number(ms) || 60000, 1000), 5 * 60000);
  if (busquedaBascula) await busquedaBascula.catch(() => null);
  logBascula('INFO', 'Búsqueda automática en pausa: la báscula se está conectando a mano');
  return true;
});
ipcMain.handle('bascula:reanudar-busqueda', async () => { busquedaPausadaHasta = 0; return true; });

ipcMain.handle('bascula:autodetectar', async () => {
  // Varias pantallas lo piden al tiempo: una sola búsqueda.
  if (!busquedaBascula) busquedaBascula = autodetectarBascula().catch(() => null).finally(() => { busquedaBascula = null; });
  return busquedaBascula;
});

let serialConfigurado = false;
function configurarPuertoSerie(win) {
  const ses = win.webContents.session;
  if (serialConfigurado) return;
  serialConfigurado = true;

  ses.on('select-serial-port', async (event, portList, webContents, callback) => {
    event.preventDefault();
    const puertos = portList || [];
    const ventana = BrowserWindow.fromWebContents(webContents) || win;
    logBascula('INFO', 'Puertos disponibles', { puertos: puertos.map((p) => `${p.portName} (${p.displayName || 'sin nombre'})`) });
    const recordado = await leerPuertoBascula();
    const previo = recordado && puertos.find((p) => p.portName === recordado);
    if (previo) { await guardarPuertoBascula(previo); callback(previo.portId); return; } // guarda también el id de Windows (archivos viejos solo traían el COM)

    // Antes de preguntar el puerto: ¿hay un puerto serie sin controlador?
    const problemas = await diagnosticarPuertosSerie();
    if (problemas.length > 0) {
      const accion = await ofrecerControladorBascula(ventana, problemas, puertos.length > 0).catch(() => 'continuar');
      if (accion === 'reintentar') { callback(''); return; }
    }

    if (puertos.length === 0) {
      callback('');
      dialog.showMessageBox(BrowserWindow.fromWebContents(webContents) || win, {
        type: 'warning',
        title: 'Báscula',
        message: 'No se encontró ningún puerto COM.',
        detail: 'Revisa que la báscula esté encendida y conectada, y que Windows tenga instalado el controlador del puerto: el del cable USB-serie (CH340, Prolific, FTDI o CP210x) o el de la tarjeta serie PCI/PCIe (WCH CH382/CH351, MosChip/ASIX). En el Administrador de dispositivos debe aparecer en «Puertos (COM y LPT)» sin signo de admiración.',
      }).catch(() => {});
      return;
    }
    if (puertos.length === 1) { await guardarPuertoBascula(puertos[0]); callback(puertos[0].portId); return; }
    const nombre = (p) => `${p.portName || ''}${p.displayName ? ` · ${p.displayName}` : ''}`.trim() || p.portId;
    try {
      const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(webContents) || win, {
        type: 'question',
        title: 'Báscula',
        message: '¿En cuál puerto está la báscula?',
        detail: 'Si no sabes, elige uno: si ahí no responde la báscula, CodecPOS te vuelve a preguntar.',
        buttons: [...puertos.map(nombre), 'Cancelar'],
        cancelId: puertos.length,
        noLink: true,
      });
      if (response < puertos.length) await guardarPuertoBascula(puertos[response]);
      callback(response < puertos.length ? puertos[response].portId : '');
    } catch {
      callback('');
    }
  });

  // Sin esto getPorts() vuelve vacío tras reiniciar y hay que elegir la báscula cada vez.
  ses.setPermissionCheckHandler(() => true);
  ses.setDevicePermissionHandler((details) =>
    details.deviceType === 'serial' && esPuertoBascula(details.device));
}

/** true si la ventana abrió una pantalla descargada (arreglos sin compilar) y no la de fábrica. */
let usandoPantallaDescargada = false;

function createWindow() {
  const iconPath   = findIcon();
  const preloadPath = findPreload();
  const indexFabrica = findIndexHtml();
  // Solo en el programa instalado: en desarrollo siempre se usa Vite.
  const indexDescargada = app.isPackaged ? rutaPantallaAlArrancar() : null;
  usandoPantallaDescargada = !!indexDescargada;
  const indexPath  = indexDescargada || indexFabrica;

  // La ventana nunca puede ser más grande que la pantalla. Con un mínimo fijo
  // de 1100×700, en terminales cuadradas de 1024×768 (SAT y similares) Windows
  // no la dejaba encoger y la caja quedaba cortada a la derecha con cualquier zoom.
  let areaPantalla = { width: 1440, height: 900 };
  try { areaPantalla = screen.getPrimaryDisplay().workAreaSize; } catch { /* sin pantalla: valores por defecto */ }
  const pantallaPequena = areaPantalla.width < 1280 || areaPantalla.height < 760;
  const winOpts = {
    width:     Math.min(1440, areaPantalla.width),
    height:    Math.min(900, areaPantalla.height),
    minWidth:  Math.min(1100, areaPantalla.width),
    minHeight: Math.min(700, areaPantalla.height),
    center:    true,
    webPreferences: {
      preload:             preloadPath,
      nodeIntegration:     false,
      contextIsolation:    true,
      webSecurity:         true,
      enableBlinkFeatures: 'CSSBackdropFilter',
      // Permitir reproducción de audio (impresora, escáner)
      autoplayPolicy:      'no-user-gesture-required',
      
      // 🚀 FIX FLUIDEZ: con backgroundThrottling:true, Chromium pausa/desfasa
      // timers y rAF del renderer en cuanto la ventana pierde el foco del SO
      // (ej. un diálogo nativo de impresión, alt-tab, o la ventana oculta que
      // usa printWin) — eso es exactamente lo que produce que temporizadores
      // de UI, reconexiones LAN/Realtime o animaciones "se congelen" mientras
      // está en segundo plano y luego salten de golpe al recuperar foco. Un
      // POS que se deja abierto de fondo en el mostrador debe seguir fluido.
      backgroundThrottling: false,
      offscreen: false,             // No renderizar offscreen
      
      // ✅ Reducir uso de memoria
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      
      // ✅ Deshabilitar características no usadas
      webgl: false,                 // No usamos WebGL
      plugins: false,               // No plugins
      
      // ✅ Limitar cache para reducir memoria
      partition: 'persist:codecpos',

      // 🚀 Sin corrector ortográfico: viene activo por defecto en Electron,
      // carga diccionarios en memoria y revisa cada tecla en cada campo de
      // texto (búsqueda de productos, cantidades, clientes). Un POS no lo usa.
      spellcheck: false,
    },
    backgroundColor: '#0f172a',
    title:           'CODEC POS v2.0 — Sistema Punto de Venta',
    autoHideMenuBar: true,
    transparent:     false,
    frame:           true,
    // No mostrar hasta que esté listo → evita flash blanco
    show:            false,
    // 🚀 Con show:false, esto asegura que el renderer siga pintando de
    // fondo mientras la ventana está oculta (ya es el default de Electron,
    // se deja explícito) — así cuando se llama a mainWindow.show() más abajo
    // la primera pantalla ya está compuesta, en vez de mostrarse en blanco
    // un frame mientras termina de pintar.
    paintWhenInitiallyHidden: true,
  };

  if (iconPath) winOpts.icon = iconPath;

  mainWindow = new BrowserWindow(winOpts);
  configurarPuertoSerie(mainWindow);

  // ✅ OPTIMIZACIÓN: Limitar memoria de la ventana
  mainWindow.webContents.setMaxListeners(10); // Reducir listeners
  
  // 🛡️ FIX FLUIDEZ: se quitó el clearCache() periódico que corría aquí cada
  // 10 minutos. Vaciar el caché de Chromium no libera memoria de forma útil
  // (ya lo gestiona con un límite propio) — solo fuerza a recursos ya
  // decodificados (imágenes de productos, chunks JS ya cargados) a pedirse
  // y decodificarse de nuevo la siguiente vez que se usan, lo que se siente
  // como una pausa periódica durante el uso normal. En un POS de alto flujo
  // (caja abierta horas seguidas) era la causa de micro-cuelgues recurrentes,
  // no una optimización real.

  // Deshabilitar menú nativo en producción
  Menu.setApplicationMenu(null);

  checkAdminPrivileges().catch(() => {});

  // ── Cargar la app ──────────────────────────────────────────────────────
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173').catch((err) => {
      console.error('❌ No se pudo conectar al servidor de Vite (localhost:5173):', err.message);
      mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
        <!DOCTYPE html>
        <html lang="es">
        <head><meta charset="UTF-8"><style>
          body { background:#0f172a; color:#f1f5f9; font-family:system-ui; display:flex;
                 align-items:center; justify-content:center; height:100vh; margin:0; }
          .box { text-align:center; padding:40px; background:rgba(239,68,68,.1);
                 border:1px solid rgba(239,68,68,.3); border-radius:16px; max-width:520px; }
          h2 { color:#ef4444; margin-bottom:16px; }
          p { color:#94a3b8; font-size:14px; line-height:1.6; }
          code { background:rgba(255,255,255,.1); padding:2px 8px; border-radius:4px; font-family:monospace; font-size:12px; }
        </style></head>
        <body><div class="box">
          <h2>⚠️ No se pudo conectar al servidor de desarrollo</h2>
          <p>Electron no logró cargar <code>http://localhost:5173</code>.</p>
          <p>Verifica que <code>npm run dev</code> (Vite) esté corriendo antes de abrir Electron.</p>
          <p>Error: <code>${err.message}</code></p>
        </div></body></html>
      `)}`);
    });
    // DevTools abiertas en desarrollo para ver cualquier error de renderer al instante.
    mainWindow.webContents.openDevTools();
  } else {
    console.log('📂 Cargando:', indexPath);
    // Diagnóstico silencioso (sin abrir ventana de DevTools): estos listeners
    // solo escriben a consola/log si algo falla, no interrumpen al usuario.
    mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDescription) => {
      console.error('❌ did-fail-load:', errorCode, errorDescription);
    });
    // 🛡️ BLINDAJE contra pantalla negra: si el proceso de render se cae
    // (crash, GPU inestable, sin memoria), Electron deja la ventana pintada
    // en negro y no vuelve a intentar nada por sí solo. Antes esto solo se
    // registraba en consola — el usuario se quedaba con una pantalla negra
    // permanente hasta cerrar el proceso manualmente. Ahora:
    //   1) Se recarga la ventana automáticamente.
    //   2) Si vuelve a caerse en menos de 15s (crash-loop → casi siempre GPU),
    //      se activa el modo seguro de GPU para el PRÓXIMO arranque
    //      (ver GPU_SAFE_MODE_FLAG arriba) y se relanza la app ya mismo.
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      console.error('❌ render-process-gone:', details.reason, details.exitCode);
      fileLogger.writeLog('CRITICAL', 'Render process gone — recuperando automáticamente', {
        reason: details.reason,
        exitCode: details.exitCode,
      });

      const ahora = Date.now();
      renderCrashCount = (ahora - lastRenderCrashAt < 15000) ? renderCrashCount + 1 : 1;
      lastRenderCrashAt = ahora;

      if (renderCrashCount >= 2 && !gpuSafeModeActivo) {
        try {
          fs.writeFileSync(GPU_SAFE_MODE_FLAG, 'crash-loop', 'utf8');
        } catch { /* no-op */ }
        fileLogger.writeLog('WARN', 'Crash-loop de renderer detectado — modo seguro de GPU activado para el próximo arranque');
        app.relaunch();
        app.exit(0);
        return;
      }

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.reload();
      }
    });
    mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      if (level >= 2) console.log(`🖥️ [renderer:${level}] ${message} (${sourceId}:${line})`);

      // 🔍 DIAGNÓSTICO TEMPORAL — flicker "Productos en Carrito" (reporte
      // Papotas 2026-09-16): la app empaquetada no tiene DevTools accesible
      // (Menu.setApplicationMenu(null) quita el atajo por defecto), así que
      // un console.log común del renderer nunca lo ve nadie. Estos tags
      // puntuales SÍ se vuelcan al log físico en disco (fileLogger, el mismo
      // que ya usa el resto del sistema) sin importar el nivel, para poder
      // pedirle el archivo al cliente y ver la secuencia real de eventos.
      // [RENDER] queda fuera a propósito: se dispara en cada render (cada
      // tecla escrita) y volcar eso a disco de forma síncrona sería el mismo
      // tipo de costo que se está investigando. Sigue visible por DevTools
      // si algún día se abren. Quitar junto con la instrumentación del
      // renderer una vez resuelto.
      if (/^\[(MOUNT|UNMOUNT|ROUTE CHANGE|AUTH CHANGE|CLIENT CHANGE|STORE CHANGE|SYNC|SYNC START|SYNC END|INDEXEDDB|SUPABASE|LOADING)\]/.test(message)) {
        fileLogger.writeLog('INFO', `[diag-renderer] ${message}`, { line, sourceId });
      }
    });
    // Si la app cargó y se mantuvo estable, el modo seguro de GPU (si estaba
    // activo por un crash previo) ya cumplió su propósito — se retira para
    // que el próximo arranque vuelva a intentar aceleración por hardware.
    // 🛡️ EXCEPCIÓN: si el modo seguro se activó porque este equipo YA
    // DEMOSTRÓ (vía app.getGPUFeatureStatus()) que no tiene compositing por
    // hardware real — no un crash transitorio — no tiene sentido volver a
    // intentarlo cada sesión: ese hardware seguirá sin acelerar y solo se
    // pierde tiempo de arranque en la negociación de GPU. En ese caso el
    // modo seguro se queda activo de forma permanente.
    mainWindow.webContents.on('did-finish-load', () => {
      if (!gpuSafeModeActivo) return;
      let motivo = '';
      try { motivo = fs.readFileSync(GPU_SAFE_MODE_FLAG, 'utf8').trim(); } catch { /* no-op */ }
      if (motivo === 'software-detected') return;
      setTimeout(() => {
        try { fs.unlinkSync(GPU_SAFE_MODE_FLAG); } catch { /* no-op */ }
      }, 20000);
    });
    vigilarVentana(mainWindow, indexFabrica, usandoPantallaDescargada);
    mainWindow.loadFile(indexPath).catch(err => {
      console.error('❌ Error cargando index.html:', err.message);
      // Mostrar página de error descriptiva
      mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8">
          <style>
            body { background:#0f172a; color:#f1f5f9; font-family:system-ui; display:flex;
                   align-items:center; justify-content:center; height:100vh; margin:0; }
            .box { text-align:center; padding:40px; background:rgba(239,68,68,.1);
                   border:1px solid rgba(239,68,68,.3); border-radius:16px; max-width:500px; }
            h2 { color:#ef4444; margin-bottom:16px; }
            p { color:#94a3b8; font-size:14px; line-height:1.6; }
            code { background:rgba(255,255,255,.1); padding:2px 8px; border-radius:4px;
                   font-family:monospace; font-size:12px; }
          </style>
        </head>
        <body>
          <div class="box">
            <h2>⚠️ Error al cargar CODEC POS</h2>
            <p>No se encontró el archivo de la aplicación.</p>
            <p>Ruta buscada: <code>${indexPath}</code></p>
            <p>Error: <code>${err.message}</code></p>
            <p style="margin-top:20px">Contacta soporte: <strong>codecstudio.online</strong></p>
          </div>
        </body>
        </html>
      `)}`);
    });
  }

  // ── Mostrar ventana cuando esté lista y cerrar splash ─────────────────
  // 🛡️ FIX FLUIDEZ: antes esperaba 1200ms fijos aquí solo para que el splash
  // "se alcanzara a ver" — un retraso puramente cosmético sumado ENCIMA del
  // tiempo real de carga, en un sistema donde el cajero abre la app varias
  // veces al día. Se baja a 300ms (suficiente para que no haya parpadeo,
  // sin sumar más de un segundo de espera artificial al arranque).
  mainWindow.once('ready-to-show', () => {
    // En pantallas pequeñas o cuadradas se abre maximizada para usar toda el área.
    if (pantallaPequena) { try { mainWindow.maximize(); } catch { /* nada */ } }
    if (splashWindow && !splashWindow.isDestroyed()) {
      setTimeout(() => {
        if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
        mainWindow.show();
        mainWindow.focus();
      }, 300);
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // Abrir links externos en el navegador, nunca en Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

// ── Pantalla descargada (arreglos sin compilar, ver electron/pantallaRemota.js) ──
ipcMain.handle('pantalla:estado', async () => estadoPantalla(usandoPantallaDescargada));
ipcMain.handle('pantalla:revisar', async (evento, opciones) => {
  const r = await revisarPantalla({ aplicar: !!opciones?.aplicar, ventana: ventanaDe(evento) });
  if (r?.seRecarga && (r.nueva || r.retirada)) usandoPantallaDescargada = !!r.nueva;
  return r;
});
ipcMain.handle('pantalla:de-fabrica', async (evento) => {
  const r = volverDeFabrica(ventanaDe(evento));
  usandoPantallaDescargada = false;
  return r;
});
ipcMain.handle('pantalla:limpiar-cache', async () => limpiarCacheNavegador());

// ── IPC Handlers ──────────────────────────────────────────────────────────────
ipcMain.handle('get-machine-id', async () => {
  try { return await getRealMachineUUID(); }
  catch { return 'CODEC-0000-0000-0000'; }
});

ipcMain.handle('is-admin', async () => isRunningAsAdmin);

// 🛡️ Le dice al renderer si este equipo ya fue detectado sin compositing por
// GPU real (ver gpuSafeModeActivo arriba), para que pueda apagar los efectos
// de backdrop-blur más costosos en toda la app — no solo en el login.
ipcMain.handle('system:is-software-rendering', async () => gpuSafeModeActivo);

ipcMain.handle('request-admin-restart', async () => {
  if (process.platform === 'win32') {
    spawn('powershell.exe', ['Start-Process', `"${process.execPath}"`, '-Verb', 'RunAs'],
      { detached: true, stdio: 'ignore' });
    app.quit();
  }
});

ipcMain.handle('get-os-info', async () => ({
  platform: process.platform,
  release:  os.release(),
  version:  os.version ? os.version() : '',
  arch:     os.arch(),
  hostname: os.hostname(),
  isAdmin:  isRunningAsAdmin,
}));

// Versión instalada de la app — usada por backupService.verificarYAutoRecuperar()
// para detectar si el arranque actual es justo después de una actualización.
ipcMain.handle('app:get-version', async () => app.getVersion());

// Fase 4, punto 20: información de runtime para la pantalla "Acerca del
// sistema" del panel técnico y para soporte. Handler nuevo y separado del
// de arriba a propósito -- no se toca `app:get-version` porque
// backupService depende de su forma actual (string plano).
ipcMain.handle('system:get-runtime-versions', async () => ({
  appVersion: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
}));

// Fase 5 (ampliación), puntos 12-14: auto-actualización vía GitHub
// Releases (ver electron/autoUpdater.js). checar-ahora es para un botón
// manual en Configuración; instalar-ahora solo se habilita en el
// renderer cuando ya llegó el evento "lista" (update-downloaded).
ipcMain.handle('updates:checar-ahora', async () => { checarActualizaciones(); return true; });
ipcMain.handle('updates:instalar-ahora', async () => { instalarActualizacionAhora(); return true; });

ipcMain.handle('save-backup', async (_, { fileName, data }) => {
  try {
    const folder = path.join(app.getPath('documents'), 'CODEC_POS_Backups');
    await fsPromises.mkdir(folder, { recursive: true });
    const filePath = path.join(folder, fileName);
    await fsPromises.writeFile(filePath, data, 'utf8');
    return { success: true, path: filePath };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// ── BLINDAJE: Respaldo automático en ruta segura fuera de %AppData% ─────────
// Ver electron/backupManager.js y electron/fileLogger.js para el detalle
// arquitectónico completo (por qué el JSON se serializa en el renderer y por
// qué "reparar" no toca los archivos internos de LevelDB directamente).

ipcMain.handle('backup:save-safe', async (_, jsonString) => {
  try {
    const result = await backupManager.saveBackup(jsonString);
    fileLogger.writeLog('INFO', `Backup blindado creado: ${result.fileName}`, { bytes: result.bytes });
    return { success: true, ...result };
  } catch (e) {
    fileLogger.writeLog('ERROR', 'Falló la creación del backup blindado', { error: e.message });
    return { success: false, error: e.message };
  }
});

ipcMain.handle('backup:list', async () => {
  try { return { success: true, backups: backupManager.listBackups() }; }
  catch (e) { return { success: false, error: e.message, backups: [] }; }
});

ipcMain.handle('backup:read', async (_, fileName) => {
  try { return { success: true, data: backupManager.readBackup(fileName) }; }
  catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('backup:get-last-info', async () => {
  try { return { success: true, info: backupManager.getLastBackupInfo() }; }
  catch (e) { return { success: false, error: e.message, info: null }; }
});

ipcMain.handle('backup:get-dir', async () => backupManager.getBackupsDir());

// Carpeta de archivo del historial (ver electron/archivoHistorico.js y
// src/app/lib/retencionDatos.ts): la caja guarda ahí lo que tiene más de un
// mes antes de borrarlo de su base local.
ipcMain.handle('archivo:elegir-carpeta', async (event) =>
  archivoHistorico.elegirCarpeta(dialog, BrowserWindow.fromWebContents(event.sender)));
ipcMain.handle('archivo:verificar', async (_, carpeta) => archivoHistorico.verificar(carpeta));
ipcMain.handle('archivo:guardar', async (_, { carpeta, subcarpeta, nombre, contenido }) => {
  const r = await archivoHistorico.guardar(carpeta, subcarpeta, nombre, contenido);
  fileLogger.writeLog(r.ok ? 'INFO' : 'ERROR', r.ok ? `Archivo de historial guardado: ${r.ruta}` : 'No se pudo guardar el archivo de historial', r.ok ? { bytes: r.bytes } : { error: r.error });
  return r;
});
ipcMain.handle('archivo:abrir', async (_, carpeta) => archivoHistorico.abrir(shell, carpeta));

// "Reparar base de datos": la única operación honesta y segura que Node puede
// ejecutar sobre un IndexedDB de Chromium dañado es descartar el storage de
// la partición (que es justo lo que ya está corrupto/vacío/bloqueado) para
// que Chromium lo reconstruya limpio. El renderer, al reiniciar, detecta que
// quedó vacío y ofrece restaurar automáticamente el último backup blindado.
ipcMain.handle('backup:repair', async () => {
  try {
    const ses = session.fromPartition(STORAGE_PARTITION);
    await ses.clearStorageData({ storages: ['indexdb', 'localstorage', 'cachestorage'] });
    fileLogger.writeLog('WARN', 'Reparación ejecutada: se limpió el storage local corrupto (IndexedDB/localStorage)');
    return { success: true };
  } catch (e) {
    fileLogger.writeLog('ERROR', 'Falló la reparación del storage local', { error: e.message });
    return { success: false, error: e.message };
  }
});

// ── Facturación electrónica DIAN: certificado/PIN cifrados con safeStorage ──
// El contenido real (buffer del .p12, PIN en claro) nunca vuelve al renderer
// — estos handlers solo devuelven metadata o booleanos de éxito/fallo.
ipcMain.handle('dian:guardar-certificado', async (_, { perfilFiscalId, base64, nombreArchivo }) => {
  try {
    const meta = dianSecrets.guardarCertificado(perfilFiscalId, base64, nombreArchivo);
    return { success: true, meta };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('dian:obtener-metadata-certificado', async (_, perfilFiscalId) => {
  return dianSecrets.obtenerMetadataCertificado(perfilFiscalId);
});

ipcMain.handle('dian:existe-certificado', async (_, perfilFiscalId) => {
  return dianSecrets.existeCertificado(perfilFiscalId);
});

ipcMain.handle('dian:eliminar-certificado', async (_, perfilFiscalId) => {
  dianSecrets.eliminarCertificado(perfilFiscalId);
  return { success: true };
});

ipcMain.handle('dian:guardar-pin', async (_, { perfilFiscalId, pin }) => {
  try {
    dianSecrets.guardarPin(perfilFiscalId, pin);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('dian:existe-pin', async (_, perfilFiscalId) => {
  return dianSecrets.existePin(perfilFiscalId);
});

ipcMain.handle('dian:eliminar-pin', async (_, perfilFiscalId) => {
  dianSecrets.eliminarPin(perfilFiscalId);
  return { success: true };
});

// Firma XAdES-EPES real — ver electron/dianSigner.js / dianXadesSigner.js.
ipcMain.handle('dian:firmar-documento', async (_, perfilFiscalId, base64) => {
  try {
    const xmlSinFirmar = Buffer.from(base64, 'base64');
    const xmlFirmado = await dianSigner.firmarXml(perfilFiscalId, xmlSinFirmar);
    return { success: true, base64Firmado: xmlFirmado.toString('base64') };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// Transmisión SOAP real a la DIAN — ver electron/dianSoapClient.js.
ipcMain.handle('dian:enviar-factura-sync', async (_, perfilFiscalId, fileName, xmlFirmado, ambiente) => {
  try {
    if (!dianSecrets.existeCertificado(perfilFiscalId)) throw new Error('No hay certificado digital configurado para este perfil fiscal.');
    if (!dianSecrets.existePin(perfilFiscalId)) throw new Error('No hay PIN del certificado configurado para este perfil fiscal.');
    const p12Buffer = dianSecrets.leerCertificadoParaFirma(perfilFiscalId);
    const pin = dianSecrets.leerPinParaFirma(perfilFiscalId);
    const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');
    const respuesta = await dianSoapClient.enviarFacturaSync({ p12Buffer, pin, ambiente, fileName, xmlFirmadoBase64: xmlBase64 });
    return { success: true, respuesta };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('dian:enviar-set-pruebas', async (_, perfilFiscalId, fileName, xmlFirmado, testSetId) => {
  try {
    if (!dianSecrets.existeCertificado(perfilFiscalId)) throw new Error('No hay certificado digital configurado para este perfil fiscal.');
    if (!dianSecrets.existePin(perfilFiscalId)) throw new Error('No hay PIN del certificado configurado para este perfil fiscal.');
    const p12Buffer = dianSecrets.leerCertificadoParaFirma(perfilFiscalId);
    const pin = dianSecrets.leerPinParaFirma(perfilFiscalId);
    const xmlBase64 = Buffer.from(xmlFirmado, 'utf8').toString('base64');
    const respuesta = await dianSoapClient.enviarSetPruebas({ p12Buffer, pin, fileName, xmlFirmadoBase64: xmlBase64, testSetId });
    return { success: true, respuesta };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('dian:consultar-estado', async (_, perfilFiscalId, trackId, ambiente) => {
  try {
    const p12Buffer = dianSecrets.leerCertificadoParaFirma(perfilFiscalId);
    const pin = dianSecrets.leerPinParaFirma(perfilFiscalId);
    const respuesta = await dianSoapClient.consultarEstado({ p12Buffer, pin, ambiente, trackId });
    return { success: true, respuesta };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('dian:consultar-estado-zip', async (_, perfilFiscalId, trackId, ambiente) => {
  try {
    const p12Buffer = dianSecrets.leerCertificadoParaFirma(perfilFiscalId);
    const pin = dianSecrets.leerPinParaFirma(perfilFiscalId);
    const respuesta = await dianSoapClient.consultarEstadoZip({ p12Buffer, pin, ambiente, trackId });
    return { success: true, respuesta };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('dian:consultar-rango-numeracion', async (_, perfilFiscalId, ambiente, accountCode, accountCodeT, softwareCode) => {
  try {
    const p12Buffer = dianSecrets.leerCertificadoParaFirma(perfilFiscalId);
    const pin = dianSecrets.leerPinParaFirma(perfilFiscalId);
    const respuesta = await dianSoapClient.consultarRangoNumeracion({ p12Buffer, pin, ambiente, accountCode, accountCodeT, softwareCode });
    return { success: true, respuesta };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('app:relaunch', async () => {
  fileLogger.writeLog('INFO', 'Relanzamiento de la aplicación solicitado (reinicio limpio o post-restauración)');
  app.relaunch();
  app.exit(0);
});

// ── BLINDAJE: Caja negra de auditoría física ─────────────────────────────────

ipcMain.handle('logs:read-recent', async (_, limit) => {
  try { return { success: true, lines: fileLogger.readRecentLines(limit || 100) }; }
  catch (e) { return { success: false, error: e.message, lines: [] }; }
});

ipcMain.handle('logs:write', async (_, { level, message, meta }) => {
  fileLogger.writeLog(level || 'INFO', message, meta);
  return { success: true };
});

ipcMain.handle('logs:get-dir', async () => fileLogger.getLogsDir());

// ── BLINDAJE: Telemetría para la Sección de Desarrollador ────────────────────

ipcMain.handle('system:get-telemetry', async () => {
  let windowsUser = 'desconocido';
  try { windowsUser = os.userInfo().username; } catch { /* no-op */ }

  const storagePath = path.join(app.getPath('userData'), 'Partitions', 'codecpos');
  const dbSizeBytes = backupManager.getDirSize(storagePath);
  const lastBackup = backupManager.getLastBackupInfo();

  return {
    windowsUser,
    storagePath,
    userDataPath: app.getPath('userData'),
    dbSizeBytes,
    lastBackup,
    backupsDir: backupManager.getBackupsDir(),
    logsDir: fileLogger.getLogsDir(),
  };
});

// ── Diagnóstico rápido: espacio libre en disco ───────────────────────────────
// Node no tiene una API nativa para esto; en Windows se consulta vía
// PowerShell (Get-PSDrive), que ya usamos en otras partes de este archivo
// para tareas administrativas puntuales.
async function getFreeDiskSpace(drive = 'C') {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await execAsync(
      `powershell.exe -NoProfile -Command "Get-PSDrive ${drive} | Select-Object -Property Used,Free | ConvertTo-Json"`,
      { windowsHide: true, timeout: 5000, encoding: 'utf8' }
    );
    const parsed = JSON.parse(stdout);
    return { freeBytes: Number(parsed.Free) || 0, usedBytes: Number(parsed.Used) || 0, drive };
  } catch (e) {
    console.warn('[Diagnóstico] No se pudo obtener espacio en disco:', e.message);
    return null;
  }
}

ipcMain.handle('system:get-disk-space', async () => {
  const info = await getFreeDiskSpace('C');
  return info || { freeBytes: null, usedBytes: null, drive: 'C' };
});

// ── Voz embebida (Piper TTS) ─────────────────────────────────────────────
// Anuncios de Codec Verify ("Pago recibido...") con una voz latina real y
// consistente, en vez de depender de lo que Windows tenga instalado (que en
// la mayoría de equipos es solo español de España). Motor Piper corre como
// proceso hijo persistente en modo --json-input: se manda una línea JSON por
// cada frase y se lee de vuelta el .wav que escribe a disco — así el modelo
// se carga una sola vez (~1.5s) y no en cada anuncio.
let piperProceso = null;
let piperColaSintesis = Promise.resolve();

function resolverRutaPiper() {
  const base = app.isPackaged
    ? path.join(process.resourcesPath, 'piper')
    : path.join(__dirname, 'resources', 'piper');
  return {
    exe: path.join(base, 'piper.exe'),
    modelo: path.join(base, 'voices', 'es_AR-daniela-high.onnx'),
    espeakData: path.join(base, 'espeak-ng-data'),
  };
}

function piperDisponible() {
  // piper.exe solo existe para 64 bits; en 32 bits se usa la voz de Windows.
  if (process.arch === 'ia32') return false;
  const { exe, modelo } = resolverRutaPiper();
  return fs.existsSync(exe) && fs.existsSync(modelo);
}

function asegurarPiperActivo() {
  if (piperProceso && !piperProceso.killed) return true;
  if (!piperDisponible()) return false;
  const { exe, modelo, espeakData } = resolverRutaPiper();
  try {
    piperProceso = spawn(
      exe,
      ['--model', modelo, '--espeak_data', espeakData, '--json-input', '--quiet'],
      { windowsHide: true }
    );
    piperProceso.on('exit', () => { piperProceso = null; });
    piperProceso.on('error', (error) => {
      fileLogger.writeLog('WARN', 'Piper TTS: error de proceso', { error: error.message });
      piperProceso = null;
    });
    piperProceso.stdout?.on('data', () => {}); // sin salida relevante en modo --quiet
    piperProceso.stderr?.on('data', () => {});
    return true;
  } catch (error) {
    fileLogger.writeLog('WARN', 'Piper TTS: no se pudo iniciar', { error: error.message });
    piperProceso = null;
    return false;
  }
}

function sintetizarConPiper(texto) {
  return new Promise((resolve) => {
    if (!asegurarPiperActivo()) return resolve(null);

    const nombreArchivo = `codecpos_voz_${Date.now()}_${Math.round(Math.random() * 1e6)}.wav`;
    const rutaSalida = path.join(app.getPath('temp'), nombreArchivo).replace(/\\/g, '/');
    const linea = JSON.stringify({ text: texto, output_file: rutaSalida }) + '\n';

    let resuelto = false;
    const terminar = (resultado) => {
      if (resuelto) return;
      resuelto = true;
      clearInterval(intervalo);
      resolve(resultado);
    };

    const inicio = Date.now();
    const intervalo = setInterval(() => {
      if (fs.existsSync(rutaSalida)) {
        // Pequeña espera para que termine de escribirse el archivo antes de leerlo.
        setTimeout(() => {
          try {
            const buffer = fs.readFileSync(rutaSalida);
            fs.unlink(rutaSalida, () => {});
            terminar(buffer.toString('base64'));
          } catch {
            terminar(null);
          }
        }, 80);
      } else if (Date.now() - inicio > 10000) {
        terminar(null);
      }
    }, 60);

    try {
      piperProceso.stdin.write(linea);
    } catch (error) {
      terminar(null);
    }
  });
}

ipcMain.handle('voz:disponible', async () => piperDisponible());

ipcMain.handle('voz:sintetizar', async (_, texto) => {
  if (!texto || typeof texto !== 'string') return null;
  const solicitud = piperColaSintesis.then(() => sintetizarConPiper(texto.slice(0, 300)));
  // Encolar siempre resuelve (nunca rechaza), así una falla no traba la cola.
  piperColaSintesis = solicitud.catch(() => null);
  return solicitud;
});

ipcMain.handle('show-notification', async (_, { title, body, urgency }) => {
  try {
    new Notification({ title, body, urgency: urgency || 'normal' }).show();
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('open-external', async (_, url) => {
  try {
    await shell.openExternal(url);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// alert, confirm y prompt del renderer (ver src/app/lib/dialogosSinTrabar.ts).
ipcMain.handle('reenfocar-ventana', () => { refocusMainWindow(); return true; });

ipcMain.handle('show-message-box', async (_, opts) => {
  const result = await dialog.showMessageBox(mainWindow, opts);
  refocusMainWindow();
  return result;
});

ipcMain.handle('printer:get-config', async () => ({
  targetName: PRINTER_TARGET_NAME,
  fallbackPort: PRINTER_FALLBACK_PORT,
}));

ipcMain.handle('printer:list-system', async () => {
  return listSystemPrinters();
});

// Compatibilidad con API previa del renderer
try {
  ipcMain.removeHandler('printer:list');
} catch {
  // no-op: no había handler previo
}
ipcMain.handle('printer:list', async () => {
  return listSystemPrinters();
});

ipcMain.handle('printer:resolve-target', async () => {
  return resolvePrinterTarget();
});

ipcMain.handle('printer:check-availability', async (_, printerName) => {
  try {
    const printers = await listSystemPrinters();
    const exists = Boolean(printers.find((p) => p.name === printerName));
    return { success: true, available: exists, printerName };
  } catch (error) {
    return { success: false, available: false, printerName, error: error.message };
  }
});

ipcMain.handle('printer:raw-escpos', async (_, payload) => {
  try {
    if (process.platform !== 'win32') {
      return { success: false, error: 'Raw ESC/POS spool solo está soportado en Windows' };
    }

    const rawBuffer = payload?.base64
      ? Buffer.from(payload.base64, 'base64')
      : Buffer.from(payload?.text || '', 'binary');

    if (!rawBuffer.length) {
      return { success: false, error: 'No se recibieron datos ESC/POS para imprimir' };
    }

    const enviado = await enviarRawAImpresora(payload?.printerName, rawBuffer);

    return {
      success: true,
      printer: enviado.printer,
      targetName: PRINTER_TARGET_NAME,
      fallbackPort: PRINTER_FALLBACK_PORT,
      bytes: rawBuffer.length,
      resolution: enviado.reason,
    };
  } catch (error) {
    console.error('❌ Error enviando ESC/POS RAW a la impresora:', error);
    return { success: false, error: error.message, code: error.code };
  }
});

// Compatibilidad: ticket de prueba rápido
ipcMain.handle('printer:test', async (_, printerName) => {
  try {
    if (process.platform !== 'win32') {
      return { success: false, error: 'Prueba RAW ESC/POS solo soportada en Windows' };
    }

    const etiqueta = String(printerName || 'Impresora predeterminada').replace(/[^\x20-\x7E]/g, '?').slice(0, 40);
    const escposTest = Buffer.concat([
      Buffer.from([0x1B, 0x40, 0x1C, 0x2E, 0x1B, 0x61, 0x01]),
      Buffer.from('PRUEBA DE IMPRESION\nCODEC POS\n', 'ascii'),
      Buffer.from([0x1B, 0x61, 0x00]),
      Buffer.from(`${etiqueta}\n\n\n`, 'ascii'),
      Buffer.from([0x1D, 0x56, 0x41, 0x00]),
    ]);

    const enviado = await enviarRawAImpresora(printerName, escposTest);

    return {
      success: true,
      printer: enviado.printer,
      targetName: PRINTER_TARGET_NAME,
      fallbackPort: PRINTER_FALLBACK_PORT,
      bytes: escposTest.length,
      resolution: enviado.reason,
    };
  } catch (error) {
    return { success: false, error: error.message, code: error.code };
  }
});

ipcMain.handle('printer:usb-sin-instalar', async () => {
  try {
    return { success: true, impresoras: await listarImpresorasUsbSinInstalar() };
  } catch (error) {
    console.warn('⚠️ No se pudieron listar impresoras USB sin instalar:', error.message);
    return { success: false, impresoras: [], error: error.message };
  }
});

ipcMain.handle('printer:instalar-usb', async (_, { puerto, nombre } = {}) => {
  try {
    const nombreInstalado = await instalarImpresoraUsbGenerica(puerto, nombre);
    return { success: true, printerName: nombreInstalado };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ── Pantalla Completa ─────────────────────────────────────────────────────────
ipcMain.handle('toggle-fullscreen', async () => {
  if (!mainWindow) return false;
  const isFullScreen = mainWindow.isFullScreen();
  mainWindow.setFullScreen(!isFullScreen);
  return !isFullScreen;
});

ipcMain.handle('is-fullscreen', async () => {
  if (!mainWindow) return false;
  return mainWindow.isFullScreen();
});

ipcMain.handle('set-fullscreen', async (_, value) => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(value);
  return value;
});

// ── IMPRESIÓN DE ETIQUETAS (SILENT PRINT) ────────────────────────────────────

ipcMain.handle('get-printers', async () => {
  try {
    if (!mainWindow) return [];
    const list = await mainWindow.webContents.getPrintersAsync();
    return list.map(p => ({
      name:        p.name,
      displayName: p.displayName || p.name,
      isDefault:   p.isDefault ?? false,
    }));
  } catch { return []; }
});

ipcMain.handle('print-label', async (_, { printerName, html, widthMm, heightMm }) => {
  // Ver comentario equivalente en 'print:html': resolver el nombre guardado
  // contra las impresoras reales antes de imprimir, en vez de confiar en un
  // nombre potencialmente desactualizado.
  const resolvedPrinter = printerName ? await resolvePrinterTargetByPreference(printerName) : null;
  const resolvedDeviceName = resolvedPrinter?.found ? resolvedPrinter.deviceName : '';

  return new Promise((resolve) => {
    // Escribir HTML a archivo temporal para que Electron pueda cargarlo con loadFile
    const tempPath = path.join(os.tmpdir(), `codecpos_label_${Date.now()}.html`);
    try {
      fs.writeFileSync(tempPath, html, 'utf8');
    } catch {
      return resolve({ ok: false, error: 'Error escribiendo archivo temporal' });
    }

    const win = new BrowserWindow({
      show: false,
      skipTaskbar: true,
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    });

    const cleanup = () => {
      try { win.destroy(); } catch {}
      try { fs.unlinkSync(tempPath); } catch {}
    };

    // Timeout de seguridad: 20 segundos
    const guard = setTimeout(() => {
      cleanup();
      resolve({ ok: false, error: 'Timeout de impresión' });
    }, 20000);

    win.webContents.once('did-finish-load', () => {
      const w = Math.round((Number(widthMm)  || 58) * 1000); // mm → micrones
      const h = Math.round((Number(heightMm) || 40) * 1000);

      win.webContents.print(
        {
          silent:          true,
          printBackground: true,
          deviceName:      resolvedDeviceName,
          margins:         { marginType: 'none' },
          pageSize:        { width: w, height: h },
        },
        (success, errorType) => {
          clearTimeout(guard);
          cleanup();
          refocusMainWindow();
          resolve({ ok: success, error: errorType || null });
        }
      );
    });

    win.webContents.once('did-fail-load', (_e, _code, desc) => {
      clearTimeout(guard);
      cleanup();
      refocusMainWindow();
      resolve({ ok: false, error: desc || 'Error cargando etiqueta' });
    });

    win.loadFile(tempPath);
  });
});

// ── ZOOM / ESCALA DE PANTALLA ─────────────────────────────────────────────────
ipcMain.handle('app:get-zoom', async () => {
  if (!mainWindow) return 1;
  return mainWindow.webContents.getZoomFactor();
});

ipcMain.handle('app:set-zoom', async (_, factor) => {
  if (!mainWindow) return false;
  const clamped = Math.max(0.5, Math.min(2.0, Number(factor) || 1));
  mainWindow.webContents.setZoomFactor(clamped);
  return clamped;
});

// ── SISTEMA DE PERSISTENCIA DE USUARIOS ──────────────────────────────────────
// ✅ Guardar usuarios en archivo userData (persiste entre sesiones del .exe)
ipcMain.handle('guardar-usuarios', async (_, usuarios) => {
  try {
    const userDataPath = app.getPath('userData');
    const usuariosFolder = path.join(userDataPath, 'CODEC_POS_Data');
    
    // Crear carpeta si no existe
    await fsPromises.mkdir(usuariosFolder, { recursive: true });
    
    const usuariosFilePath = path.join(usuariosFolder, 'usuarios.json');
    const backupFilePath = path.join(usuariosFolder, 'usuarios_backup.json');
    
    // Crear backup del archivo anterior (si existe)
    try {
      if (fs.existsSync(usuariosFilePath)) {
        await fsPromises.copyFile(usuariosFilePath, backupFilePath);
      }
    } catch (backupError) {
      console.warn('⚠️ No se pudo crear backup de usuarios:', backupError.message);
    }
    
    // Guardar usuarios con formato legible
    const data = JSON.stringify(usuarios, null, 2);
    await fsPromises.writeFile(usuariosFilePath, data, 'utf8');
    
    console.log('✅ [Electron] Usuarios guardados en:', usuariosFilePath);
    console.log('📊 [Electron] Total usuarios guardados:', usuarios.length);
    
    return { 
      success: true, 
      path: usuariosFilePath,
      count: usuarios.length 
    };
  } catch (error) {
    console.error('❌ [Electron] Error guardando usuarios:', error);
    return { 
      success: false, 
      error: error.message 
    };
  }
});

// ✅ Cargar usuarios desde archivo userData
ipcMain.handle('cargar-usuarios', async () => {
  try {
    const userDataPath = app.getPath('userData');
    const usuariosFolder = path.join(userDataPath, 'CODEC_POS_Data');
    const usuariosFilePath = path.join(usuariosFolder, 'usuarios.json');
    const backupFilePath = path.join(usuariosFolder, 'usuarios_backup.json');
    
    console.log('📂 [Electron] Intentando cargar usuarios desde:', usuariosFilePath);
    
    // Intentar cargar archivo principal
    if (fs.existsSync(usuariosFilePath)) {
      try {
        const data = await fsPromises.readFile(usuariosFilePath, 'utf8');
        const usuarios = JSON.parse(data);
        
        console.log('✅ [Electron] Usuarios cargados correctamente:', usuarios.length);
        return { 
          success: true, 
          usuarios: usuarios,
          source: 'main'
        };
      } catch (parseError) {
        console.warn('⚠️ [Electron] Error parseando archivo principal, intentando backup...');
      }
    }
    
    // Si falla, intentar cargar backup
    if (fs.existsSync(backupFilePath)) {
      try {
        const data = await fsPromises.readFile(backupFilePath, 'utf8');
        const usuarios = JSON.parse(data);
        
        console.log('✅ [Electron] Usuarios recuperados desde backup:', usuarios.length);
        
        // Restaurar archivo principal desde backup
        await fsPromises.copyFile(backupFilePath, usuariosFilePath);
        
        return { 
          success: true, 
          usuarios: usuarios,
          source: 'backup'
        };
      } catch (backupError) {
        console.warn('⚠️ [Electron] Error cargando backup:', backupError.message);
      }
    }
    
    console.log('ℹ️ [Electron] No hay usuarios guardados aún');
    return { 
      success: true, 
      usuarios: [],
      source: 'none'
    };
    
  } catch (error) {
    console.error('❌ [Electron] Error cargando usuarios:', error);
    return { 
      success: false, 
      error: error.message,
      usuarios: []
    };
  }
});

// ✅ Verificar integridad de archivos de usuarios
// ── Mi negocio de este equipo (propina, porcentaje, cambio de precio) ────────
// Copia en disco, una por negocio: «Reparar base de datos» o un PC que queda
// vacío borran el localStorage y esas opciones volvían apagadas.
function rutaConfigNegocio(clienteId) {
  const id = String(clienteId || 'local').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'local';
  return path.join(app.getPath('userData'), 'CODEC_POS_Data', `mi-negocio-${id}.json`);
}

ipcMain.handle('config-negocio:guardar', async (_, { clienteId, config }) => {
  try {
    const ruta = rutaConfigNegocio(clienteId);
    await fsPromises.mkdir(path.dirname(ruta), { recursive: true });
    const tmp = `${ruta}.tmp`;
    await fsPromises.writeFile(tmp, JSON.stringify(config ?? {}, null, 2), 'utf8');
    await fsPromises.rename(tmp, ruta);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('config-negocio:cargar', async (_, clienteId) => {
  try {
    const ruta = rutaConfigNegocio(clienteId);
    if (!fs.existsSync(ruta)) return { success: true, config: null };
    return { success: true, config: JSON.parse(await fsPromises.readFile(ruta, 'utf8')) };
  } catch (e) {
    return { success: false, config: null, error: e.message };
  }
});

ipcMain.handle('verificar-usuarios', async () => {
  try {
    const userDataPath = app.getPath('userData');
    const usuariosFolder = path.join(userDataPath, 'CODEC_POS_Data');
    const usuariosFilePath = path.join(usuariosFolder, 'usuarios.json');
    const backupFilePath = path.join(usuariosFolder, 'usuarios_backup.json');
    
    const result = {
      mainFileExists: fs.existsSync(usuariosFilePath),
      backupFileExists: fs.existsSync(backupFilePath),
      userDataPath: userDataPath,
      usuariosFolder: usuariosFolder,
    };
    
    if (result.mainFileExists) {
      try {
        const stats = await fsPromises.stat(usuariosFilePath);
        result.mainFileSize = stats.size;
        result.mainFileModified = stats.mtime.toISOString();
      } catch (e) {
        result.mainFileError = e.message;
      }
    }
    
    if (result.backupFileExists) {
      try {
        const stats = await fsPromises.stat(backupFilePath);
        result.backupFileSize = stats.size;
        result.backupFileModified = stats.mtime.toISOString();
      } catch (e) {
        result.backupFileError = e.message;
      }
    }
    
    console.log('🔍 [Electron] Verificación de integridad:', result);
    return { success: true, ...result };
    
  } catch (error) {
    console.error('❌ [Electron] Error verificando integridad:', error);
    return { success: false, error: error.message };
  }
});

// ── Wi-Fi SSID ────────────────────────────────────────────────────────────────

async function getWifiSsid() {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execAsync('netsh wlan show interfaces', {
        windowsHide: true, timeout: 5000, encoding: 'utf8',
      });
      // Buscar línea "SSID" (no "BSSID") con múltiples formatos de espaciado
      for (const line of stdout.split('\n')) {
        if (/BSSID/i.test(line)) continue;
        const m = line.match(/\bSSID\s*:\s*(.+)/);
        if (m && m[1].trim()) return m[1].trim();
      }
    } else if (process.platform === 'linux') {
      const { stdout } = await execAsync('iwgetid -r', { timeout: 3000, encoding: 'utf8' });
      if (stdout.trim()) return stdout.trim();
    }
  } catch { /* sin wifi, sin permiso o sin adaptador */ }
  return null;
}

ipcMain.handle('wifi:get-ssid', async () => {
  return await getWifiSsid();
});

// ── Red: Obtener SSID actual con estado completo ───────────────────────────────

ipcMain.handle('network:getCurrentSSID', async () => {
  try {
    if (process.platform !== 'win32') return { ssid: null, connected: false };
    const { stdout } = await execAsync('netsh wlan show interfaces', {
      windowsHide: true, timeout: 5000, encoding: 'utf8',
    });

    let ssid = null;
    let estado = '';
    let tipo = '';
    let velocidad = '';

    for (const line of stdout.split('\n')) {
      if (/BSSID/i.test(line)) continue;
      const ssidM = line.match(/\bSSID\s*:\s*(.+)/);
      if (ssidM && ssidM[1].trim()) ssid = ssidM[1].trim();

      const estadoM = line.match(/Estado\s*:\s*(.+)/i) || line.match(/State\s*:\s*(.+)/i);
      if (estadoM) estado = estadoM[1].trim();

      const tipoM = line.match(/Tipo de radio\s*:\s*(.+)/i) || line.match(/Radio type\s*:\s*(.+)/i);
      if (tipoM) tipo = tipoM[1].trim();

      const velM = line.match(/Velocidad de recepción\s*:\s*(.+)/i) || line.match(/Receive rate\s*:\s*(.+)/i);
      if (velM) velocidad = velM[1].trim();
    }

    const connected = !!ssid && (estado.toLowerCase().includes('conectado') || estado.toLowerCase().includes('connected'));
    return { ssid, connected, estado, tipo, velocidad };
  } catch (err) {
    return { ssid: null, connected: false, error: err.message };
  }
});

// ── Red: Escaneo rápido de SSIDs disponibles ──────────────────────────────────

ipcMain.handle('network:scanAvailable', async () => {
  try {
    if (process.platform !== 'win32') return { ok: false, networks: [] };
    // Sin mode=Bssid es más rápido — solo necesitamos los nombres
    const { stdout } = await execAsync('netsh wlan show networks', {
      windowsHide: true, timeout: 8000, encoding: 'utf8',
    });
    const networks = [];
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.match(/^SSID \d+\s*:\s*(.+)$/);
      if (m && m[1].trim()) networks.push({ ssid: m[1].trim() });
    }
    return { ok: true, networks };
  } catch (err) {
    return { ok: false, networks: [], error: err.message };
  }
});

// ── Wi-Fi: Escaneo de redes visibles (solo Windows) ───────────────────────────

function parseWifiNetworks(output) {
  // Dividir por bloque de SSID (cada SSID N : ...)
  const networks = [];
  const lines = output.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    const ssidMatch = line.match(/^SSID \d+\s*:\s*(.+)$/);
    const signalMatch = line.match(/Signal\s*:\s*(\d+)%/);
    const authMatch = line.match(/Authentication\s*:\s*(.+)$/);
    const channelMatch = line.match(/Channel\s*:\s*(\d+)/);
    if (ssidMatch) {
      if (current) networks.push(current);
      current = { ssid: ssidMatch[1].trim(), signal: null, auth: null, channel: null };
    } else if (current) {
      if (signalMatch) current.signal = parseInt(signalMatch[1]);
      else if (authMatch) current.auth = authMatch[1].trim();
      else if (channelMatch) current.channel = parseInt(channelMatch[1]);
    }
  }
  if (current) networks.push(current);
  // Deduplicar por SSID — conservar la señal más fuerte
  const map = new Map();
  for (const n of networks) {
    if (!n.ssid) continue;
    const existing = map.get(n.ssid);
    if (!existing || (n.signal ?? 0) > (existing.signal ?? 0)) map.set(n.ssid, n);
  }
  return [...map.values()].sort((a, b) => (b.signal ?? 0) - (a.signal ?? 0));
}

ipcMain.handle('wifi:scan-networks', async () => {
  try {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'Solo disponible en Windows', networks: [] };
    }
    const { stdout } = await execAsync('netsh wlan show networks mode=Bssid', {
      windowsHide: true, timeout: 8000, encoding: 'utf8',
    });
    const networks = parseWifiNetworks(stdout);
    return { ok: true, networks };
  } catch (err) {
    return { ok: false, error: err.message, networks: [] };
  }
});

// ── LAN: helpers de cableado de eventos ──────────────────────────────────────

function attachLanServerListeners() {
  if (lanListenersAttached) return;
  lanListenersAttached = true;

  lanServer.on('connected', (data) => {
    mainWindow?.webContents.send('lan:client-connected', data);
  });
  lanServer.on('disconnected', (data) => {
    mainWindow?.webContents.send('lan:client-disconnected', data);
  });
  lanServer.on('event', (data) => {
    mainWindow?.webContents.send('lan:event-received', data);
  });
}

function attachLanClientListeners() {
  if (lanListenersAttached) return;
  lanListenersAttached = true;

  lanClient.on('status', (data) => {
    mainWindow?.webContents.send('lan:connection-status', data);
  });
  lanClient.on('server-event', (data) => {
    mainWindow?.webContents.send('lan:event-received', data);
  });
  lanClient.on('audit-request', (data) => {
    mainWindow?.webContents.send('lan:audit-request', data);
  });
}

function resetLanListeners() {
  lanListenersAttached = false;
  lanServer.removeAllListeners('connected');
  lanServer.removeAllListeners('disconnected');
  lanServer.removeAllListeners('event');
  lanClient.removeAllListeners('status');
  lanClient.removeAllListeners('server-event');
  lanClient.removeAllListeners('audit-request');
}

// ── LAN: IPC Handlers ────────────────────────────────────────────────────────

ipcMain.handle('lan:start-server', async () => {
  try {
    if (lanMode === 'server') {
      return { ok: true, ip: lanServer.localIp, port: 4000, alreadyRunning: true };
    }
    if (lanMode === 'client') { lanClient.stop(); resetLanListeners(); }
    lanMode = 'server';
    attachLanServerListeners();
    const result = await lanServer.start();
    // Auto-iniciar API HTTP para tablets/dispositivos externos (comandas)
    lanServer.startHttp().catch(err => console.warn('[LAN HTTP] No pudo iniciar:', err.message));
    return { ok: true, ...result };
  } catch (err) {
    lanMode = 'none';
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('lan:start-client', async (_, { identity, serverIp }) => {
  try {
    if (lanMode === 'client') { lanClient.stop(); resetLanListeners(); }
    if (lanMode === 'server') { lanServer.stop(); resetLanListeners(); }
    lanMode = 'client';
    attachLanClientListeners();
    lanClient.start(identity, serverIp || null);
    return { ok: true };
  } catch (err) {
    lanMode = 'none';
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('lan:stop', async () => {
  if (lanMode === 'server') lanServer.stop();
  if (lanMode === 'client') lanClient.stop();
  resetLanListeners();
  lanMode = 'none';
  return { ok: true };
});

ipcMain.handle('lan:emit-event', async (_, event) => {
  try {
    console.log(`[LAN][emit-event] modo=${lanMode} type=${event?.type} targetUserId=${event?.targetUserId ?? '(broadcast)'}`);
    if (lanMode === 'client') {
      // Cliente (cajero/técnico) → envía al servidor para que lo reenvíe
      lanClient.send(event);
    } else if (lanMode === 'server') {
      if (event.targetUserId) {
        // Evento dirigido: el admin envía a un técnico/cajero específico por userId.
        // Si está offline, queda en cola y se entrega cuando conecte.
        lanServer.routeToUser(event.targetUserId, event);
      } else {
        // Evento de broadcast: llega a todas las terminales conectadas
        const destinatarios = lanServer.getClients().length;
        console.log(`[LAN][broadcast] type=${event.type} → ${destinatarios} terminal(es) conectada(s)`);
        lanServer.broadcast(event);
      }
      // Registrar en el renderer del admin (logs de monitoreo)
      lanServer.emit('event', event);
    } else {
      console.warn(`[LAN][emit-event] Descartado: no hay servidor ni cliente LAN activo (lanMode='none') — type=${event?.type}`);
    }
    return { ok: true };
  } catch (e) {
    console.error('[LAN][emit-event] Error:', e.message);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('lan:get-status', async () => {
  return {
    mode: lanMode,
    localIp: lanServer.localIp,
    clients: lanMode === 'server' ? lanServer.getClients() : [],
    connected: lanMode === 'client' ? lanClient.connected : lanMode === 'server',
    httpRunning: !!lanServer.httpServer,
    httpPort: lanServer.httpPort,
  };
});

ipcMain.handle('lan:start-http', async () => {
  if (lanMode !== 'server') return { ok: false, error: 'Solo disponible en modo servidor' };
  try {
    const result = await lanServer.startHttp();
    return { ok: true, ...result };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('lan:stop-http', async () => {
  lanServer.stopHttp();
  return { ok: true };
});

ipcMain.handle('lan:get-http-status', async () => {
  return {
    running: !!lanServer.httpServer,
    port: lanServer.httpPort,
    ip: lanServer.localIp,
    url: `http://${lanServer.localIp}:${lanServer.httpPort}`,
  };
});

ipcMain.handle('lan:get-clients', async () => {
  return lanMode === 'server' ? lanServer.getClients() : [];
});

// ── LAN Auth: sincronización de empleados y terminales activas ────────────────

ipcMain.handle('lan:set-auth-data', async (_, employees) => {
  try {
    lanServer.setAuthData(employees);
    return { ok: true, count: Array.isArray(employees) ? employees.length : 0 };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('lan:get-active-terminals', async () => {
  return lanServer.getActiveTerminals();
});

// Descubre servidores CODEC POS en la red escuchando UDP broadcast por 2.5 segundos
ipcMain.handle('lan:discover-servers', async () => {
  return new Promise((resolve) => {
    const PORT_UDP = 4001;
    const servers = new Map();
    const localIps = new Set();
    for (const ifaces of Object.values(os.networkInterfaces())) {
      for (const iface of ifaces) {
        if (iface.family === 'IPv4') localIps.add(iface.address);
      }
    }
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', () => { try { sock.close(); } catch {} resolve([...servers.values()]); });
    sock.on('message', (msg) => {
      try {
        const data = JSON.parse(msg.toString());
        if ((data.tipo === 'CODEC_POS_SERVER' || data.type === 'CODECPOS_SERVER')
            && data.ip && data.port && !localIps.has(data.ip)) {
          servers.set(data.ip, { ip: data.ip, port: data.port, httpPort: 4002 });
        }
      } catch {}
    });
    sock.bind(PORT_UDP, () => {
      setTimeout(() => {
        try { sock.close(); } catch {}
        resolve([...servers.values()]);
      }, 2500);
    });
  });
});

ipcMain.handle('lan:get-local-ip', async () => {
  return lanServer.localIp;
});

ipcMain.handle('lan:send-audit-request', async (_, terminalId) => {
  if (lanMode === 'server') {
    lanServer.sendTo(terminalId, { type: 'AUDIT_REQUEST', terminalId, ts: Date.now() });
    return { ok: true };
  }
  return { ok: false, error: 'No en modo servidor' };
});

ipcMain.handle('lan:send-audit-response', async (_, { terminalId, payload }) => {
  if (lanMode === 'client') {
    lanClient.send({ type: 'AUDIT_RESPONSE', terminalId, payload, ts: Date.now() });
    return { ok: true };
  }
  return { ok: false };
});

// Entrega una orden de taller vía TCP + HTTP push directo al técnico
ipcMain.handle('lan:push-taller-orden', async (_, { event, userId }) => {
  if (lanMode !== 'server') return { ok: false, techOnline: false };

  // Canal TCP principal (offline queue si está desconectado)
  lanServer.routeToUser(userId, event);

  const techOnline = lanServer.isUserConnected(userId);

  if (techOnline) {
    const pushUrl = lanServer.getTechPushUrl(userId);
    if (pushUrl) {
      try {
        const body = JSON.stringify(event);
        await new Promise((resolve) => {
          const urlObj = new URL(pushUrl);
          const req = http.request(
            {
              hostname: urlObj.hostname,
              port: parseInt(urlObj.port, 10),
              path: '/',
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
              timeout: 3000,
            },
            (res) => { res.resume(); resolve({ ok: res.statusCode === 200 }); }
          );
          req.on('error', () => resolve({ ok: false }));
          req.on('timeout', () => { req.destroy(); resolve({ ok: false }); });
          req.write(body);
          req.end();
        });
        return { ok: true, techOnline: true, method: 'tcp+http' };
      } catch {
        return { ok: true, techOnline: true, method: 'tcp' };
      }
    }
    return { ok: true, techOnline: true, method: 'tcp' };
  }

  return { ok: true, techOnline: false, method: 'queued' };
});

// Retorna si un técnico está conectado por TCP en este momento
ipcMain.handle('lan:get-tech-status', async (_, userId) => {
  if (lanMode !== 'server') return { connected: false };
  return { connected: lanServer.isUserConnected(userId), userId };
});

// ── Impresión nativa vía webContents.print() ─────────────────────────────────
// Recibe HTML desde el renderer y lo imprime en la impresora configurada sin
// abrir ningún popup ni ventana emergente (Electron nativo, silent:true).
//
// 🖨️ FIX TAMAÑO DE TIRILLA: antes esto llamaba a webContents.print() SIN
// `pageSize`, dejando que el driver de la impresora decidiera el tamaño de
// página. Muchos drivers de impresoras térmicas (o el driver genérico de
// Windows) por defecto usan Carta/A4, así que en un rollo continuo la
// impresora seguía alimentando papel en blanco tratando de completar una
// página que no existe. Ahora se mide la altura real del contenido renderizado
// (document.documentElement.scrollHeight) y se arma un pageSize dinámico en
// micrones, exactamente como ya se hacía en 'print-label' — el corte queda
// justo donde termina el texto, sin importar el driver.
// ── Impresión de tirillas como imagen (raster ESC/POS) ───────────────────────
// 🖨️ FIX TILDES/Ñ Y "NO SE VE IGUAL A LA VISTA PREVIA": imprimir el HTML con
// webContents.print() deja que el driver de Windows decida cómo pintarlo. Los
// drivers de las térmicas genéricas (POS-80, Xprinter y clones) reemplazan la
// fuente por la fuente interna de la impresora y mandan el texto como bytes
// Windows-1252; como esas impresoras arrancan en modo de caracteres chino
// (GB18030), cada tilde/ñ se "come" la letra siguiente y sale un ideograma
// ("INFORMACI靓 DEL TURNO", "Gonz醠ez"), además de cortar líneas largas.
// Aquí se renderiza el MISMO HTML de la vista previa en una ventana oculta,
// se captura como imagen, se pasa a blanco/negro y se envía como bitmap
// (GS v 0) por el spool RAW: la impresora solo recibe puntos, así que el
// ticket sale idéntico a la pantalla sin importar codepage, driver ni fuente.
const RASTER_BAND_ROWS = 128; // filas por bloque GS v 0 (seguro para el buffer de clones baratos)
const RASTER_UMBRAL_LUMINANCIA = 170; // < umbral = punto negro (conserva textos grises como #555/#888)

function nativeImageToEscPosRaster(image, anchoDots) {
  const size = image.getSize();
  const img = size.width === anchoDots ? image : image.resize({ width: anchoDots, quality: 'best' });
  const { width, height } = img.getSize();
  const bgra = img.toBitmap();
  const bytesPorFila = Math.ceil(width / 8);
  const chunks = [];
  let puntosNegros = 0;

  for (let y0 = 0; y0 < height; y0 += RASTER_BAND_ROWS) {
    const filas = Math.min(RASTER_BAND_ROWS, height - y0);
    const band = Buffer.alloc(8 + bytesPorFila * filas);
    band.set([0x1D, 0x76, 0x30, 0x00, bytesPorFila & 0xFF, (bytesPorFila >> 8) & 0xFF, filas & 0xFF, (filas >> 8) & 0xFF], 0);
    for (let fy = 0; fy < filas; fy++) {
      const y = y0 + fy;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const alpha = bgra[i + 3] / 255;
        // Transparente = papel blanco.
        const lum = (0.114 * bgra[i] + 0.587 * bgra[i + 1] + 0.299 * bgra[i + 2]) * alpha + 255 * (1 - alpha);
        if (lum < RASTER_UMBRAL_LUMINANCIA) {
          band[8 + fy * bytesPorFila + (x >> 3)] |= 0x80 >> (x & 7);
          puntosNegros++;
        }
      }
    }
    chunks.push(band);
  }
  return { buffer: Buffer.concat(chunks), puntosNegros };
}

async function renderHtmlToEscPosRaster(htmlPath, widthMm, topeMs = 8000) {
  const esAngosto = Number(widthMm) <= 58;
  const anchoDots = esAngosto ? 384 : 576; // área imprimible a 203 dpi (48mm / 72mm)
  const anchoLayoutCss = esAngosto ? 240 : 320; // ancho en que se diseña la tirilla (max-width 320px)
  const zoom = anchoDots / anchoLayoutCss;
  const altoVentana = 1000;

  const win = new BrowserWindow({
    show: false,
    width: anchoDots,
    height: altoVentana,
    useContentSize: true,
    paintWhenInitiallyHidden: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false },
  });

  try {
    // Tope total: capturePage o executeJavaScript pueden no resolver nunca en
    // equipos con la GPU en modo software; así se cae a la impresión HTML.
    // Una captura normal tarda menos de 1 s, así que el tope ya no es de 20 s.
    return await conTiempoLimite(capturarTirillaRaster(win, htmlPath, anchoDots, zoom), topeMs, 'timeout capturando tirilla');
  } finally {
    try { if (!win.isDestroyed()) win.destroy(); } catch { /* no-op */ }
  }
}

async function capturarTirillaRaster(win, htmlPath, anchoDots, zoom) {
  await new Promise((resolve, reject) => {
    const guard = setTimeout(() => reject(new Error('timeout cargando tirilla')), 15000);
    win.webContents.once('did-finish-load', () => { clearTimeout(guard); resolve(); });
    win.webContents.once('did-fail-load', (_e, _code, desc) => { clearTimeout(guard); reject(new Error(desc || 'did-fail-load')); });
    win.loadFile(htmlPath);
  });

  win.webContents.setZoomFactor(zoom);
  // Sin barra de scroll (le robaría ancho al layout) y fondo blanco = papel.
  await win.webContents.insertCSS(
    'html,body{background:#fff !important;}' +
    '::-webkit-scrollbar{width:0 !important;height:0 !important;display:none !important;}'
  );
  // 🖨️ Que nada se corte a la derecha: si la tirilla es más ancha que el
  // rollo (p. ej. un cierre armado a 80 mm que sale por una térmica de
  // 58 mm), se reduce el zoom hasta que quepa entera, como hacen los POS
  // comerciales al «ajustar al papel».
  try {
    const anchoContenidoCss = Number(await win.webContents.executeJavaScript(
      'Math.ceil(Math.max(document.documentElement.scrollWidth, document.body.scrollWidth))'
    )) || 0;
    const anchoVisibleCss = anchoDots / zoom;
    if (anchoContenidoCss > anchoVisibleCss + 1) {
      zoom = anchoDots / anchoContenidoCss;
      win.webContents.setZoomFactor(zoom);
      await new Promise((r) => setTimeout(r, 60));
    }
  } catch { /* se captura con el zoom original */ }
  await win.webContents.insertCSS('html,body{overflow-x:hidden !important;}');
  // Esperar imágenes (logo) y fuentes antes de medir/capturar.
  await win.webContents.executeJavaScript(`
    (async () => {
      await Promise.all(Array.from(document.images).map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      return true;
    })()
  `);
  const altoCss = await win.webContents.executeJavaScript(
    'Math.ceil(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))'
  );
  const altoTotalDip = Math.max(1, Math.ceil(Number(altoCss || 0) * zoom));

  // 🖨️ FIX demora de 20 s al imprimir: antes se capturaba por tramos
  // (scroll + doble requestAnimationFrame). En una ventana oculta Chromium no
  // siempre pinta frames, así que esa espera a veces no terminaba nunca, el
  // tope de 20 s saltaba y la tirilla salía después por el driver de Windows.
  // Medido en el banco de pruebas: la primera tirilla de la sesión se colgaba
  // ahí 20 s exactos. Ahora la ventana se agranda al alto del ticket (Windows
  // sí lo permite con setContentSize después de crearla) y se captura de una
  // sola vez, sin esperar frames.
  win.setContentSize(anchoDots, altoTotalDip);
  const [, altoVentanaDip] = win.getContentSize();
  if (altoVentanaDip >= altoTotalDip) {
    for (let intento = 0; intento < 25; intento++) {
      const captura = await win.webContents.capturePage({ x: 0, y: 0, width: anchoDots, height: altoTotalDip });
      // Si el compositor aún no pintó (imagen vacía o en blanco) o no aplicó
      // el nuevo tamaño (imagen corta), se reintenta en 40 ms.
      if (!captura.isEmpty()) {
        const escala = captura.getSize().width / anchoDots;
        if (captura.getSize().height >= Math.floor(altoTotalDip * escala * 0.98)) {
          const parte = nativeImageToEscPosRaster(captura, anchoDots);
          if (parte.puntosNegros) return parte.buffer;
        }
      }
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  // Respaldo para tickets más altos de lo que deja la ventana: por tramos,
  // esperando con un temporizador en vez de requestAnimationFrame.
  const [, altoViewportDip] = win.getContentSize();
  const partes = [];
  for (let yDip = 0; yDip < altoTotalDip; yDip += altoViewportDip) {
    const scrollYCss = await win.webContents.executeJavaScript(
      `window.scrollTo(0, ${yDip / zoom}); new Promise((r) => setTimeout(() => r(window.scrollY), 60))`
    );
    const offsetReal = Math.round(Number(scrollYCss || 0) * zoom);
    const recorteY = Math.max(0, yDip - offsetReal);
    const alto = Math.min(altoViewportDip - recorteY, altoTotalDip - yDip);
    if (alto <= 0) break;
    const captura = await win.webContents.capturePage({ x: 0, y: recorteY, width: anchoDots, height: alto });
    if (captura.isEmpty()) throw new Error('captura vacía');
    partes.push(nativeImageToEscPosRaster(captura, anchoDots));
  }

  // Si la captura salió en blanco (GPU/ventana oculta sin pintar), no se
  // imprime un rollo vacío: el llamador cae a la impresión HTML.
  if (!partes.some((p) => p.puntosNegros > 0)) throw new Error('captura sin contenido');

  return Buffer.concat(partes.map((p) => p.buffer));
}

async function printHtmlAsRaster(htmlPath, printerName, widthMm) {
  const esSerial = esPuertoSerialImpresora(printerName);
  if (process.platform !== 'win32' && !esSerial) return { ok: false, reason: 'raster-solo-windows' };
  if (!esSerial) {
    const resolved = await resolvePrinterTargetByPreference(printerName || undefined);
    if (!resolved?.found || !resolved.deviceName) return { ok: false, reason: 'printer-not-found' };
    // 🖨️ Si la app quedó en 80 mm pero el driver dice con certeza que el
    // rollo es de 57/58 mm, se imprime a 58: una imagen de 576 puntos en una
    // cabeza de 384 pierde el tercio derecho (cierre de Papotas, 2026-11-04).
    if (Number(widthMm) > 58) {
      const anchoRollo = await anchoRolloDelDriver(resolved.deviceName);
      if (anchoRollo >= 44 && anchoRollo <= 62) {
        fileLogger.writeLog('INFO', 'Tirilla ajustada al rollo de 58 mm', { pedido: widthMm, driver: anchoRollo, printer: resolved.deviceName });
        widthMm = 58;
      }
    }
  }

  let raster;
  try {
    raster = await renderHtmlToEscPosRaster(htmlPath, widthMm);
  } catch (primerError) {
    // Un PC lento puede tardar más en la primera captura de la sesión: un
    // segundo intento con más margen antes de caer al driver, que imprime
    // sin logo y con todo pegado a la izquierda.
    fileLogger.writeLog('WARN', 'Tirilla: reintento de la imagen', { motivo: primerError.message, widthMm });
    raster = await renderHtmlToEscPosRaster(htmlPath, widthMm, 20000);
  }
  if (!raster.length) return { ok: false, reason: 'raster-vacio' };

  const ESC = 0x1B, GS = 0x1D;
  const payload = Buffer.concat([
    Buffer.from([ESC, 0x40, ESC, 0x61, 0x00]), // init + alinear a la izquierda (la imagen ya trae el ancho completo)
    raster,
    Buffer.from([ESC, 0x64, 4, GS, 0x56, 0x41, 0x00]), // avanzar + corte
  ]);
  const enviado = await enviarRawAImpresora(printerName, payload);
  return { ok: true, reason: '', printer: enviado.printer, mode: 'raster', widthMm };
}

// ── Ancho de papel que tiene configurado el driver de Windows ────────────────
// Dispositivos lo usa para activar solo «Papel angosto» cuando el driver dice
// con certeza que el rollo es de 57/58 mm, y para avisar si la app y el driver
// no coinciden. Se lee el tamaño de papel predeterminado de la impresora
// (System.Drawing.Printing), que es el mismo que usa el driver al imprimir.
async function leerPapelDelDriverWindows(deviceName) {
  const nombre = deviceName.replace(/'/g, "''");
  const raw = await runPowerShellScript(`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$ps = New-Object System.Drawing.Printing.PrinterSettings
$ps.PrinterName = '${nombre}'
if (-not $ps.IsValid) { '{"valida":false}'; exit }
$d = $ps.DefaultPageSettings
@{ valida = $true; ancho = $d.PaperSize.Width; alto = $d.PaperSize.Height; papel = $d.PaperSize.PaperName; horizontal = $d.Landscape } | ConvertTo-Json -Compress
`, 15000);
  const info = JSON.parse(raw || '{}');
  if (!info.valida) return { valida: false };
  // Centésimas de pulgada → mm. En horizontal el ancho del rollo es el alto.
  const anchoCentesimas = info.horizontal ? Number(info.alto) : Number(info.ancho);
  return { valida: true, anchoMm: Math.round(anchoCentesimas * 0.254), papel: String(info.papel || '') };
}

// El tamaño del rollo no cambia entre tirillas: se consulta una vez por
// impresora (PowerShell tarda 1 o 2 s) y se guarda mientras la app siga abierta.
const anchoRolloCache = new Map();
function anchoRolloPorNombre(nombre) {
  const n = String(nombre || '').toUpperCase();
  if (/(^|[^0-9])(57|58|5890)([^0-9]|$)/.test(n)) return 58;
  if (/(^|[^0-9])(80|8250|8330)([^0-9]|$)/.test(n)) return 80;
  return 0;
}
async function anchoRolloDelDriver(deviceName) {
  if (process.platform !== 'win32' || !deviceName) return 0;
  if (anchoRolloCache.has(deviceName)) return anchoRolloCache.get(deviceName);
  let ancho = 0;
  try {
    const info = await leerPapelDelDriverWindows(deviceName);
    ancho = info.valida ? Number(info.anchoMm) || 0 : 0;
  } catch { /* sin dato: se respeta el ancho elegido en la app */ }
  // Drivers genéricos reportan Carta o A4: el nombre de la impresora
  // («POS-58», «XP-58IIH», «GP-5890») suele decir el ancho del rollo.
  if (!(ancho >= 44 && ancho <= 84)) ancho = anchoRolloPorNombre(deviceName);
  anchoRolloCache.set(deviceName, ancho);
  return ancho;
}

ipcMain.handle('printer:paper-info', async (_, { printerName = '' } = {}) => {
  if (process.platform !== 'win32') return { ok: false, reason: 'solo-windows' };
  if (esPuertoSerialImpresora(printerName)) return { ok: false, reason: 'puerto-serial' };
  try {
    const resolved = await resolvePrinterTargetByPreference(printerName || undefined);
    if (!resolved?.found || !resolved.deviceName) return { ok: false, reason: 'printer-not-found' };
    const info = await leerPapelDelDriverWindows(resolved.deviceName);
    if (!info.valida) return { ok: false, reason: 'printer-invalida', printer: resolved.deviceName };
    anchoRolloCache.set(resolved.deviceName, info.anchoMm);
    return { ok: true, printer: resolved.deviceName, anchoMm: info.anchoMm, papel: info.papel };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
});

ipcMain.handle('print:html', async (_, { html, printerName = '', silent = true, widthMm = 80, raster = false }) => {
  const tmpPath = path.join(app.getPath('temp'), `codecpos_print_${Date.now()}.html`);
  const inicio = Date.now();
  try {
    await fsPromises.writeFile(tmpPath, html, 'utf8');

    // Tirillas térmicas: imprimir la vista previa como imagen (ver arriba).
    // Si algo falla (impresora no encontrada, no es Windows, error de captura)
    // se continúa con la impresión HTML clásica para no dejar al cajero sin ticket.
    if (raster && Number(widthMm || 80) <= 80) {
      try {
        const res = await printHtmlAsRaster(tmpPath, printerName, widthMm);
        if (res.ok) {
          fsPromises.unlink(tmpPath).catch(() => {});
          refocusMainWindow();
          // Tiempo desde que llega el HTML hasta que Windows recibe el trabajo, para medir en el equipo del cliente.
          fileLogger.writeLog('INFO', 'Tirilla impresa', { modo: 'raster', widthMm: res.widthMm || widthMm, ms: Date.now() - inicio, printer: res.printer });
          return res;
        }
        console.warn('⚠️ Impresión raster no disponible, usando impresión HTML:', res.reason);
        fileLogger.writeLog('WARN', 'Tirilla sin imagen, se usa el driver', { motivo: res.reason, widthMm, printer: printerName });
      } catch (rasterError) {
        console.warn('⚠️ Falló la impresión raster, usando impresión HTML:', rasterError.message);
        fileLogger.writeLog('WARN', 'Tirilla sin imagen, se usa el driver', { motivo: rasterError.message, widthMm, printer: printerName });
      }
    }

    // 🖨️ FIX: antes se pasaba `printerName` (leído de localStorage, posiblemente
    // desactualizado) directo como `deviceName` a webContents.print() sin
    // validarlo contra las impresoras reales del sistema. Si el nombre no
    // coincidía EXACTO, Chromium simplemente no imprimía nada (fallo
    // silencioso) — la factura "no salía bien" o no salía en absoluto, sin
    // ningún error visible. Ahora se resuelve con la misma cadena robusta que
    // ya usa el ticket térmico RAW (coincidencia parcial → POS-80 → puerto
    // USB008 → predeterminada del sistema) antes de imprimir.
    const resolvedPrinter = printerName ? await resolvePrinterTargetByPreference(printerName) : null;
    const resolvedDeviceName = resolvedPrinter?.found ? resolvedPrinter.deviceName : '';

    return await new Promise((resolve) => {
      const printWin = new BrowserWindow({
        show: false,
        width: 820,
        height: 900,
        webPreferences: { nodeIntegration: false, contextIsolation: true },
      });

      // 🛡️ FIX BUG CRÍTICO (mismo patrón que 'print-label'): si `did-finish-load`
      // nunca se dispara (archivo temporal bloqueado por el antivirus, disco
      // lento, etc.) esta ventana oculta se quedaba viva para siempre — nunca
      // se llamaba a `refocusMainWindow()` y ningún input de ninguna ventana
      // volvía a recibir teclado hasta reiniciar Electron por completo. Ahora
      // un guard de 20s y un handler de `did-fail-load` garantizan que SIEMPRE
      // se limpie y se recupere el foco, pase lo que pase.
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        try { if (!printWin.isDestroyed()) printWin.destroy(); } catch { /* no-op */ }
        fsPromises.unlink(tmpPath).catch(() => {});
        refocusMainWindow();
        resolve(result);
      };
      const guard = setTimeout(() => {
        finish({ ok: false, reason: 'timeout' });
      }, 20000);

      printWin.webContents.once('did-fail-load', (_e, _code, desc) => {
        finish({ ok: false, reason: desc || 'did-fail-load' });
      });

      printWin.loadFile(tmpPath);

      printWin.webContents.once('did-finish-load', () => {
        setTimeout(async () => {
          // 🖨️ Red de seguridad para tirillas térmicas: si la impresión como
          // imagen no se pudo hacer, el driver de las térmicas genéricas
          // convierte cada tilde o ñ en un ideograma chino que además se come
          // la letra siguiente («INFORMACI靓 DEL TURNO», «AN靓ISIS»). Antes de
          // pasarle el texto al driver se dejan solo caracteres ASCII: sale
          // «INFORMACION» y «ANALISIS», legible y con los números intactos.
          if (raster) {
            try {
              await printWin.webContents.executeJavaScript(`(() => {
                const mapa = { 'ñ': 'n', 'Ñ': 'N', '·': '-', '─': '-', '═': '=', '—': '-', '–': '-', '•': '*', '✓': '', '✔': '', '“': '"', '”': '"', '‘': "'", '’': "'", '¡': '', '¿': '' };
                const limpiar = (s) => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
                  .replace(/[ñÑ·─═—–•✓✔“”‘’¡¿]/g, (c) => mapa[c] ?? '')
                  .replace(/[^\\x20-\\x7E\\n\\r\\t]/g, '');
                const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
                let n; while ((n = w.nextNode())) n.nodeValue = limpiar(n.nodeValue);
                return true;
              })()`);
            } catch { /* si falla, se imprime tal cual */ }
          }

          // Medir el alto real del documento ya renderizado (en píxeles CSS).
          let alturaPx = 0;
          try {
            alturaPx = await printWin.webContents.executeJavaScript(
              'Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)'
            );
          } catch { /* si falla la medición, se usa un alto de respaldo abajo */ }

          // 1mm ≈ 3.7795 px a 96 DPI (el DPI que usa Chromium para CSS).
          const anchoMicrones = Math.round(Number(widthMm || 80) * 1000);
          const altoMmMedido = alturaPx > 0 ? (alturaPx / 3.7795275591) + 4 : 150; // +4mm de margen de seguridad
          const altoMicrones = Math.max(30000, Math.round(altoMmMedido * 1000)); // mínimo 30mm

          printWin.webContents.print(
            {
              silent,
              printBackground: true,
              deviceName: resolvedDeviceName,
              margins: { marginType: 'none' },
              pageSize: { width: anchoMicrones, height: altoMicrones },
            },
            async (success, failureReason) => {
              // 🛡️ FIX: este canal (webContents.print sobre HTML — usado hoy por
              // Cierre de Caja) nunca envía un comando de corte de papel, porque
              // eso no existe en la API de impresión de Chromium: solo el canal
              // RAW ESC/POS (printer:raw-escpos, usado por la factura de venta)
              // puede hacerlo. En un rollo continuo sin corte automático del
              // driver, el siguiente ticket que se imprima (de cualquier tipo)
              // empieza a imprimirse justo donde terminó este, mezclando el pie
              // de ESTE ticket con el encabezado del SIGUIENTE — exactamente el
              // "texto residual de impresiones anteriores" reportado. Se envía
              // un corte RAW explícito a la misma impresora resuelta justo
              // después de que el trabajo HTML termina, para que cada ticket de
              // este canal también quede físicamente cortado.
              if (success && process.platform === 'win32' && resolvedDeviceName) {
                try {
                  const ESC = 0x1B, GS = 0x1D;
                  const cutBytes = Buffer.from([ESC, 0x40, ESC, 0x64, 3, GS, 0x56, 0x41, 0x00]);
                  await sendRawEscPosToWindowsSpool(resolvedDeviceName, cutBytes);
                } catch (cutError) {
                  console.warn('⚠️ No se pudo enviar el corte RAW tras la impresión HTML:', cutError.message);
                }
              }

              fileLogger.writeLog(success ? 'INFO' : 'WARN', 'Tirilla impresa', { modo: 'driver', widthMm, ms: Date.now() - inicio, printer: resolvedDeviceName, error: failureReason || '' });
              finish({ ok: success, reason: failureReason || '' });
            }
          );
        }, 350);
      });

      printWin.on('closed', () => {
        finish({ ok: false, reason: 'window-closed' });
      });
    });
  } catch (err) {
    fsPromises.unlink(tmpPath).catch(() => {});
    return { ok: false, reason: err.message };
  }
});

// ── App Lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  // 🛡️ Caja negra: primera línea del día — usuario de Windows activo y si
  // arrancó sobre un perfil temporal (síntoma típico de "se me borró todo").
  fileLogger.logAppStart({ appVersion: app.getVersion(), platform: process.platform });

  // Arreglos de la pantalla sin compilar: revisa al minuto y cada 30 minutos.
  if (app.isPackaged) {
    try {
      iniciarPantallaRemota({
        indexFabrica: findIndexHtml(),
        equipo: () => getRealMachineUUID(),
        logger: (...partes) => fileLogger.writeLog('INFO', `[pantalla] ${partes.join(' ')}`),
      });
    } catch (e) { console.error('No se pudo iniciar la pantalla descargada:', e?.message); }
  }

  // 🛡️ DIAGNÓSTICO: estado real de aceleración por GPU en este equipo.
  // Esto es lo que permite CONFIRMAR o DESCARTAR con evidencia (no hipótesis)
  // si una pantalla negra reportada por un cliente coincide con GPU en modo
  // software/deshabilitada. Sin esto, "puede ser la GPU" nunca deja de ser
  // una suposición — con esto, cada arranque deja constancia objetiva.
  try {
    const compositingHabilitado = (status) => status?.gpu_compositing === 'enabled';
    const primeraLectura = app.getGPUFeatureStatus();
    fileLogger.writeLog('INFO', 'Estado de GPU al arrancar', { gpuStatus: primeraLectura, safeModeActivo: gpuSafeModeActivo });

    // 🛡️ FIX FLUIDEZ: si Chromium ya decidió por su cuenta que este equipo no
    // tiene compositing por hardware real (típico en iGPUs viejas tipo Intel
    // HD 520 con drivers antiguos que Chromium tiene en lista negra), seguir
    // enviando switches que ASUMEN aceleración disponible ('enable-gpu-rasterization',
    // 'enable-zero-copy', etc. — ver arriba) solo hace que Chromium intente y
    // descarte esas rutas de GPU en cada arranque antes de caer a software,
    // gastando CPU en un equipo que ya tiene solo 2 núcleos. Si detectamos
    // esto UNA vez, activamos el mismo modo seguro que ya usa el blindaje
    // anti-crash-loop (app.disableHardwareAcceleration() en el próximo
    // arranque) para que Chromium arranque directo en software, sin negociar
    // GPU — arranque más liviano y más CPU libre para pintar la UI a tiempo.
    if (!compositingHabilitado(primeraLectura) && !gpuSafeModeActivo) {
      // 🛡️ FIX FALSO POSITIVO (evidencia real: equipo con GPU perfectamente
      // funcional en Chrome quedó con este modo activado ~7 semanas por una
      // sola lectura mala). getGPUFeatureStatus() justo al arrancar puede leer
      // el proceso de GPU antes de que termine de negociar compositing. Como
      // 'software-detected' NUNCA se autolimpiaba (ver did-finish-load más
      // abajo), una lectura temprana equivocada dejaba la app en software
      // para siempre. Se confirma con una segunda lectura antes de comprometerse.
      await new Promise((resolve) => setTimeout(resolve, 800));
      const segundaLectura = app.getGPUFeatureStatus();
      fileLogger.writeLog('INFO', 'Segunda lectura de GPU (confirmación)', { gpuStatus: segundaLectura });

      if (!compositingHabilitado(segundaLectura)) {
        fileLogger.writeLog('WARN', 'GPU sin compositing por hardware real confirmado en 2 lecturas — activando modo seguro de GPU para el próximo arranque (arranque más liviano)', { primeraLectura, segundaLectura });
        try { fs.writeFileSync(GPU_SAFE_MODE_FLAG, `software-detected:${Date.now()}`, 'utf8'); } catch { /* no-op */ }
        app.relaunch();
        app.exit(0);
        return;
      }
      fileLogger.writeLog('INFO', 'Falso positivo de GPU descartado en la segunda lectura — se continúa con aceleración por hardware');
    }
  } catch (e) {
    fileLogger.writeLog('WARN', 'No se pudo leer el estado de GPU', { error: e.message });
  }

  // Abrir puertos LAN en el Firewall de Windows de forma silenciosa
  setupWindowsFirewall().catch(() => {});

  // 🚀 Precalienta el worker de impresión (arranca PowerShell + compila/carga
  // el helper .NET) durante el arranque de la app, no en la primera venta —
  // así el cajero nunca paga ese costo único al cobrar. Solo aplica en
  // Windows; si falla (sin impresora configurada todavía, etc.) no bloquea
  // el arranque — la siguiente impresión real vuelve a intentarlo.
  if (process.platform === 'win32') {
    ensurePrinterWorker().catch(() => {});
  }

  createSplash();
  // Crear ventana principal en paralelo (splash cubre el inicio)
  createWindow();

  iniciarAutoUpdater(mainWindow);

  // Precalentar Piper TTS en segundo plano: así el modelo ya está cargado
  // (~1.5s) cuando llegue el primer anuncio de Codec Verify, no en ese momento.
  setTimeout(() => { try { asegurarPiperActivo(); } catch { /* no-op */ } }, 3000);

  // 🛡️ FIX: la inicialización de hardware (USB/seriales) se difiere hasta
  // DESPUÉS de mostrar la ventana. La detección de hotplug de la librería
  // 'usb' (usb.on('attach'/'detach')) puede tardar varios segundos en
  // enumerar dispositivos en equipos con controladores USB problemáticos —
  // antes esto corría ANTES de crear la ventana y bloqueaba el arranque,
  // dejando el login visible pero sin responder al teclado. Ahora corre en
  // segundo plano sin retrasar la interactividad de la app.
  setTimeout(() => {
    try { deviceManager.initialize(); } catch (error) { console.error('❌ Error inicializando DeviceManager:', error); }
  }, 0);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// 🛡️ Backup blindado al cerrar limpiamente: antes de salir, le pedimos al
// renderer que genere un último respaldo (única parte del proceso que puede
// leer el IndexedDB) y esperamos su confirmación con un tope de tiempo, para
// nunca dejar la app colgada si algo falla.
let quitBackupSolicitado = false;
app.on('before-quit', (event) => {
  try {
    if (lanMode === 'server') lanServer.stop();
    if (lanMode === 'client') lanClient.stop();
  } catch {}
  try {
    deviceManager.cleanup();
  } catch (error) {
    console.error('⚠️ Error durante cleanup de deviceManager en before-quit:', error);
  }

  if (!quitBackupSolicitado && mainWindow && !mainWindow.isDestroyed()) {
    quitBackupSolicitado = true;
    event.preventDefault();
    fileLogger.writeLog('INFO', 'Cierre limpio detectado — solicitando backup final al renderer');

    const finalizarSalida = () => {
      clearTimeout(guardaTiempo);
      app.exit(0);
    };
    const guardaTiempo = setTimeout(() => {
      fileLogger.writeLog('WARN', 'El backup de cierre no respondió a tiempo — se continúa el cierre igualmente');
      finalizarSalida();
    }, 6000);

    ipcMain.once('backup:on-quit-complete', finalizarSalida);
    try {
      mainWindow.webContents.send('app:before-quit-backup');
    } catch {
      finalizarSalida();
    }
  }
});

app.on('will-quit', () => {
  try {
    deviceManager.cleanup();
  } catch (error) {
    console.error('⚠️ Error durante cleanup de deviceManager en will-quit:', error);
  }
  try {
    if (piperProceso && !piperProceso.killed) piperProceso.kill();
  } catch { /* no-op */ }
  try {
    if (printerWorkerProcess && !printerWorkerProcess.killed) printerWorkerProcess.kill();
  } catch { /* no-op */ }
});

// 🛡️ INSTRUMENTACIÓN DE DIAGNÓSTICO: cierre inesperado del proceso completo.
// A diferencia de mainWindow.webContents.on('render-process-gone') (que ya
// existe arriba y dispara la recuperación automática), estos son a nivel
// `app` — cubren CUALQUIER ventana/proceso hijo, no solo la principal, y
// dejan constancia en la caja negra de auditoría para poder diferenciar con
// evidencia un crash real de un app.quit()/app.exit() intencional.
app.on('render-process-gone', (_event, webContents, details) => {
  fileLogger.writeLog('CRITICAL', 'app: render-process-gone', {
    reason: details.reason,
    exitCode: details.exitCode,
    url: webContents?.getURL?.() || null,
  });
});

app.on('child-process-gone', (_event, details) => {
  fileLogger.writeLog('CRITICAL', 'app: child-process-gone', {
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
    name: details.name,
  });
});

// Deprecado desde Electron 11 (reemplazado por child-process-gone), pero se
// mantiene por si la versión de Electron en producción aún lo emite.
app.on('gpu-process-crashed', (_event, killed) => {
  fileLogger.writeLog('CRITICAL', 'app: gpu-process-crashed', { killed });
});

app.on('window-all-closed', () => {
  fileLogger.writeLog('WARN', 'app: window-all-closed', { platform: process.platform });
});

// Manejo de errores no capturados en el proceso principal
process.on('uncaughtException', (err) => {
  console.error('❌ Error no capturado en main:', err);
  fileLogger.writeLog('CRITICAL', 'Error no capturado en el proceso principal — process.on(uncaughtException)', { message: err.message, stack: err.stack });
});

process.on('unhandledRejection', (reason) => {
  console.error('❌ Promise rechazada en main:', reason);
  fileLogger.writeLog('ERROR', 'Promise rechazada sin manejar en el proceso principal — process.on(unhandledRejection)', { reason: String(reason) });
});

console.log(`🚀 CODEC POS v2.0.1 | OS: ${process.platform} ${os.arch()} | Node: ${process.version}`);