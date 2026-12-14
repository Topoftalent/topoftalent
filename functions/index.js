// ─────────────────────────────────────────────────────────────────
// TOP OF TALENT · Cloud Functions
// Limite de comentarios del lado servidor (a prueba de manipulacion).
//
// El limite del navegador (getCommentCountToday) es la primera linea:
// buena para UX ("quedan N"), pero un usuario podria manipularlo.
// Esta funcion es el respaldo autoritativo: cuenta en un doc que el
// cliente NO puede tocar (rate_limits, bloqueado por reglas) y borra
// los comentarios que pasen el limite diario.
// ─────────────────────────────────────────────────────────────────
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();

// Motor de notificaciones por email (Brevo). Debe ir DESPUÉS de initializeApp().
const notificaciones = require("./notificaciones");
exports.onUserCreated = notificaciones.onUserCreated;
exports.onMemberActivated = notificaciones.onMemberActivated;
exports.activarMembresia = notificaciones.activarMembresia;
exports.enviarResetPassword = notificaciones.enviarResetPassword; // reset de contraseña con la marca
exports.confirmarEmail = notificaciones.confirmarEmail;          // marca el doc verificado + bienvenida tras verificar
exports.reenviarVerificacion = notificaciones.reenviarVerificacion; // reenvía el correo de verificación
exports.baja = notificaciones.baja;                            // baja de 1 clic desde el pie del correo

// Motor de engagement (programado, requiere Blaze).
const engagement = require("./engagement");
exports.engagementDiario = engagement.engagementDiario;

// Contenido automático (resumen semanal + contenido mensual).
const contenido = require("./contenido");
exports.resumenSemanal = contenido.resumenSemanal;             // viernes 11:00 · TOP 7 + tu #1 + tu puesto + comunidad (personalizado)
exports.nuevoContenidoMensual = contenido.nuevoContenidoMensual; // día 1 11:00 · nuevos eventos del mes + comunidad activa

// Mantenimiento autónomo (programado): oculta eventos vencidos cada día 03:00. Sin correos.
const limpiarEventos = require("./limpiarEventos");
exports.limpiarEventosVencidos = limpiarEventos.limpiarEventosVencidos;

// Mantenimiento autónomo (programado): borra cuentas sin verificar tras el
// periodo de gracia (03:30 diario). Nunca toca admins ni miembros. Sin correos.
const limpiarNoVerificados = require("./limpiarNoVerificados");
exports.limpiarNoVerificados = limpiarNoVerificados.limpiarNoVerificados;

// Notificaciones de comunidad (triggers): conectan los toggles eventos,
// novedades y comunidad con eventos reales de Firestore.
const comunidad = require("./comunidad");
exports.onEventosActualizados = comunidad.onEventosActualizados; // off-cycle: aviso al bumpear config/eventos (el flujo normal es mensual)
exports.onNuevoOtroTalento = comunidad.onNuevoOtroTalento;    // novedades: nuevo Otro Talento (con nombre + @ + ficha)
// Black Sessions: PAUSADO (no se despliega). La función sigue en comunidad.js
// por si se reactiva más adelante; para reactivarla, volver a exportarla aquí.
// exports.onBlackSessionsActivo = comunidad.onBlackSessionsActivo;
// Comunidad "activa": FUSIONADO en el resumen semanal del viernes. El correo
// suelto queda retirado para no duplicar. La función sigue en comunidad.js.
// exports.onComentarioComunidad = comunidad.onComentarioComunidad;

const autoriz = require("./autorizaciones");
exports.onAutorizacion = autoriz.onAutorizacion;

// GA4 en el dashboard (Analytics Data API, solo admins).
const ga = require("./getAnalytics");
exports.getAnalytics = ga.getAnalytics;

const DAILY_LIMIT = 5; // comentarios por usuario por dia

exports.enforceCommentLimit = onDocumentCreated(
  "comments/{artistId}/list/{commentId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data() || {};
    const userId = data.userId;
    if (!userId) return;

    const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD (UTC)
    const rlRef = db.doc(`rate_limits/${userId}`);

    // Transaccion: lee el contador del dia, decide, escribe.
    const overLimit = await db.runTransaction(async (tx) => {
      const rlDoc = await tx.get(rlRef);
      let count = 0;
      if (rlDoc.exists && rlDoc.data().date === today) {
        count = rlDoc.data().count || 0;
      }
      if (count >= DAILY_LIMIT) return true;
      tx.set(rlRef, { date: today, count: count + 1 }, { merge: true });
      return false;
    });

    // Si paso el limite, elimina el comentario recien creado.
    if (overLimit) {
      await snap.ref.delete();
    }
  }
);
