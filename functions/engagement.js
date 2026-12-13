// ─────────────────────────────────────────────────────────────────
// TOP OF TALENT · Notificaciones de engagement (programadas)
//
// UNA función diaria (20:00 Ecuador) que revisa Firestore y envía por
// Brevo según el día de la semana y las condiciones de cada usuario:
//   - Recordatorio de voto (8h)      · una sola vez al reabrirse las 8h
//   - Invitación a votar (nunca votó)· martes y jueves
//   - Quedaste fuera del Top Fans    · automático, máx 1 vez al día
//   - Inactividad (solo si YA votó)  · miércoles, tras 1 semana sin actividad
// El correo "tu artista es #1" ya NO vive aquí: se fusionó en el
// resumen semanal del viernes (contenido.js).
//
// Respeta: preferencias (user.prefs.*, default ON), anti-repetición
// (marcas en el doc del usuario) y solo miembros (isMember == true).
// ─────────────────────────────────────────────────────────────────
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { logger } = require("firebase-functions");
const noti = require("./notificaciones");

const BREVO_API_KEY = noti.BREVO_API_KEY;
const SITE = noti.SITE;
const db = getFirestore();

const OCHO_HORAS_MS    = 8 * 3600 * 1000;
const INACTIVIDAD_DIAS = 7;   // 1 semana sin actividad (voto/comentario/ingreso)
const REPETIR_INVITAR_DIAS = 4;
const REPETIR_INACTIV_DIAS = 7;
const REPETIR_FUERATOP_DIAS = 1; // "Te superaron": máx 1 aviso al día por persona
const TOP_FANS_N = 10;

const SLUGS = {
  artista1: "alex-ponce", artista2: "johann-vera", artista3: "mar-rendon",
  artista4: "jombriel", artista5: "alex-krack", artista6: "dicapo",
  artista7: "kenny-die", artista8: "yilda", artista9: "ren-kai", artista10: "blanko",
};
const NOMBRES = {
  artista1: "Alex Ponce", artista2: "Johann Vera", artista3: "Mar Rendón",
  artista4: "Jombriel", artista5: "Alex Krack", artista6: "Dicapo",
  artista7: "Kenny Die", artista8: "Yilda", artista9: "Ren Kai", artista10: "Blanko",
};
function linkArtista(id) { return `${SITE}/${SLUGS[id] || id}`; }
function nombreArtista(id, mapa) { return mapa[id] || NOMBRES[id] || "tu artista"; }
function prefOn(user, key) { return !user.prefs || user.prefs[key] !== false; }
function nombreDe(u) { return u.nombre || u.username || u.firstName || ""; }
function msDe(ts) { return ts && ts.toMillis ? ts.toMillis() : 0; }

// ── Núcleo reutilizable ────────────────────────────────────────────
// Devuelve { enviados, report:[{tipo,email}], errores }.
// dryRun=true: NO envía ni escribe marcas; solo reporta qué haría.
async function procesarEngagement({ apiKey, day, dryRun }) {
  const { sendEmail } = noti._helpers;
  const ahora = Date.now();

  const [usersSnap, votesSnap, artistasSnap] = await Promise.all([
    db.collection("users").where("isMember", "==", true).get(),
    db.collectionGroup("fans").get(),
    db.collection("artistas").get(),
  ]);

  const artistaNombre = {};
  artistasSnap.forEach((d) => { artistaNombre[d.id] = (d.data().name || d.data().nombre || d.id); });

  const votosPorUser = {};
  const fansPorArtista = {};
  votesSnap.forEach((d) => {
    const parent = d.ref.parent.parent;
    if (!parent) return;
    const uid = d.id, artistId = parent.id, data = d.data();
    const total = data.total || 0, lastMs = msDe(data.lastVote);
    (fansPorArtista[artistId] = fansPorArtista[artistId] || []).push({ uid, total, lastMs });
    const u = (votosPorUser[uid] = votosPorUser[uid] || { topId: null, topTotal: -1, topLastMs: 0, latestMs: 0 });
    if (total > u.topTotal) { u.topTotal = total; u.topId = artistId; u.topLastMs = lastMs; }
    if (lastMs > u.latestMs) u.latestMs = lastMs;
  });

  const report = [];
  const errores = [];
  const tareas = [];
  let enviados = 0;

  async function enviar(tipo, user, correo, marca) {
    report.push({ tipo, email: correo.to });
    if (dryRun) return;
    if (user && user._ref) correo.unsub = noti.unsubUrl(user._ref.id, user.unsubToken);
    try {
      await sendEmail(correo, apiKey);
      enviados++;
      if (marca) tareas.push(user._ref.set(marca, { merge: true }));
    } catch (e) {
      errores.push({ email: correo.to, error: e.message });
    }
  }

  for (const doc of usersSnap.docs) {
    const u = doc.data();
    if (!u.email) continue;
    u._ref = doc.ref;
    const nombre = nombreDe(u);
    const mv = votosPorUser[doc.id];

    // A · Recordatorio voto 8h (diario)
    if (prefOn(u, "voto") && mv && mv.topId) {
      const topLast = mv.topLastMs || 0;
      const pasaron8h = (ahora - topLast) >= OCHO_HORAS_MS;
      const yaAvisado = (u.voto8hRemindedForMs || 0) === topLast;
      if (topLast && pasaron8h && !yaAvisado) {
        const artista = artistaNombre[mv.topId] || "tu artista";
        await enviar("voto8h", u, {
          to: u.email,
          subject: `Tu voto por ${artista} vuelve a contar`,
          preheader: "Cada voto define quién sube al TOP.",
          titulo: "Tu voto puede mover el ranking",
          cuerpoHtml: `Ya pasaron las 8 horas: tu voto por <b>${artista}</b> vuelve a estar disponible. El ranking lo deciden los fans que votan. Haz que el tuyo pese.`,
          textoBoton: "Votar ahora",
          linkBoton: linkArtista(mv.topId),
        }, { voto8hRemindedForMs: topLast });
      }
    }

    // B · Invitación a votar (nunca votó) · martes(2)/jueves(4)
    if ((day === 2 || day === 4) && prefOn(u, "voto") && u.hasVoted !== true && !mv) {
      const ult = msDe(u.invitarVotarAt);
      if (!ult || (ahora - ult) > REPETIR_INVITAR_DIAS * 86400000) {
        await enviar("invitarVotar", u, {
          to: u.email,
          subject: `${nombre ? nombre + ", t" : "T"}ú decides quién llega al TOP`,
          preheader: "Tu voto tiene poder. Úsalo.",
          titulo: "Tu voto tiene poder",
          cuerpoHtml: `En Top of Talent el ranking lo deciden los fans, no un jurado. Elige a tu artista, dale tu voto y entra a su Top Fans. Mientras más votas, más pesa tu voz en la escena.`,
          textoBoton: "Elegir y votar",
          linkBoton: `${SITE}/talento`,
        }, { invitarVotarAt: FieldValue.serverTimestamp() });
      }
    }

    // D · Inactividad · miércoles(3)
    // Solo a quien YA votó: así nunca choca con "invitar a votar" (mar/jue),
    // que va dirigida a quien nunca votó. Audiencias separadas = sin solape.
    if (day === 3 && prefOn(u, "voto") && mv && mv.topId) {
      const ultAct = msDe(u.lastActivityAt);
      const inactivo = ultAct && (ahora - ultAct) > INACTIVIDAD_DIAS * 86400000;
      const ultAviso = msDe(u.inactividadAt);
      if (inactivo && (!ultAviso || (ahora - ultAviso) > REPETIR_INACTIV_DIAS * 86400000)) {
        const artista = artistaNombre[mv.topId] || "tu artista";
        const link = linkArtista(mv.topId);
        await enviar("inactividad", u, {
          to: u.email,
          subject: "El ranking se movió sin ti",
          preheader: "Otros fans están subiendo a sus artistas.",
          titulo: "La competencia no se detiene",
          cuerpoHtml: `Mientras no votas, otros fans siguen subiendo a sus artistas en el ranking. Vuelve y haz que <b>${artista}</b> pelee por el TOP. Tu voto puede cambiar las posiciones.`,
          textoBoton: "Volver y votar",
          linkBoton: link,
        }, { inactividadAt: FieldValue.serverTimestamp() });
      }
    }
  }

  // C · Quedaste fuera del Top Fans · automático (cualquier día, máx 1/día por persona)
  // Con pocos usuarios el Top Fans cambia mucho; el cooldown evita cansar.
  {
    const stateRef = db.doc("noti_state/topfans");
    const prevSnap = await stateRef.get();
    const prev = prevSnap.exists ? (prevSnap.data().porArtista || {}) : {};
    const nuevo = {};
    const userDe = {};
    const avisadosFuera = new Set(); // tope dentro de la misma corrida
    usersSnap.forEach((d) => { const x = d.data(); x._ref = d.ref; userDe[d.id] = x; });

    for (const artistId of Object.keys(fansPorArtista)) {
      const orden = fansPorArtista[artistId].slice()
        .sort((a, b) => (b.total - a.total) || (a.lastMs - b.lastMs))
        .slice(0, TOP_FANS_N).map((f) => f.uid);
      nuevo[artistId] = orden;
      const antes = prev[artistId] || [];
      for (const uid of antes.filter((x) => !orden.includes(x))) {
        const user = userDe[uid];
        if (!user || !user.email || !prefOn(user, "posicion")) continue;
        if (avisadosFuera.has(uid)) continue;                  // ya avisado en esta corrida
        const ultFuera = msDe(user.fueraTopAt);
        if (ultFuera && (ahora - ultFuera) < REPETIR_FUERATOP_DIAS * 86400000) continue; // cooldown 1 día
        avisadosFuera.add(uid);
        const artista = artistaNombre[artistId] || "tu artista";
        await enviar("fueraTopFans", user, {
          to: user.email,
          subject: `Te superaron en el Top Fans de ${artista}`,
          preheader: "El puesto es de quien lo pelea.",
          titulo: `Recupera tu puesto con ${artista}`,
          cuerpoHtml: `Otro fan te pasó en el Top Fans de <b>${artista}</b>. El ranking es de quien lo pelea: con unos votos recuperas tu puesto y apuntas más arriba.`,
          textoBoton: "Recuperar mi puesto",
          linkBoton: linkArtista(artistId),
        }, { fueraTopAt: FieldValue.serverTimestamp() });
      }
    }
    if (!dryRun) tareas.push(stateRef.set({ porArtista: nuevo, updatedAt: FieldValue.serverTimestamp() }));
  }

  // Nota: "tu artista llegó al #1" se fusionó en el resumen semanal del viernes
  // (contenido.js), junto con el TOP 7, tu puesto y la actividad de comunidad.

  if (!dryRun) await Promise.allSettled(tareas);
  return { enviados, report, errores, miembros: usersSnap.size, votos: votesSnap.size };
}

// ── Función programada real (diaria 20:00 Ecuador) ─────────────────
exports.engagementDiario = onSchedule(
  { schedule: "0 20 * * *", timeZone: "America/Guayaquil", region: "us-east1", secrets: [BREVO_API_KEY], memory: "256MiB" },
  async () => {
    const day = new Date(Date.now() - 5 * 3600 * 1000).getUTCDay();
    const r = await procesarEngagement({ apiKey: BREVO_API_KEY.value(), day, dryRun: false });
    logger.info("engagementDiario", { day, ...r, report: undefined, detalle: r.report.slice(0, 20) });
  }
);
