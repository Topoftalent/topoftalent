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
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { logger } = require("firebase-functions");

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
    const artistId = event.params.artistId;
    const rlRef = db.doc(`rate_limits/${userId}`);

    // Transaccion: lee los contadores del dia POR ARTISTA, decide, escribe.
    // El limite es por artista (DAILY_LIMIT comentarios/artista/dia).
    const overLimit = await db.runTransaction(async (tx) => {
      const rlDoc = await tx.get(rlRef);
      let counts = {};
      if (rlDoc.exists && rlDoc.data().date === today) {
        counts = rlDoc.data().counts || {};
      }
      const n = counts[artistId] || 0;
      if (n >= DAILY_LIMIT) return true;
      counts[artistId] = n + 1;
      // Sin merge: reescribimos el doc completo (ya reconstruido), lo que
      // ademas resetea limpio al cambiar de dia y migra el formato viejo.
      tx.set(rlRef, { date: today, counts: counts });
      return false;
    });

    // Si paso el limite, elimina el comentario recien creado.
    if (overLimit) {
      await snap.ref.delete();
      return;
    }

    // Anti-spam: borra comentarios de TEXTO IDENTICO del mismo usuario en el
    // mismo artista (evita repetir el mismo comentario para inflar la seccion).
    const norm = String(data.text || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (norm) {
      const listSnap = await db
        .collection("comments").doc(artistId).collection("list")
        .where("userId", "==", userId).get();
      let dup = false;
      listSnap.forEach((d) => {
        if (d.id === snap.id) return; // no comparar consigo mismo
        const t = String((d.data() || {}).text || "").trim().toLowerCase().replace(/\s+/g, " ");
        if (t === norm) dup = true;
      });
      if (dup) {
        await snap.ref.delete();
      }
    }
  }
);

// ── MODERACION: ban automatico por reportes ─────────────────────
// Cuando 3 personas DISTINTAS reportan los comentarios de un usuario,
// se suspende su cuenta 1 semana (bannedUntil). No apila baneos ni
// toca admins. La expulsion se hace cumplir en reglas (comentar) y en
// el cliente (login + comentar).
const BAN_REPORTS = 3;
const BAN_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 1 semana

exports.onReportCreated = onDocumentCreated(
  "reports/{reportId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const r = snap.data() || {};
    const reportedUserId = r.reportedUserId;
    if (!reportedUserId) return; // reportes sin uid del autor no se pueden accionar

    // Cuenta reporteros DISTINTOS contra este usuario.
    const qs = await db
      .collection("reports")
      .where("reportedUserId", "==", reportedUserId)
      .get();
    const reporters = new Set();
    qs.forEach((d) => {
      const x = d.data() || {};
      if (x.reportedBy) reporters.add(x.reportedBy);
    });
    if (reporters.size < BAN_REPORTS) return;

    const userRef = db.doc(`users/${reportedUserId}`);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return;
    const u = userSnap.data() || {};
    if (u.isAdmin === true) return; // nunca banear admins

    const now = Date.now();
    const existing = u.bannedUntil && u.bannedUntil.toMillis ? u.bannedUntil.toMillis() : 0;
    if (existing > now) return; // ya esta baneado; no apilar

    await userRef.update({
      bannedUntil: new Date(now + BAN_DURATION_MS),
      bannedAt: FieldValue.serverTimestamp(),
      bannedReason: `${reporters.size} reportes`,
    });
    logger.info("usuario suspendido 1 semana por reportes", {
      uid: reportedUserId,
      reporters: reporters.size,
    });
  }
);
