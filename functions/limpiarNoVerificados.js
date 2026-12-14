// Autónomo (nivel 2): cada día borra las cuentas de correo/contraseña que
// NO verificaron su correo tras un periodo de gracia. Mantiene la base limpia
// y evita que se acumulen cuentas falsas. Determinista y seguro:
//  · solo toca cuentas password (Google llega verificado por el proveedor),
//  · respeta el periodo de gracia (DIAS_GRACIA),
//  · NUNCA borra admins ni miembros,
//  · no envía correos.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { logger } = require("firebase-functions");

const DIAS_GRACIA = 3; // días para verificar antes de borrar la cuenta

exports.limpiarNoVerificados = onSchedule(
  { schedule: "30 3 * * *", timeZone: "America/Guayaquil", region: "us-east1", memory: "256MiB" },
  async () => {
    const db = getFirestore();
    const auth = getAuth();
    const limite = Date.now() - DIAS_GRACIA * 24 * 60 * 60 * 1000;
    let borrados = 0;
    let revisados = 0;
    let pageToken;
    do {
      const res = await auth.listUsers(1000, pageToken);
      pageToken = res.pageToken;
      for (const u of res.users) {
        revisados++;
        if (u.emailVerified) continue; // ya verificó
        // Solo cuentas de correo/contraseña (las de Google llegan verificadas).
        const soloPassword = u.providerData.length > 0 &&
          u.providerData.every((p) => p.providerId === "password");
        if (!soloPassword) continue;
        const creado = Date.parse(u.metadata.creationTime);
        if (!creado || creado > limite) continue; // aún dentro del periodo de gracia

        // Salvaguarda: nunca borrar una cuenta con privilegios.
        try {
          const docSnap = await db.doc(`users/${u.uid}`).get();
          const d = docSnap.exists ? docSnap.data() : null;
          if (d && (d.isAdmin === true || d.isMember === true)) continue;
          await db.doc(`users/${u.uid}`).delete().catch(() => {});
          await auth.deleteUser(u.uid);
          borrados++;
        } catch (e) {
          logger.warn("No se pudo borrar cuenta sin verificar", { uid: u.uid, err: e.message });
        }
      }
    } while (pageToken);
    logger.info(`limpiarNoVerificados: ${borrados} cuentas borradas de ${revisados} revisadas (gracia ${DIAS_GRACIA} días)`);
  }
);
