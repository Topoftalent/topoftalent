// ─────────────────────────────────────────────────────────────────
// TOP OF TALENT · Votes & Comments via Firestore
// Reemplaza la lógica de localStorage en artista-extras.js
// Estructura Firestore:
//   votes/{artistId}/fans/{userId}   → { total, lastVote (Timestamp) }
//   comments/{artistId}/list/{docId} → { username, text, createdAt }
// ─────────────────────────────────────────────────────────────────
import { db } from './firebase-config.js';
import {
  doc, getDoc, setDoc, updateDoc, increment,
  collection, addDoc, query, orderBy, limit,
  onSnapshot, serverTimestamp, getDocs, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// Denormaliza los campos del avatar (público, no sensible) en un payload de
// voto o comentario, para pintar el avatar sin leer el doc privado del usuario.
function denormAvatar(payload, avatar) {
  if (!avatar || typeof avatar !== 'object') return;
  if (avatar.style) payload.avStyle = String(avatar.style).slice(0, 8);
  if (typeof avatar.variant === 'number') payload.avVariant = avatar.variant;
  if (avatar.font) payload.avFont = String(avatar.font).slice(0, 10);
  payload.avShow = avatar.showInitials !== false;
  if (avatar.initials) payload.avInit = String(avatar.initials).slice(0, 3);
}

// ── AVATAR: FUENTE ÚNICA PÚBLICA ─────────────────────────────────
// Problema: cada voto/comentario guarda una copia congelada del avatar y los
// comentarios son inmutables, así que al cambiar el avatar los comentarios
// viejos quedaban desactualizados. Solución: un doc público por usuario
// `avatars/{uid}` que se lee en vivo al pintar; así el avatar siempre refleja
// el actual EN TODOS LADOS, sin tener que reescribir el historial.
var _avCache = {};

// Escribe/actualiza el avatar público del usuario (merge). Best-effort.
export async function upsertMyAvatar(userId, avatar, seed) {
  if (!userId || !avatar || typeof avatar !== 'object') return;
  var payload = {
    seed:    String(seed || '').slice(0, 40),
    style:   String(avatar.style || 'aura').slice(0, 8),
    variant: typeof avatar.variant === 'number' ? avatar.variant : 0,
    font:    String(avatar.font || 'helv').slice(0, 10),
    show:    avatar.showInitials !== false,
    init:    String(avatar.initials || '').slice(0, 3),
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'avatars', userId), payload, { merge: true });
    _avCache[userId] = payload; // refresca la caché local al instante
  } catch (e) { /* no bloquea la acción */ }
}

// Lee los avatares públicos de una lista de uids (con caché de sesión).
// Devuelve { uid: {seed,style,variant,font,show,init} }.
export async function getAvatarsFor(uids) {
  var out = {};
  var need = [];
  (uids || []).forEach(function (id) {
    if (!id) return;
    if (_avCache[id]) out[id] = _avCache[id];
    else if (need.indexOf(id) < 0) need.push(id);
  });
  await Promise.all(need.map(async function (id) {
    try {
      var snap = await getDoc(doc(db, 'avatars', id));
      if (snap.exists()) { _avCache[id] = snap.data(); out[id] = snap.data(); }
    } catch (e) { /* ignora un uid que no se pueda leer */ }
  }));
  return out;
}

// ── VOTE ─────────────────────────────────────────────────────────
// Returns { canVote: bool, total: number, lastVote: Date|null }
export async function getMyVoteData(artistId, userId) {
  try {
    var snap = await getDoc(doc(db, 'votes', artistId, 'fans', userId));
    if (!snap.exists()) return { canVote: true, total: 0, lastVote: null };
    var d = snap.data();
    var last = d.lastVote ? d.lastVote.toDate() : null;
    var canVote = !last || (Date.now() - last.getTime()) > 28800000; // 8h
    return { canVote, total: d.total || 0, lastVote: last };
  } catch(e) { return { canVote: false, total: 0, lastVote: null }; }
}

export async function castVote(artistId, userId, username, fanNum, avatar) {
  var fanRef = doc(db, 'votes', artistId, 'fans', userId);
  var payload = {
    total: increment(1),
    lastVote: serverTimestamp()
  };
  // Denormalize username + fan number into the (public) vote doc so the fan
  // ranking never has to read other users' private docs (which would leak
  // their email). fanNum is the fallback identifier when there's no username.
  if (typeof username === 'string' && username) payload.username = username.slice(0, 40);
  if (typeof fanNum   === 'string' && fanNum)   payload.fanNum   = fanNum.slice(0, 20);
  // Denormaliza el avatar (estilo, color, iniciales) para pintarlo en el
  // ranking de fans sin leer el doc privado de cada usuario.
  denormAvatar(payload, avatar);
  await setDoc(fanRef, payload, { merge: true });
  // Mantiene fresca la fuente única pública del avatar (no bloquea el voto).
  upsertMyAvatar(userId, avatar, username || fanNum || 'Fan');

  // Marca actividad y voto en el doc del usuario (para notificaciones de
  // engagement: inactividad, "invita a votar", recordatorio 8h). No toca
  // isMember/isAdmin, así que las reglas lo permiten. Best-effort.
  try {
    await updateDoc(doc(db, 'users', userId), {
      hasVoted: true,
      lastVoteAt: serverTimestamp(),
      lastActivityAt: serverTimestamp()
    });
  } catch (e) { /* no bloquea el voto */ }
}

// Returns total votes across all fans for an artist (for public counter)
export async function getTotalVotes(artistId) {
  try {
    var snap = await getDocs(collection(db, 'votes', artistId, 'fans'));
    var total = 0;
    snap.forEach(function(d){ total += (d.data().total || 0); });
    return total;
  } catch(e) { return 0; }
}

// Returns {artistId: totalVotes} for all artists
export async function getAllVoteTotals() {
  var ids = ['artista1','artista2','artista3','artista4','artista5',
             'artista6','artista7','artista8','artista9','artista10'];
  var totals = {};
  await Promise.all(ids.map(async function(id) {
    totals[id] = await getTotalVotes(id);
  }));
  return totals;
}

// Returns {artistId: {total, lastVoteAt}} for all artists.
// lastVoteAt = timestamp (ms) of the most recent vote that pushed the
// artist to their current total · used to break ties: whoever reached
// the tied vote count earlier (lower lastVoteAt) ranks higher.
export async function getAllVoteTotalsWithTiebreak() {
  var ids = ['artista1','artista2','artista3','artista4','artista5',
             'artista6','artista7','artista8','artista9','artista10'];
  var result = {};
  await Promise.all(ids.map(async function(id) {
    try {
      var snap = await getDocs(collection(db, 'votes', id, 'fans'));
      var total = 0, lastVoteAt = 0;
      snap.forEach(function(d) {
        var data = d.data();
        total += (data.total || 0);
        var t = data.lastVote ? data.lastVote.toMillis() : 0;
        if (t > lastVoteAt) lastVoteAt = t;
      });
      result[id] = { total: total, lastVoteAt: lastVoteAt || Infinity };
    } catch(e) {
      result[id] = { total: 0, lastVoteAt: Infinity };
    }
  }));
  return result;
}

// Get a single artist's name from Firestore
export async function getArtistName(artistId) {
  try {
    var snap = await getDoc(doc(db, 'artistas', artistId));
    return snap.exists() ? (snap.data().nombre || artistId) : artistId;
  } catch(e) { return artistId; }
}

// Real-time top fans listener (calls cb with array of {username, total})
export function listenTopFans(artistId, cb) {
  var q = query(
    collection(db, 'votes', artistId, 'fans'),
    orderBy('total', 'desc'),
    limit(15)
  );
  return onSnapshot(q, function(snap) {
    // Read the username straight from the public vote doc — no cross-user
    // reads, so members' private data is never exposed to build the ranking.
    var fans = snap.docs.map(function(d) {
      var x = d.data();
      var uname  = x.username;
      var fanNum = x.fanNum;
      // Prefer @username; if none, use the fan number as identifier; else "Fan".
      var display = uname ? ('@' + uname) : (fanNum || 'Fan');
      return {
        username: display, total: x.total || 0,
        uid: d.id,
        avSeed: uname || fanNum || 'Fan',
        avStyle: x.avStyle || 'aura',
        avVariant: typeof x.avVariant === 'number' ? x.avVariant : 0,
        avFont: x.avFont || 'helv',
        avShow: x.avShow !== false,
        avInit: x.avInit || ''
      };
    });
    cb(fans);
  });
}

// ── PLAYS (escuchas) ─────────────────────────────────────────────
// Misma estructura que los votos pero en `plays/{artistId}/fans/{userId}`.
// Una escucha cuenta como una view real: cada click suma, pero con un
// candado de 5 minutos entre escuchas contadas de la misma canción. El
// servidor (reglas) impone el candado; aquí solo evitamos escrituras de más.
var PLAY_COOLDOWN_MS = 300000; // 5 min

// Returns { canPlay: bool, total: number, lastPlay: Date|null }
export async function getMyPlayData(artistId, userId) {
  try {
    var snap = await getDoc(doc(db, 'plays', artistId, 'fans', userId));
    if (!snap.exists()) return { canPlay: true, total: 0, lastPlay: null };
    var d = snap.data();
    var last = d.lastPlay ? d.lastPlay.toDate() : null;
    var canPlay = !last || (Date.now() - last.getTime()) > PLAY_COOLDOWN_MS;
    return { canPlay: canPlay, total: d.total || 0, lastPlay: last };
  } catch(e) { return { canPlay: false, total: 0, lastPlay: null }; }
}

// Suma una escucha. Best-effort: si el candado de 5 min aún no pasó, la regla
// rechaza la escritura y la ignoramos en silencio (no rompe la reproducción).
export async function castPlay(artistId, userId, username, fanNum, avatar) {
  var ref = doc(db, 'plays', artistId, 'fans', userId);
  var payload = {
    total: increment(1),
    lastPlay: serverTimestamp()
  };
  if (typeof username === 'string' && username) payload.username = username.slice(0, 40);
  if (typeof fanNum   === 'string' && fanNum)   payload.fanNum   = fanNum.slice(0, 20);
  denormAvatar(payload, avatar);
  try {
    await setDoc(ref, payload, { merge: true });
  } catch (e) { return false; } // candado de 5 min o permiso: no cuenta, sin romper
  // Mantiene fresca la fuente única pública del avatar (no bloquea).
  upsertMyAvatar(userId, avatar, username || fanNum || 'Fan');
  // Marca actividad (para notificaciones de engagement). Best-effort.
  try {
    await updateDoc(doc(db, 'users', userId), {
      lastActivityAt: serverTimestamp()
    });
  } catch (e) { /* no bloquea */ }
  return true;
}

// Mapea un doc de voto/escucha al shape que usan las burbujas y el ranking.
function fanFromDoc(id, x) {
  var uname  = x.username;
  var fanNum = x.fanNum;
  var display = uname ? ('@' + uname) : (fanNum || 'Fan');
  return {
    username: display, total: x.total || 0, uid: id,
    avSeed: uname || fanNum || 'Fan',
    avStyle: x.avStyle || 'aura',
    avVariant: typeof x.avVariant === 'number' ? x.avVariant : 0,
    avFont: x.avFont || 'helv',
    avShow: x.avShow !== false,
    avInit: x.avInit || ''
  };
}

// Ranking de escuchas en vivo (para las burbujas del Top 7): array de
// { username, total (escuchas), uid, av... } ordenado desc.
export function listenTopPlays(artistId, cb) {
  var q = query(
    collection(db, 'plays', artistId, 'fans'),
    orderBy('total', 'desc'),
    limit(15)
  );
  return onSnapshot(q, function(snap) {
    cb(snap.docs.map(function(d) { return fanFromDoc(d.id, d.data()); }));
  }, function() { cb([]); }); // si falla la lectura, lista vacía (no rompe)
}

// Ranking COMBINADO votos + escuchas (para el ranking de fans en la ficha).
// Suscribe a ambas colecciones y recalcula la mezcla cada vez que una cambia:
// puntos = votos + escuchas (1:1). Devuelve top 15 por puntos. Retorna una
// función para cancelar ambas suscripciones.
export function listenTopFansCombined(artistId, cb) {
  var voteDocs = {}, playDocs = {};
  var haveVotes = false, havePlays = false;

  function emit() {
    // Mezcla por uid: suma totales y conserva el avatar/username más reciente.
    var byUid = {};
    function fold(map, kind) {
      Object.keys(map).forEach(function(uid) {
        var x = map[uid];
        var row = byUid[uid] || (byUid[uid] = {
          uid: uid, username: '', votes: 0, plays: 0,
          avSeed: 'Fan', avStyle: 'aura', avVariant: 0, avFont: 'helv', avShow: true, avInit: ''
        });
        if (kind === 'v') row.votes = x.total || 0;
        else              row.plays = x.total || 0;
        // El username/avatar se denormaliza en ambos docs. Prefiere un
        // identificador real (@usuario) sobre el genérico "Fan"; si aún no
        // hay nada, toma lo que venga.
        var real = x.username && x.username !== 'Fan';
        if (real || !row.username) {
          row.username  = x.username;
          row.avSeed    = x.avSeed;   row.avStyle = x.avStyle; row.avVariant = x.avVariant;
          row.avFont    = x.avFont;   row.avShow  = x.avShow;  row.avInit    = x.avInit;
        }
      });
    }
    fold(voteDocs, 'v');
    fold(playDocs, 'p');

    var rows = Object.keys(byUid).map(function(uid) {
      var r = byUid[uid];
      return {
        uid: uid,
        username: r.username || 'Fan',
        total: r.votes + r.plays,   // puntos = votos + escuchas
        votes: r.votes, plays: r.plays,
        avSeed: r.avSeed, avStyle: r.avStyle, avVariant: r.avVariant,
        avFont: r.avFont, avShow: r.avShow, avInit: r.avInit
      };
    }).filter(function(r){ return r.total > 0; });

    rows.sort(function(a, b){ return b.total - a.total; });
    cb(rows.slice(0, 15));
  }

  var unsubV = onSnapshot(
    query(collection(db, 'votes', artistId, 'fans'), orderBy('total', 'desc'), limit(50)),
    function(snap) {
      voteDocs = {};
      snap.docs.forEach(function(d){ voteDocs[d.id] = fanFromDoc(d.id, d.data()); });
      haveVotes = true; emit();
    }, function(){ haveVotes = true; emit(); });
  var unsubP = onSnapshot(
    query(collection(db, 'plays', artistId, 'fans'), orderBy('total', 'desc'), limit(50)),
    function(snap) {
      playDocs = {};
      snap.docs.forEach(function(d){ playDocs[d.id] = fanFromDoc(d.id, d.data()); });
      havePlays = true; emit();
    }, function(){ havePlays = true; emit(); });

  return function() { try { unsubV(); } catch(e){} try { unsubP(); } catch(e){} };
}

// ── COMMENTS ─────────────────────────────────────────────────────
// Real-time comments listener
export function listenComments(artistId, cb) {
  var q = query(
    collection(db, 'comments', artistId, 'list'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(q, function(snap) {
    var comments = snap.docs.map(function(d) {
      var x = d.data();
      return {
        id: d.id, u: x.username, t: x.text, fanNum: x.fanNum || '', uid: x.userId || '',
        avSeed: x.username || x.fanNum || 'Fan',
        avStyle: x.avStyle || 'aura',
        avVariant: typeof x.avVariant === 'number' ? x.avVariant : 0,
        avFont: x.avFont || 'helv',
        avShow: x.avShow !== false,
        avInit: x.avInit || ''
      };
    });
    cb(comments);
  });
}

export async function addComment(artistId, userId, username, text, fanNum, avatar) {
  var payload = {
    userId: userId,
    username: username,
    text: text,
    createdAt: serverTimestamp()
  };
  // Denormaliza el número de fan en el comentario (público) para mostrarlo
  // junto al @usuario sin tener que leer el doc privado de cada usuario.
  if (typeof fanNum === 'string' && fanNum) payload.fanNum = fanNum.slice(0, 20);
  // Denormaliza el avatar para pintarlo en cada comentario.
  denormAvatar(payload, avatar);
  await addDoc(collection(db, 'comments', artistId, 'list'), payload);
  // Mantiene fresca la fuente única pública del avatar (no bloquea el comentario).
  upsertMyAvatar(userId, avatar, username || fanNum || 'Fan');
}

// Comentarios de HOY para un artista (contador por artista en el doc del
// usuario; el límite real lo impone enforceCommentLimit en servidor).
export async function getCommentCountToday(userId, artistId) {
  try {
    var snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) return 0;
    var d = snap.data();
    var today = new Date().toISOString().split('T')[0];
    if (!d.cmtDaily || d.cmtDaily.date !== today) return 0;
    var counts = d.cmtDaily.counts || {};
    return counts[artistId] || 0;
  } catch(e) { return 0; }
}

export async function reportComment(commentId, reportedUser, reportedUserId, reportedBy, artistId) {
  await addDoc(collection(db, 'reports'), {
    commentId: commentId,
    reportedUser: reportedUser,
    reportedUserId: reportedUserId || null, // uid del autor reportado (para el ban automático)
    reportedBy: reportedBy,
    artistId: artistId,
    createdAt: serverTimestamp(),
    status: 'pending'
  });
}

export async function deleteComment(artistId, commentId) {
  await deleteDoc(doc(db, 'comments', artistId, 'list', commentId));
}

// Admin: read the most recent audit-log entries (admin-only per rules).
export async function getAdminLog(max) {
  var q = query(collection(db, 'admin_log'), orderBy('at', 'desc'), limit(max || 60));
  var snap = await getDocs(q);
  return snap.docs.map(function(d) {
    var x = d.data();
    return {
      action:    x.action || '',
      signature: x.signature || '',
      artistId:  x.artistId || '',
      detail:    x.detail || '',
      at:        x.at && x.at.toDate ? x.at.toDate() : null
    };
  });
}

// Admin: append an immutable audit-log entry (who did what, when).
export async function logAdminAction(action, signature, artistId, detail) {
  await addDoc(collection(db, 'admin_log'), {
    action:    action,
    signature: signature,
    artistId:  artistId || null,
    detail:    detail || '',
    at:        serverTimestamp()
  });
}

// Admin: set editorial (score_tot) and/or criticos (score_criticos) scores.
// Pass a number to set, or null to leave that field untouched.
export async function setArtistScores(artistId, scoreTot, scoreCriticos) {
  var payload = {};
  if (typeof scoreTot === 'number')      payload.score_tot      = scoreTot;
  if (typeof scoreCriticos === 'number') payload.score_criticos = scoreCriticos;
  if (Object.keys(payload).length === 0) return;
  await updateDoc(doc(db, 'artistas', artistId), payload);
}

export async function resetArtistVotes(artistId) {
  var fansSnap = await getDocs(collection(db, 'votes', artistId, 'fans'));
  await Promise.all(fansSnap.docs.map(function(d) {
    return deleteDoc(doc(db, 'votes', artistId, 'fans', d.id));
  }));
}

export async function incrementCommentCount(userId, artistId) {
  var today = new Date().toISOString().split('T')[0];
  var snap = await getDoc(doc(db, 'users', userId));
  var d = snap.exists() ? snap.data() : {};
  var counts = (d.cmtDaily && d.cmtDaily.date === today && d.cmtDaily.counts) ? d.cmtDaily.counts : {};
  counts[artistId] = (counts[artistId] || 0) + 1;
  await updateDoc(doc(db, 'users', userId), {
    cmtDaily: { date: today, counts: counts }
  });
}
 
 
