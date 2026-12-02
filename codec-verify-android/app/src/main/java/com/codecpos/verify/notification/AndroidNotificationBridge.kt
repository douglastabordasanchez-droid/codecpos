package com.codecpos.verify.notification

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.codecpos.verify.R
import com.codecpos.verify.data.Prefs
import com.codecpos.verify.ui.DocumentosNativos

/**
 * Expuesto a la PWA (que corre dentro del WebView) como `window.AndroidCodecVerify`
 * — ver `addJavascriptInterface` en MainActivity y `src/pwa/lib/androidBridge.ts`
 * del lado web. La PWA llama a esto apenas hay una sesión activa; no existe
 * ningún flujo de login/emparejamiento separado en la app nativa.
 *
 * Los métodos `@JavascriptInterface` corren en un hilo en segundo plano
 * (no el hilo de UI) — por eso Prefs (EncryptedSharedPreferences) es seguro
 * llamarlo directo aquí sin bloquear el WebView. `onAbrirAjustes` sí toca
 * estado de Compose, así que se despacha al hilo principal con un Handler.
 */
class AndroidNotificationBridge(
    private val context: Context,
    private val prefs: Prefs,
    private val onAbrirAjustes: () -> Unit,
    private val onPedirPermisoNotificaciones: () -> Unit,
    private val onAutenticarConHuella: (requestId: String) -> Unit,
    private val huellaDisponibleEnDispositivo: () -> Boolean,
    /** La actividad visible: compartir e imprimir necesitan abrir pantallas del sistema. */
    private val actividad: () -> android.app.Activity?,
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun guardarSesion(webhookToken: String, nombreNegocio: String) {
        if (webhookToken.isBlank()) return
        prefs.guardarEmparejamiento(webhookToken, nombreNegocio.ifBlank { null }, emptySet())
        // Emparejada: el lector se reconecta, arranca el guardián y se quita el aviso de "sin sesión".
        mainHandler.post {
            PagoNotificationListenerService.pedirReconexion(context.applicationContext)
            GuardianEscuchaService.iniciar(context.applicationContext)
            GuardianEscuchaService.quitarAvisoSinSesion(context.applicationContext)
        }
    }

    @JavascriptInterface
    fun cerrarSesion() {
        prefs.limpiar()
        // Sin sesión la app ya no escucha pagos: se avisa con una notificación fija para que no pase en silencio.
        mainHandler.post {
            context.applicationContext.stopService(android.content.Intent(context.applicationContext, GuardianEscuchaService::class.java))
            GuardianEscuchaService.avisarSinSesion(context.applicationContext)
        }
    }

    /** Desde la 1.5.0: Mis finanzas lee lo que entra y sale de las billeteras de este celular. */
    @JavascriptInterface
    fun activarFinanzas(token: String) {
        if (token.isBlank()) return
        prefs.finanzasToken = token
        mainHandler.post { PagoNotificationListenerService.pedirReconexion(context.applicationContext) }
    }

    @JavascriptInterface
    fun desactivarFinanzas() {
        prefs.finanzasToken = null
    }

    @JavascriptInterface
    fun finanzasActivas(): Boolean = !prefs.finanzasToken.isNullOrBlank()

    /** Desde la 1.5.2: ¿Android deja a Codec Verify leer las notificaciones? Sin eso no se anota nada. */
    @JavascriptInterface
    fun lectorConPermiso(): Boolean = GuardianEscuchaService.tienePermiso(context.applicationContext)

    // 🔧 UX: antes había un ícono flotante propio (⚙️) además de la sección
    // "Automatización de pagos" de Configuración en la PWA — dos lugares de
    // ajustes confundían. Ahora Configuración tiene un botón que llama a
    // esto para abrir el mismo panel nativo (permisos + estado del listener).
    @JavascriptInterface
    fun abrirAjustesNotificaciones() {
        mainHandler.post { onAbrirAjustes() }
    }

    /**
     * Los WebView no implementan de forma uniforme Notification.requestPermission().
     * Esta entrada permite que el botón de avisos de Alimentos y Bebidas use el
     * diálogo real de Android en lugar de quedarse sin respuesta.
     */
    @JavascriptInterface
    fun pedirPermisoNotificaciones() {
        mainHandler.post { onPedirPermisoNotificaciones() }
    }

    @JavascriptInterface
    fun permisoNotificacionesConcedido(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    /** Muestra el aviso de una comanda con el canal nativo, aun dentro del WebView. */
    @JavascriptInterface
    fun avisarCambioComanda(titulo: String, cuerpo: String, estado: String, tag: String) {
        if (!permisoNotificacionesConcedido()) return

        val channelId = "pedidos_comandas"
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Pedidos y comandas",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "Avisos cuando cocina cambia el estado de un pedido"
                enableVibration(true)
                vibrationPattern = if (estado == "listo") longArrayOf(0, 260, 110, 260, 110, 360) else longArrayOf(0, 150, 80, 150)
            }
            manager.createNotificationChannel(channel)
        }

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(titulo.take(80))
            .setContentText(cuerpo.take(180))
            .setStyle(NotificationCompat.BigTextStyle().bigText(cuerpo.take(360)))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(context).notify(tag.take(100), tag.hashCode(), notification)
    }

    /**
     * Huella dactilar nativa para el autobloqueo de la PWA (src/pwa/lib/huellaLock.ts).
     * WebAuthn del navegador no es confiable dentro de este WebView -- se usa
     * BiometricPrompt del sistema operativo en su lugar, que sí es consistente
     * en cualquier Android moderno. `requestId` viaja de ida y vuelta para que
     * la PWA pueda resolver la Promise correcta si hay más de una solicitud en
     * vuelo (ver window.__codecVerifyHuellaCallback en androidBridge.ts).
     */
    @JavascriptInterface
    fun autenticarConHuella(requestId: String) {
        mainHandler.post { onAutenticarConHuella(requestId) }
    }

    @JavascriptInterface
    fun huellaDisponible(): Boolean = huellaDisponibleEnDispositivo()

    /** Pago detectado (en este u otro celular del negocio): suena fuerte y notifica, ver AlertaPagos. */
    @JavascriptInterface
    fun avisarPago(id: String, monto: Double, titulo: String, cuerpo: String, frase: String, sonido: Boolean, notificacion: Boolean, voz: Boolean) {
        AlertaPagos.alertarDesdeWeb(context, id, titulo, cuerpo, frase, sonido, notificacion, voz)
    }

    /** Comparte un archivo (la factura en PDF) con la hoja de compartir de Android. Desde la versión 1.1.5. */
    @JavascriptInterface
    fun compartirArchivo(base64: String, nombre: String, mime: String, texto: String): Boolean = try {
        val archivo = DocumentosNativos.guardarTemporal(context, base64, nombre)
        mainHandler.post { DocumentosNativos.compartir(actividad() ?: context, archivo, mime, texto) }
        true
    } catch (_: Exception) {
        false
    }

    /** Imprime un PDF con el servicio de impresión de Android. Desde la versión 1.1.5. */
    @JavascriptInterface
    fun imprimirPdf(base64: String, nombre: String): Boolean = try {
        val archivo = DocumentosNativos.guardarTemporal(context, base64, nombre)
        val visible = actividad()
        if (visible == null) false else {
            mainHandler.post { DocumentosNativos.imprimirPdf(visible, archivo, nombre) }
            true
        }
    } catch (_: Exception) {
        false
    }

    /**
     * Se abrió la campanita (Alertas): se quitan los avisos de la app de la barra de
     * Android y con ellos el número sobre el ícono. Desde la versión 1.1.7.
     */
    @JavascriptInterface
    fun limpiarNotificaciones() {
        try { NotificationManagerCompat.from(context).cancelAll() } catch (_: Exception) { /* nada que limpiar */ }
    }

    /** La app web avisa si Codec Verify está encendido en el POS: apagado, el lector no lee ningún aviso. */
    @JavascriptInterface
    fun configurarCodecVerify(activo: Boolean) {
        prefs.codecVerifyActivo = activo
    }

    /** La app web guarda aquí si este celular suena y notifica los pagos (lo usa el lector nativo). */
    @JavascriptInterface
    fun configurarAlertasPago(sonido: Boolean, notificacion: Boolean, voz: Boolean) {
        prefs.alertaSonido = sonido
        prefs.alertaNotificacion = notificacion
        prefs.alertaVoz = voz
    }

    /**
     * Conecta el correo del negocio (respaldo de las notificaciones, ver LectorCorreo).
     * La clave de aplicación se guarda cifrada aquí y no vuelve a la web. Desde la versión 1.4.0.
     */
    @JavascriptInterface
    fun configurarCorreo(correo: String, clave: String, servidor: String, remitentesExtra: String) {
        val c = correo.trim().lowercase()
        if (c.isBlank() || !c.contains('@')) return
        prefs.correoUsuario = c
        if (clave.isNotBlank()) prefs.correoClave = clave.replace(" ", "")
        prefs.correoServidor = servidor.trim().ifBlank { LectorCorreo.servidorPara(c) }
        prefs.correoRemitentesExtra = remitentesExtra.trim()
        prefs.correoUltimoUid = 0L // se empieza desde los correos que lleguen ahora
        prefs.correoUltimoError = null
        prefs.correoUltimaRevision = 0L
        prefs.correoActivo = true
        mainHandler.post { GuardianEscuchaService.iniciar(context.applicationContext) }
        LectorCorreo.revisarAhora(context)
    }

    @JavascriptInterface
    fun desactivarCorreo() {
        prefs.correoActivo = false
        prefs.correoClave = null
        prefs.correoUltimoError = null
        LectorCorreo.reiniciar()
    }

    /** Estado del correo para la web (sin la clave). */
    @JavascriptInterface
    fun estadoCorreo(): String = org.json.JSONObject().apply {
        put("activo", prefs.correoActivo)
        put("correo", prefs.correoUsuario ?: "")
        put("servidor", prefs.correoServidor ?: "")
        put("remitentesExtra", prefs.correoRemitentesExtra)
        put("tieneClave", !prefs.correoClave.isNullOrBlank())
        put("ultimaRevision", prefs.correoUltimaRevision)
        put("ultimoError", prefs.correoUltimoError ?: "")
        put("ultimoPago", prefs.correoUltimoPago ?: "")
    }.toString()
}
