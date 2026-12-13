// ─────────────────────────────────────────────────────────────────
// TOP OF TALENT · Contenido automático (broadcasts)
//
//   - Resumen semanal  · programado VIERNES 11:00 Ecuador · UN correo que
//     fusiona TOP 7 + tu artista #1 + tu puesto en los Top Fans + la
//     actividad de comunidad (personalizado por miembro).
//   - Nuevo contenido del mes · programado DÍA 1 11:00 Ecuador · anuncia los
//     eventos actualizados del mes y la comunidad activa (prefKey "eventos").
//
// Envía a MIEMBROS respetando la preferencia correspondiente
// (semanal / eventos, default ON). Usa el helper sendEmail de
// notificaciones.js (misma plantilla de marca).
// ─────────────────────────────────────────────────────────────────
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore } = require("firebase-admin/firestore");
const { logger } = require("firebase-functions");
const noti = require("./notificaciones");

const BREVO_API_KEY = noti.BREVO_API_KEY;
const SITE = noti.SITE;
const db = getFirestore();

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
function prefOn(user, key) { return !user.prefs || user.prefs[key] !== false; }
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Envía un correo (mismo para todos) a los miembros con la pref activa.
// buildCorreo(user) -> objeto de correo o null para saltar.
async function enviarAMiembros({ apiKey, prefKey, buildCorreo, dryRun }) {
  const { sendEmail } = noti._helpers;
  const snap = await db.collection("users").where("isMember", "==", true).get();
  let enviados = 0; const errores = []; const report = [];
  for (const doc of snap.docs) {
    const u = doc.data();
    if (!u.email) continue;
    if (prefKey && !prefOn(u, prefKey)) continue;
    const correo = buildCorreo(u);
    if (!correo) continue;
    correo.unsub = noti.unsubUrl(doc.id, u.unsubToken);
    report.push(correo.to);
    if (dryRun) continue;
    try { await sendEmail(correo, apiKey); enviados++; }
    catch (e) { errores.push({ email: u.email, error: e.message }); }
  }
  return { enviados, errores, destinatarios: report.length, miembros: snap.size };
}

// Calcula el artista #1 por votos (suma total, desempate por quién llegó antes).
async function artistaNumeroUno() {
  const votes = await db.collectionGroup("fans").get();
  const tot = {}, last = {};
  votes.forEach((d) => {
    const p = d.ref.parent.parent; if (!p) return;
    const id = p.id, data = d.data();
    tot[id] = (tot[id] || 0) + (data.total || 0);
    const ms = data.lastVote && data.lastVote.toMillis ? data.lastVote.toMillis() : 0;
    if (!last[id] || ms > last[id]) last[id] = ms;
  });
  let best = null;
  for (const id of Object.keys(tot)) {
    if (!best || tot[id] > tot[best] || (tot[id] === tot[best] && last[id] < last[best])) best = id;
  }
  if (!best) return null;
  return { id: best, nombre: NOMBRES[best] || best, total: tot[best], slug: SLUGS[best] || best };
}

// ── Resumen semanal personalizado · VIERNES 11:00 Ecuador ──────────
// UN solo correo por semana que fusiona todo, personalizado por miembro:
//   · TOP 7 global de la semana
//   · tu artista #1 (si alguno de los tuyos llegó a la cima)
//   · tu puesto en el Top Fans de cada artista que apoyas
//   · un empujón a la comunidad (comentarios + votos)
exports.resumenSemanal = onSchedule(
  { schedule: "0 11 * * 5", timeZone: "America/Guayaquil", region: "us-east1", secrets: [BREVO_API_KEY], memory: "256MiB" },
  async () => {
    const apiKey = BREVO_API_KEY.value();
    const { sendEmail } = noti._helpers;

    const [usersSnap, votesSnap, artistasSnap] = await Promise.all([
      db.collection("users").where("isMember", "==", true).get(),
      db.collectionGroup("fans").get(),
      db.collection("artistas").get(),
    ]);

    const nombreDe = {};
    artistasSnap.forEach((d) => { nombreDe[d.id] = d.data().name || d.data().nombre || d.id; });
    const nom = (aid) => nombreDe[aid] || NOMBRES[aid] || aid;

    // fans por artista + artistas por usuario
    const fansPorArtista = {};
    const misArtistas = {};
    votesSnap.forEach((d) => {
      const p = d.ref.parent.parent; if (!p) return;
      const uid = d.id, aid = p.id, data = d.data();
      const total = data.total || 0;
      const ms = data.lastVote && data.lastVote.toMillis ? data.lastVote.toMillis() : 0;
      (fansPorArtista[aid] = fansPorArtista[aid] || []).push({ uid, total, ms });
      (misArtistas[uid] = misArtistas[uid] || []).push({ aid, total });
    });

    // ranking global → TOP 7 + #1
    const totales = {};
    Object.keys(fansPorArtista).forEach((aid) => {
      totales[aid] = fansPorArtista[aid].reduce((s, f) => s + f.total, 0);
    });
    const rankGlobal = Object.keys(totales).sort((a, b) => totales[b] - totales[a]);
    const top7 = rankGlobal.slice(0, 7);
    const uno = rankGlobal[0] || null;
    const top7Html = top7.map((aid, i) => `${i + 1}. <b style="color:#ffffff">${esc(nom(aid))}</b>`).join("<br>");

    // posición de cada usuario en el Top Fans de cada artista
    const posPorArtista = {};
    Object.keys(fansPorArtista).forEach((aid) => {
      const orden = fansPorArtista[aid].slice().sort((a, b) => (b.total - a.total) || (a.ms - b.ms));
      posPorArtista[aid] = {};
      orden.forEach((f, i) => { posPorArtista[aid][f.uid] = i + 1; });
    });

    let enviados = 0; const errores = [];
    for (const doc of usersSnap.docs) {
      const u = doc.data();
      if (!u.email || !prefOn(u, "semanal")) continue;

      // El resumen del viernes lo controla el toggle "semanal". Dentro,
      // cada sección respeta su propio toggle (siguen visibles y útiles):
      //   · el destaque de #1 respeta "hitos" (default ON)
      //   · la línea de comunidad respeta "comunidad" (opt-in, default OFF)
      const hitoOn = prefOn(u, "hitos");
      const comunidadOn = !!(u.prefs && u.prefs.comunidad === true);

      const mios = (misArtistas[doc.id] || []).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
      let tuSemana;
      if (mios.length) {
        const lineas = mios.slice(0, 3).map((x) => {
          const pos = posPorArtista[x.aid] && posPorArtista[x.aid][doc.id];
          const es1 = (uno === x.aid) && hitoOn;
          const posTxt = pos ? ` — estás #${pos} en su Top Fans` : "";
          const hito = es1 ? ` &#127942; <b style="color:#c86cff">¡es #1 esta semana!</b>` : "";
          return `&#8226; <b style="color:#ffffff">${esc(nom(x.aid))}</b>${posTxt}${hito}`;
        }).join("<br>");
        tuSemana = `<br><br><b style="color:#ffffff">Tu semana</b><br>${lineas}`;
      } else {
        tuSemana = `<br><br>Aún no has votado esta semana. Un voto te mete en el Top Fans de tu artista.`;
      }

      const lineaComunidad = comunidadOn
        ? `<br><br>La comunidad se movió: hubo votos y comentarios nuevos en los perfiles. Vuelve, comenta y haz que tu favorito pelee por el próximo #1.`
        : `<br><br>Vuelve y haz que tu favorito pelee por el próximo #1.`;
      const cuerpoHtml =
        `Se renovó el ranking de la semana.${uno ? ` El más votado es <b style="color:#ffffff">${esc(nom(uno))}</b>.` : ""}` +
        `<br><br><b style="color:#ffffff">TOP 7 de la semana</b><br>${top7Html}` +
        `${tuSemana}` +
        `${lineaComunidad}`;

      try {
        await sendEmail({
          to: u.email,
          subject: "Tu resumen de la semana en Top of Talent",
          preheader: "TOP 7, tu puesto y lo que se movió en la comunidad.",
          titulo: "Tu resumen de la semana",
          cuerpoHtml,
          textoBoton: "Ver el TOP 7",
          linkBoton: `${SITE}/talento`,
          unsub: noti.unsubUrl(doc.id, u.unsubToken),
        }, apiKey);
        enviados++;
      } catch (e) { errores.push({ email: u.email, error: e.message }); }
    }
    logger.info("resumenSemanal(viernes)", { enviados, errores: errores.length, miembros: usersSnap.size, uno });
  }
);

// ── Nuevo contenido del mes · DÍA 1 11:00 Ecuador ──────────────────
// A fin de mes actualizas eventos (meses siguientes) y revisas comentarios;
// el día 1 sale este correo anunciando lo nuevo, con botón a la agenda y
// enlace a los perfiles para sumarse a la comunidad. prefKey "eventos".
exports.nuevoContenidoMensual = onSchedule(
  { schedule: "0 11 1 * *", timeZone: "America/Guayaquil", region: "us-east1", secrets: [BREVO_API_KEY], memory: "256MiB" },
  async () => {
    let listaHtml = "";
    try {
      const evs = await db.collection("eventos").get();
      const items = evs.docs.map((x) => x.data())
        .filter((e) => e.active !== false)
        .sort((a, b) => (a.order || 999) - (b.order || 999))
        .slice(0, 7);
      listaHtml = items.map((e) => {
        const nombre = esc(e.nombre || e.titulo || "Evento");
        const donde = e.ubicacion || e.lugar || "";
        const det = [e.fecha ? esc(e.fecha) : "", donde ? esc(donde + (e.pais ? ", " + e.pais : "")) : ""]
          .filter(Boolean).join(" · ");
        return `&#8226; <b style="color:#ffffff">${nombre}</b>${det ? " — " + det : ""}`;
      }).join("<br>");
    } catch (e) { logger.warn("mensual: no se pudo listar eventos", e); }

    const linkComunidad = `<a href="${SITE}/talento" style="color:#c86cff;text-decoration:underline;">ver los perfiles y comentar</a>`;
    const cuerpoHtml =
      `Arranca el mes con todo lo nuevo en Top of Talent. Actualizamos la agenda de eventos y festivales, y las comunidades de los artistas siguen sumando comentarios y votos.` +
      `${listaHtml ? `<br><br><b style="color:#ffffff">En la agenda</b><br>${listaHtml}` : ""}` +
      `<br><br>Descubre lo nuevo, apoya al talento en vivo y suma tu voz: puedes ${linkComunidad} en cualquier momento.`;

    const r = await enviarAMiembros({
      apiKey: BREVO_API_KEY.value(),
      prefKey: "eventos",
      buildCorreo: (u) => ({
        to: u.email,
        subject: "Nuevo mes, nuevo contenido en Top of Talent",
        preheader: "Nuevos eventos y comunidad activa para este mes.",
        titulo: "Lo nuevo de este mes",
        cuerpoHtml,
        textoBoton: "Visitar eventos",
        linkBoton: `${SITE}/p-eventos.html`,
      }),
    });
    logger.info("nuevoContenidoMensual", { ...r, lista: !!listaHtml });
  }
);
