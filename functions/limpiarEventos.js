// Autónomo (nivel 2): cada día oculta los eventos cuya fecha_fin ya pasó.
// Determinista y seguro: solo pone active:false, NO envía correos.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore } = require("firebase-admin/firestore");
const { logger } = require("firebase-functions");

exports.limpiarEventosVencidos = onSchedule(
  { schedule: "0 3 * * *", timeZone: "America/Guayaquil", region: "us-east1", memory: "256MiB" },
  async () => {
    const db = getFirestore();
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const snap = await db.collection("eventos").get();
    const batch = db.batch();
    let n = 0;
    snap.forEach((d) => {
      const e = d.data();
      if (e.fecha_fin && e.fecha_fin < today && e.active !== false) {
        batch.update(d.ref, { active: false });
        n++;
      }
    });
    if (n) await batch.commit();
    logger.info(`limpiarEventosVencidos: ${n} eventos ocultados (hoy ${today})`);
  }
);
