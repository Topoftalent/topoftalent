// ─────────────────────────────────────────────────────────────────
// TOP OF TALENT · Auth System v3.0 (Firebase)
// Reemplaza auth.js cuando firebase-config.js esté configurado.
// Firebase Auth + Firestore · Glass card modals · Entrance animations
// ─────────────────────────────────────────────────────────────────
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  updateProfile,
  reload,
  fetchSignInMethodsForEmail
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

// Solo auto-enfocamos inputs en dispositivos con puntero fino (desktop).
// En iOS/Safari el .focus() automático levanta el teclado sin que el
// usuario lo pida; en móvil el teclado sube solo cuando toca el campo.
function _canAutoFocus() {
  try { return !window.matchMedia || window.matchMedia('(pointer:fine)').matches; }
  catch (e) { return true; }
}

import {
  doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { getApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";

import { auth, db } from "./firebase-config.js";

(function () {
'use strict';

// ── PROVIDERS ────────────────────────────────────────────────────
var googleProvider = new GoogleAuthProvider();

// ── HELPERS ──────────────────────────────────────────────────────
function uid() { return 'TOT-' + Math.random().toString(36).substr(2,4).toUpperCase() + Math.random().toString(36).substr(2,4).toUpperCase(); }
function fanNum() { var ts = Date.now().toString().slice(-6); var rnd = Math.floor(Math.random()*100).toString().padStart(2,'0'); return '#'+ts+rnd; }
function today() { return new Date().toLocaleDateString('es-EC',{year:'numeric',month:'long',day:'numeric'}); }
function calcAge(dob) { if(!dob)return 999; var b=new Date(dob),n=new Date(); var a=n.getFullYear()-b.getFullYear(); if(n<new Date(n.getFullYear(),b.getMonth(),b.getDate()))a--; return a; }
function isStrongPwd(p) { return p.length>=8&&/[A-Z]/.test(p)&&/[0-9]/.test(p); }
function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function isValidUsername(u) { return /^[a-zA-Z0-9_\.]{3,20}$/.test(u); }

// ── FIRESTORE USER HELPERS ───────────────────────────────────────
async function getUserDoc(uid) {
  try { var snap = await getDoc(doc(db, 'users', uid)); return snap.exists() ? snap.data() : null; }
  catch(e) { return null; }
}

async function saveUserDoc(uid, data) {
  try { await setDoc(doc(db, 'users', uid), data, { merge: true }); }
  catch(e) { console.error('saveUserDoc:', e); }
}

// ── CSS ──────────────────────────────────────────────────────────
var css=`
.tot-auth *{box-sizing:border-box;margin:0;padding:0;font-family:Helvetica,'Helvetica Neue',Arial,sans-serif}
.tot-auth input,.tot-auth select{cursor:text!important}

/* USER ICON */
#tot-user-btn{
  position:fixed;top:20px;right:40px;z-index:9990;
  width:38px;height:38px;border-radius:50%;
  background:rgba(200,108,255,.08);border:1.5px solid rgba(200,108,255,.35);
  display:flex;align-items:center;justify-content:center;
  transition:all .2s;animation:ubg 3s ease-in-out infinite;
}
@keyframes ubg{0%,100%{box-shadow:0 0 8px rgba(200,108,255,.2)}50%{box-shadow:0 0 18px rgba(200,108,255,.5)}}
#tot-user-btn:hover{background:rgba(200,108,255,.2);border-color:#c86cff;transform:scale(1.06)}
#tot-user-btn svg{width:17px;height:17px;stroke:#c86cff;fill:none;stroke-width:1.8;stroke-linecap:round}
#tot-user-btn .tot-avatar-letter{font-weight:700;font-size:14px;color:#c86cff;display:none}
#tot-user-btn.logged-in .tot-avatar-letter{display:none}
#tot-user-btn.logged-in svg{display:none}
#tot-user-btn .tot-avatar-canvas{display:none;width:33px;height:33px;border-radius:50%}
#tot-user-btn.logged-in .tot-avatar-canvas{display:block}
#tot-user-btn.logged-in{background:transparent;padding:0}

/* ── MENÚ SELECTOR DE AVATAR (liquid glass) ── */
.tav-wrap{text-align:center}
.tav-preview{width:92px;height:92px;border-radius:50%;margin:2px auto 14px;box-shadow:0 8px 30px rgba(200,108,255,.3);display:block}
/* Botón "Personalizar avatar": discreto, sin marco ni fondo, tipografía pequeña.
   Especificidad .tav-wrap .tot-btn.tav-personalize (0,3,0) para ganarle a .tot-btn.glass. */
.tav-wrap .tot-btn.tav-personalize{margin-top:2px;display:inline-block;width:auto;min-width:0;padding:4px 10px;font-size:9.5px;letter-spacing:.14em;background:none;border:none;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;color:rgba(255,255,255,.5);font-weight:600;border-radius:7px}
.tav-wrap .tot-btn.tav-personalize::after{display:none}
.tav-wrap .tot-btn.tav-personalize:hover{background:none;box-shadow:none;color:#c86cff;text-decoration:underline;text-underline-offset:3px}
.tav-body{display:none;margin-top:12px;padding-top:14px;border-top:1px solid rgba(255,255,255,.08);text-align:left}
.tav-body.open{display:block}
.tav-lbl{font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.42);margin:14px 2px 8px}
.tav-lbl:first-child{margin-top:0}
.tav-row{display:flex;gap:8px;flex-wrap:wrap}
.tav-chip{flex:1 1 0;min-width:0;padding:9px 8px;border-radius:11px;font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.03em;color:rgba(255,255,255,.75);background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(6px);cursor:none!important;transition:all .2s;text-align:center;white-space:nowrap}
.tav-chip:hover{background:rgba(200,108,255,.14);border-color:rgba(200,108,255,.4)}
.tav-chip.on{background:rgba(200,108,255,.22);border-color:rgba(200,108,255,.6);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 0 16px rgba(200,108,255,.35)}
.tav-colors{display:grid;grid-template-columns:repeat(6,1fr);gap:9px}
.tav-sw{aspect-ratio:1;border-radius:50%;cursor:none!important;border:2px solid transparent;transition:transform .15s,border-color .2s;padding:0;background-clip:padding-box}
.tav-sw:hover{transform:scale(1.12)}
.tav-sw.on{border-color:#fff;box-shadow:0 0 12px rgba(200,108,255,.55)}
.tav-toggle{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 13px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(6px)}
.tav-toggle-lbl{font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.03em;color:rgba(255,255,255,.78)}
.tav-switch{width:40px;height:22px;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);position:relative;cursor:none!important;transition:background .2s,border-color .2s;flex:0 0 auto}
.tav-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
.tav-switch.on{background:rgba(200,108,255,.5);border-color:rgba(200,108,255,.7)}
.tav-switch.on::after{transform:translateX(18px)}
.tav-fonts .tav-chip{flex:1 1 30%}

/* DROPDOWN */
#tot-dropdown{
  position:fixed;top:66px;right:40px;z-index:9989;
  /* Liquid glass: fondo translúcido con brillo morado + borde morado. */
  background:
    radial-gradient(ellipse 85% 45% at 0% 0%, rgba(200,108,255,.18), transparent 70%),
    radial-gradient(ellipse 60% 40% at 100% 100%, rgba(63,169,255,.09), transparent 70%),
    rgba(14,10,20,.55);
  border:1px solid rgba(200,108,255,.38);
  min-width:240px;border-radius:16px;overflow:hidden;
  opacity:0;transform:translateY(-8px) scale(.97);
  transition:opacity .2s,transform .2s;pointer-events:none;
  backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 0 0 1px rgba(200,108,255,.12),0 20px 60px rgba(0,0,0,.5),0 0 44px rgba(200,108,255,.14);
}
#tot-dropdown.open{opacity:1;transform:translateY(0) scale(1);pointer-events:all}
.tot-dd-user{padding:14px 18px;border-bottom:1px solid rgba(255,255,255,.05);background:rgba(200,108,255,.04)}
.tot-dd-uname{font-weight:700;font-size:13px;color:#fff}
.tot-dd-fan{font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(200,108,255,.6);letter-spacing:.1em;margin-top:3px}

/* logged-out items */
#tot-dd-out{padding:7px;display:flex;flex-direction:column;gap:4px}
#tot-dd-out .tot-dd-item{
  font-family:Helvetica,'Helvetica Neue',Arial,sans-serif;
  font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;
  color:rgba(255,255,255,.6);
  padding:12px 16px;border-radius:8px;border-bottom:none;
  position:relative;overflow:hidden;
  background:rgba(255,255,255,.03);
  box-shadow:inset 1px 1px 0 rgba(255,255,255,.06),0 0 0 1px rgba(255,255,255,.05);
  transition:background .2s,box-shadow .2s,color .2s,transform .15s;
}
#tot-dd-out .tot-dd-item::before{
  content:'';position:absolute;top:0;left:10%;right:10%;height:1px;
  background:linear-gradient(to right,transparent,rgba(255,255,255,.18),transparent);
  border-radius:50%;pointer-events:none;
}
#tot-dd-out .tot-dd-item:hover{
  background:rgba(200,108,255,.12);color:#fff;transform:translateX(-2px);
  box-shadow:inset 1px 1px 0 rgba(255,255,255,.12),0 0 0 1px rgba(200,108,255,.3),0 0 20px rgba(200,108,255,.12);
}
#tot-dd-out .tot-dd-item.member-cta{
  color:#c86cff!important;background:rgba(200,108,255,.08)!important;
  box-shadow:inset 1px 1px 0 rgba(255,255,255,.1),0 0 0 1px rgba(200,108,255,.2),0 0 16px rgba(200,108,255,.1)!important;
}
#tot-dd-out .tot-dd-item.member-cta:hover{background:rgba(200,108,255,.18)!important;color:#fff!important}

/* logged-in items */
#tot-dd-in .tot-dd-item{display:flex;align-items:center;gap:11px;padding:13px 18px;font-size:12px;font-weight:700;letter-spacing:.04em;color:rgba(255,255,255,.6);border-bottom:1px solid rgba(255,255,255,.04);transition:background .15s,color .15s}
#tot-dd-in .tot-dd-item:last-child{border-bottom:none}
#tot-dd-in .tot-dd-item:hover{background:rgba(200,108,255,.1);color:#fff}
#tot-dd-in .tot-dd-item.member-cta{background:rgba(200,108,255,.08);border-bottom:1px solid rgba(200,108,255,.12)!important;color:#c86cff!important}
#tot-dd-in .tot-dd-item.member-cta:hover{background:rgba(200,108,255,.18)!important;color:#fff!important}
.tot-dd-item.danger{color:rgba(255,80,80,.65)}
.tot-dd-item.danger:hover{background:rgba(255,80,80,.08)!important;color:#ff5050!important}
.tot-dd-sep{height:1px;background:rgba(255,255,255,.05)}

/* BACKDROP */
.tot-backdrop{
  position:fixed;inset:0;z-index:1000;
  background:rgba(0,0,0,.6);
  backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
  display:flex;align-items:center;justify-content:center;
  opacity:0;pointer-events:none;
  /* visibility:hidden cuando está cerrado evita que iOS Safari enfoque/autollene
     los <input type=password> ocultos (keyboard "Contraseñas" saltando solo). */
  visibility:hidden;transition:opacity .35s ease, visibility 0s linear .35s;
  padding:20px;
}
.tot-backdrop.open{opacity:1;pointer-events:all;visibility:visible;transition:opacity .35s ease, visibility 0s}

/* GLASS MODAL */
.tot-modal{
  background:rgba(10,8,16,.75);
  border:1px solid rgba(255,255,255,.1);
  border-radius:20px;
  width:100%;max-width:440px;max-height:90vh;overflow-y:auto;
  position:relative;
  transform:translateY(40px) scale(.96);opacity:0;
  transition:transform .45s cubic-bezier(.34,1.56,.64,1), opacity .35s ease;
  box-shadow:0 0 0 1px rgba(200,108,255,.08),0 40px 100px rgba(0,0,0,.85),0 0 80px rgba(200,108,255,.06);
}
.tot-backdrop.open .tot-modal{transform:translateY(0) scale(1);opacity:1}
.tot-modal::-webkit-scrollbar{width:3px}
.tot-modal::-webkit-scrollbar-thumb{background:#c86cff33}
.tot-modal::before{
  content:'';position:absolute;top:0;left:0;right:0;bottom:0;
  border-radius:20px;pointer-events:none;z-index:0;
  background:
    radial-gradient(ellipse 60% 25% at 0% 0%, rgba(200,108,255,.14), transparent 70%),
    radial-gradient(ellipse 40% 20% at 100% 0%, rgba(63,169,255,.1), transparent 70%),
    radial-gradient(ellipse 50% 15% at 100% 100%, rgba(200,108,255,.08), transparent 60%);
}
.tot-modal-beam{position:absolute;top:0;left:0;right:0;height:1px;z-index:10;pointer-events:none;overflow:hidden;border-radius:20px 20px 0 0;}
.tot-modal-beam::after{content:'';position:absolute;top:0;left:-60%;width:50%;height:100%;background:linear-gradient(to right,transparent,rgba(200,108,255,.8),transparent);animation:mbeam 3.5s ease-in-out infinite;}
@keyframes mbeam{0%{left:-60%}100%{left:120%}}
.tot-modal > *{position:relative;z-index:1}
.tot-modal > .tot-modal-beam{z-index:2}

/* MODAL HEADER */
.tot-mh{padding:26px 28px 18px;border-bottom:1px solid rgba(255,255,255,.06);display:flex;align-items:flex-start;justify-content:space-between;}
.tot-mh-logo{width:34px;height:34px;border-radius:50%;border:1px solid rgba(200,108,255,.3);display:flex;align-items:center;justify-content:center;margin-bottom:12px;background:rgba(200,108,255,.07)}
.tot-mh-logo img{width:20px;height:20px;object-fit:contain;filter:invert(1)}
.tot-mh-eyebrow{font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.32em;color:#c86cff;text-transform:uppercase;margin-bottom:4px}
.tot-mh-title{font-family:Helvetica,'Helvetica Neue',Arial,sans-serif;font-weight:700;font-size:22px;color:#fff;letter-spacing:-.015em;line-height:1.1}
.tot-mh-sub{font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(255,255,255,.28);letter-spacing:.05em;margin-top:6px}
.tot-close{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:50%;color:rgba(255,255,255,.4);font-size:14px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;transition:all .2s;flex-shrink:0;margin-top:2px}
.tot-close:hover{border-color:#c86cff;color:#c86cff;background:rgba(200,108,255,.12)}
.tot-mb{padding:20px 28px 28px}

/* Steps */
.tot-steps{display:flex;gap:4px;margin-bottom:20px}
.tot-step{height:2px;flex:1;background:rgba(255,255,255,.07);border-radius:2px;transition:background .3s}
.tot-step.done{background:#c86cff}
.tot-step.active{background:rgba(200,108,255,.5)}
.tot-section{display:none}.tot-section.active{display:block}

/* Labels */
.tot-label{font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.25em;color:rgba(255,255,255,.3);text-transform:uppercase;display:block;margin-bottom:6px}
.tot-input-group{position:relative;margin-bottom:13px}
.tot-input-group .tot-input{margin-bottom:0;padding-left:40px}
.tot-input-group .iico{position:absolute;left:13px;top:50%;transform:translateY(-50%);color:rgba(255,255,255,.26);font-size:13px;pointer-events:none;transition:color .2s;z-index:1;font-style:normal}
.tot-input-group:focus-within .iico{color:#c86cff}
.tot-input-group .ieye{position:absolute;right:12px;top:50%;transform:translateY(-50%);color:rgba(255,255,255,.26);background:none;border:none;font-size:14px;z-index:1;transition:color .2s;padding:2px}
.tot-input-group .ieye:hover{color:#fff}
.tot-input{width:100%;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);border-radius:10px;color:#fff;font-family:'JetBrains Mono',monospace;font-size:12px;padding:11px 14px;margin-bottom:13px;outline:none;transition:border-color .2s,background .2s,box-shadow .2s;}
.tot-input:focus{border-color:rgba(200,108,255,.55);background:rgba(200,108,255,.05);box-shadow:0 0 0 3px rgba(200,108,255,.1)}
.tot-input.error{border-color:rgba(255,80,80,.55)}
.tot-input::placeholder{color:rgba(255,255,255,.17)}
.tot-select{width:100%;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);border-radius:10px;color:#fff;font-family:'JetBrains Mono',monospace;font-size:12px;padding:11px 14px;margin-bottom:13px;outline:none;transition:border-color .2s;appearance:none;}
.tot-select:focus{border-color:rgba(200,108,255,.55)}
.tot-select option{background:#111;color:#fff}
.tot-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.tot-err{font-family:'JetBrains Mono',monospace;font-size:10px;color:#ff5050;letter-spacing:.04em;margin:-8px 0 12px;display:none}
.tot-err.show{display:block}
.tot-hint{font-family:'JetBrains Mono',monospace;font-size:9px;color:rgba(255,255,255,.2);letter-spacing:.04em;margin:-8px 0 12px;line-height:1.6}
.tot-info-badge{background:rgba(200,108,255,.07);border:1px solid rgba(200,108,255,.18);border-radius:10px;padding:11px 14px;margin-bottom:13px;font-family:'JetBrains Mono',monospace;font-size:11px;color:rgba(200,108,255,.7);display:flex;align-items:center;gap:10px}
.tot-info-badge strong{color:#c86cff;font-weight:700;font-size:13px}
.tot-warn-badge{background:rgba(255,170,0,.06);border:1px solid rgba(255,170,0,.22);border-radius:10px;padding:11px 14px;margin-bottom:13px;font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(255,200,0,.75);line-height:1.65}
.tot-output{background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06);border-radius:10px;padding:11px 14px;margin-bottom:10px}
.tot-output-label{font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.25em;color:rgba(255,255,255,.28);text-transform:uppercase;margin-bottom:3px}
.tot-output-val{font-family:'JetBrains Mono',monospace;font-size:13px;color:#fff}
.tot-output-val.purple{color:#c86cff;font-weight:700;font-size:16px;letter-spacing:.05em}
.tot-btn{width:100%;background:#fff;color:#000;font-weight:700;font-size:11px;letter-spacing:.18em;text-transform:uppercase;border:none;padding:13px;margin-top:8px;border-radius:10px;display:flex;align-items:center;justify-content:center;gap:10px;transition:all .22s;position:relative;overflow:hidden;}
.tot-btn::after{content:'';position:absolute;inset:0;background:linear-gradient(to right,transparent,rgba(255,255,255,.12),transparent);transform:translateX(-100%);transition:transform .5s}
.tot-btn:hover::after{transform:translateX(100%)}
.tot-btn:hover{background:#c86cff;color:#fff;box-shadow:0 0 22px 4px rgba(200,108,255,.45)}
.tot-btn.ghost{background:transparent;color:rgba(255,255,255,.38);border:1px solid rgba(255,255,255,.1);margin-top:8px;border-radius:10px}
.tot-btn.ghost::after{display:none}
.tot-btn.ghost:hover{border-color:#c86cff;color:#c86cff;background:rgba(200,108,255,.07);box-shadow:none}
.tot-btn.danger-btn{background:rgba(255,80,80,.09);color:#ff5050;border:1px solid rgba(255,80,80,.28);margin-top:20px;border-radius:10px;-webkit-backdrop-filter:blur(9px);backdrop-filter:blur(9px);box-shadow:inset 0 1px 0 rgba(255,255,255,.14), 0 0 16px rgba(255,80,80,.18)}
.tot-btn.danger-btn:hover{background:#ff5050;color:#fff}
.tot-btn.danger-btn::after{display:none}
.tot-btn.glass{background:rgba(200,108,255,.10);color:#fff;border:1px solid rgba(200,108,255,.38);margin-top:8px;border-radius:10px;-webkit-backdrop-filter:blur(9px);backdrop-filter:blur(9px);box-shadow:inset 0 1px 0 rgba(255,255,255,.20), 0 0 18px rgba(200,108,255,.22)}
.tot-btn.glass::after{display:none}
.tot-btn.glass:hover{background:rgba(200,108,255,.20);border-color:#c86cff;color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.30), 0 0 28px 4px rgba(200,108,255,.55)}
.tot-btn.glass.primary{background:rgba(200,108,255,.22);border-color:rgba(200,108,255,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.30), 0 0 24px rgba(200,108,255,.40)}
.tot-btn.glass.primary:hover{background:rgba(200,108,255,.34);border-color:#c86cff;box-shadow:inset 0 1px 0 rgba(255,255,255,.40), 0 0 32px 6px rgba(200,108,255,.60)}
.tot-btn.success-btn{background:linear-gradient(135deg,#c86cff,#3fa9ff);color:#fff;border-radius:10px}
.tot-btn.success-btn:hover{opacity:.9;box-shadow:0 0 24px 6px rgba(200,108,255,.4)}
/* Member CTA · liquid glass igual que en membresia.html */
.tot-btn.member-btn{
  background:rgba(200,108,255,.07);color:#fff;border-radius:14px;margin-top:0;
  border:none;outline:1px solid rgba(255,255,255,.06);outline-offset:-1px;
  backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
  box-shadow:
    inset 2px 2px 0.5px -2px rgba(255,255,255,.55),
    inset -2px -2px 0.5px -2px rgba(255,255,255,.18),
    inset 1px 1px 1px -0.5px rgba(255,255,255,.45),
    inset -1px -1px 1px -0.5px rgba(255,255,255,.22),
    inset 0 0 8px 4px rgba(200,108,255,.06),
    0 8px 32px rgba(0,0,0,.5),
    0 0 0 1px rgba(200,108,255,.22),
    0 0 18px rgba(200,108,255,.18);
  position:relative;overflow:hidden;
  transition:all .3s cubic-bezier(.34,1.2,.64,1);
}
.tot-btn.member-btn::before{
  content:'';position:absolute;top:0;left:10%;right:10%;height:1px;
  background:linear-gradient(to right,transparent,rgba(255,255,255,.55),transparent);
  border-radius:50%;pointer-events:none;
}
.tot-btn.member-btn:hover{
  background:rgba(200,108,255,.14);transform:translateY(-2px) scale(1.01);
  box-shadow:
    inset 2px 2px 0.5px -2px rgba(255,255,255,.65),
    inset 1px 1px 1px -0.5px rgba(255,255,255,.55),
    inset 0 0 10px 6px rgba(200,108,255,.1),
    0 12px 40px rgba(0,0,0,.6),
    0 0 0 1px rgba(200,108,255,.35),
    0 0 30px rgba(200,108,255,.3);
  color:#fff;
}
.tot-providers{display:flex;flex-direction:column;gap:8px;margin-bottom:16px}
.tot-provider{display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:11px 16px;transition:all .2s;font-size:13px;font-weight:700;color:rgba(255,255,255,.65);letter-spacing:.04em;position:relative;overflow:hidden;}
.tot-provider::after{content:'';position:absolute;inset:0;background:linear-gradient(to right,transparent,rgba(200,108,255,.06),transparent);transform:translateX(-100%);transition:transform .4s}
.tot-provider:hover::after{transform:translateX(100%)}
.tot-provider:hover{border-color:rgba(200,108,255,.35);background:rgba(200,108,255,.06);color:#fff}
.tot-provider-icon{width:20px;height:20px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:16px}
.tot-divider{display:flex;align-items:center;gap:12px;margin:14px 0}
.tot-divider::before,.tot-divider::after{content:'';flex:1;height:1px;background:rgba(255,255,255,.06)}
.tot-divider span{font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.2em;color:rgba(255,255,255,.18);text-transform:uppercase}
.tot-tc{background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.05);border-radius:10px;padding:14px;max-height:130px;overflow-y:auto;margin-bottom:14px}
.tot-tc::-webkit-scrollbar{width:3px}
.tot-tc::-webkit-scrollbar-thumb{background:#c86cff33}
.tot-tc p{font-family:'JetBrains Mono',monospace;font-size:10px;line-height:1.8;color:rgba(255,255,255,.36);margin-bottom:8px}
.tot-tc p:last-child{margin-bottom:0}
.tot-checkbox-row{display:flex;align-items:flex-start;gap:11px;margin-bottom:10px}
.tot-checkbox-row input[type=checkbox]{width:15px;height:15px;flex-shrink:0;margin-top:2px;accent-color:#c86cff}
.tot-checkbox-label{font-family:'JetBrains Mono',monospace;font-size:10px;line-height:1.65;color:rgba(255,255,255,.5)}
.tot-checkbox-label a{color:#c86cff;text-decoration:none}
.tot-pwd-meter{display:flex;gap:3px;margin:-6px 0 12px}
.tot-pwd-bar{height:2px;flex:1;background:rgba(255,255,255,.07);border-radius:2px;transition:background .3s}
.tot-pwd-bar.weak{background:#ff5050}
.tot-pwd-bar.medium{background:#ffaa00}
.tot-pwd-bar.strong{background:#4cff91}
.tot-pwd-label{font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.12em;margin-bottom:12px}
.tot-tabs{display:flex;border-bottom:1px solid rgba(255,255,255,.06);margin-bottom:20px}
.tot-tab{padding:11px 18px;font-family:'JetBrains Mono',monospace;font-size:9px;letter-spacing:.2em;text-transform:uppercase;color:rgba(255,255,255,.28);border-bottom:2px solid transparent;transition:all .2s;flex:1;text-align:center}
.tot-tab.active{color:#c86cff;border-bottom-color:#c86cff}
.tot-tab:hover:not(.active){color:rgba(255,255,255,.6)}
.tot-toggle-row{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid rgba(255,255,255,.05)}
.tot-toggle-row:last-child{border-bottom:none}
.tot-toggle-title{font-weight:700;font-size:12px;color:#fff;margin-bottom:2px}
.tot-toggle-desc{font-family:'JetBrains Mono',monospace;font-size:9px;color:rgba(255,255,255,.26);letter-spacing:.05em}
.tot-toggle{position:relative;width:38px;height:20px;flex-shrink:0}
.tot-toggle input{opacity:0;width:0;height:0;position:absolute}
.tot-toggle-slider{position:absolute;inset:0;background:rgba(255,255,255,.1);border-radius:10px;transition:background .2s}
.tot-toggle-slider::after{content:'';position:absolute;left:3px;top:3px;width:14px;height:14px;background:#fff;border-radius:50%;transition:transform .2s}
.tot-toggle input:checked + .tot-toggle-slider{background:#c86cff}
.tot-toggle input:checked + .tot-toggle-slider::after{transform:translateX(18px)}
.tot-success{text-align:center;padding:16px 0 8px}
.tot-success-icon{width:68px;height:68px;border-radius:50%;background:rgba(200,108,255,.1);border:2px solid rgba(200,108,255,.28);display:flex;align-items:center;justify-content:center;margin:0 auto 20px;font-size:30px;box-shadow:0 0 24px rgba(200,108,255,.22)}
.tot-success-title{font-weight:700;font-size:24px;color:#fff;letter-spacing:-.01em;margin-bottom:8px}
.tot-success-sub{font-family:'JetBrains Mono',monospace;font-size:11px;color:rgba(255,255,255,.38);letter-spacing:.06em;line-height:1.7}
.tot-member-upsell{background:linear-gradient(135deg,rgba(200,108,255,.1),rgba(63,169,255,.07));border:1px solid rgba(200,108,255,.3);border-radius:14px;padding:18px 20px;margin:18px 0 4px;text-align:left}
.tot-member-upsell-title{font-weight:700;font-size:14px;color:#fff;margin-bottom:4px;display:flex;align-items:center;gap:8px}
.tot-member-upsell-title span{font-size:16px}
.tot-member-upsell-sub{font-family:'JetBrains Mono',monospace;font-size:9px;color:rgba(200,108,255,.7);letter-spacing:.12em;text-transform:uppercase;margin-bottom:14px}
.tot-member-perks{list-style:none;display:flex;flex-direction:column;gap:6px;margin-bottom:16px}
.tot-member-perks li{font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(255,255,255,.6);padding-left:16px;position:relative;line-height:1.5}
.tot-member-perks li::before{content:'·';position:absolute;left:0;color:#c86cff;font-size:8px;top:1px}
.tot-code-hint{font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(255,255,255,.5);line-height:1.5;margin-bottom:8px}
.tot-code-input{text-transform:uppercase;letter-spacing:.15em;text-align:center;font-weight:700;margin-bottom:10px}
.tot-code-input.error{border-color:#ff6b6b!important;background:rgba(255,107,107,.07)!important;animation:tot-shake .35s}
.tot-code-input.ok{border-color:#4cff91!important;background:rgba(76,255,145,.08)!important;color:#4cff91!important}
@keyframes tot-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.tot-btn.member-btn.ok{background:#4cff91!important;color:#08120c!important}
.tot-dd-member-status{font-family:'JetBrains Mono',monospace;font-size:9px;color:rgba(200,108,255,.55);letter-spacing:.08em;margin-top:3px;display:none}
.tot-dd-member-status.show{display:block}
.tot-delete-warn{background:rgba(255,80,80,.05);border:1px solid rgba(255,80,80,.18);border-radius:10px;padding:14px;margin-bottom:18px}
.tot-delete-warn p{font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(255,100,100,.75);line-height:1.7}
.tot-delete-warn strong{color:#ff5050;font-weight:700}
#tot-toast{
  position:fixed;top:74px;left:50%;transform:translateX(-50%) translateY(-12px);z-index:10000;
  background:rgba(8,8,14,.88);
  border:1px solid rgba(200,108,255,.35);
  color:#c86cff;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:11px;
  letter-spacing:.18em;text-transform:uppercase;
  padding:11px 28px;border-radius:40px;opacity:0;
  transition:opacity .35s,transform .35s;pointer-events:none;white-space:nowrap;
  backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
  box-shadow:0 0 0 1px rgba(200,108,255,.1),0 8px 32px rgba(0,0,0,.5),0 0 20px rgba(200,108,255,.15);
}
#tot-toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
/* Firebase loading spinner */
.tot-spinner{display:inline-block;width:16px;height:16px;border:2px solid rgba(255,255,255,.2);border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite;flex-shrink:0}
@keyframes spin{to{transform:rotate(360deg)}}
/* Tablet y menores: separa el botón de menú del botón de usuario (antes estaba
   anidado por error dentro del bloque de 600px y no aplicaba en tablet). */
@media(max-width:900px){.mob-btn{margin-right:54px}}
/* Tablet: el modal queda como tarjeta centrada algo más ancha y cómoda. */
@media(max-width:900px) and (min-width:601px){
  .tot-modal{max-width:520px}
  .tot-backdrop{padding:28px}
}
/* Celular: el modal ocupa todo el ancho como hoja inferior. */
@media(max-width:600px){
  .tot-modal{max-width:100%;border-radius:20px 20px 0 0}
  .tot-backdrop{align-items:flex-end;padding:0}
  #tot-user-btn{right:20px;top:18px}
  #tot-dropdown{right:20px}
  .tot-grid-2{grid-template-columns:1fr}
}
/* Celular pequeño: menos padding lateral para que el contenido respire. */
@media(max-width:380px){
  .tot-mh{padding:22px 20px 16px}
  .tot-mb{padding:18px 20px 24px}
  .tot-section.active .tav-colors{gap:7px}
}
`;

// ── PAÍSES ───────────────────────────────────────────────────────
// Lista mundial. La bandera se deriva del código ISO (no se repite
// un emoji por país). Se conservan los códigos ISO alpha-2 (EC, CO,
// US, ES...) para no romper los datos de cuentas ya creadas.
function _flag(cc){
  if(!cc || cc.length!==2) return '';
  try{ return String.fromCodePoint.apply(null, [].map.call(cc.toUpperCase(), function(ch){ return 0x1F1E6 + ch.charCodeAt(0) - 65; })); }
  catch(e){ return ''; }
}
var COUNTRIES = [
  ['AF','Afganistán'],['AL','Albania'],['DE','Alemania'],['AD','Andorra'],['AO','Angola'],['AG','Antigua y Barbuda'],['SA','Arabia Saudita'],['DZ','Argelia'],['AR','Argentina'],['AM','Armenia'],['AU','Australia'],['AT','Austria'],['AZ','Azerbaiyán'],
  ['BS','Bahamas'],['BD','Bangladés'],['BB','Barbados'],['BH','Baréin'],['BE','Bélgica'],['BZ','Belice'],['BJ','Benín'],['BY','Bielorrusia'],['BO','Bolivia'],['BA','Bosnia y Herzegovina'],['BW','Botsuana'],['BR','Brasil'],['BN','Brunéi'],['BG','Bulgaria'],['BF','Burkina Faso'],['BI','Burundi'],['BT','Bután'],
  ['CV','Cabo Verde'],['KH','Camboya'],['CM','Camerún'],['CA','Canadá'],['QA','Catar'],['TD','Chad'],['CL','Chile'],['CN','China'],['CY','Chipre'],['VA','Ciudad del Vaticano'],['CO','Colombia'],['KM','Comoras'],['CG','Congo'],['CD','Congo (Rep. Dem.)'],['KP','Corea del Norte'],['KR','Corea del Sur'],['CI','Costa de Marfil'],['CR','Costa Rica'],['HR','Croacia'],['CU','Cuba'],
  ['DK','Dinamarca'],['DM','Dominica'],['EC','Ecuador'],['EG','Egipto'],['SV','El Salvador'],['AE','Emiratos Árabes Unidos'],['ER','Eritrea'],['SK','Eslovaquia'],['SI','Eslovenia'],['ES','España'],['US','Estados Unidos'],['EE','Estonia'],['SZ','Esuatini'],['ET','Etiopía'],
  ['PH','Filipinas'],['FI','Finlandia'],['FJ','Fiyi'],['FR','Francia'],['GA','Gabón'],['GM','Gambia'],['GE','Georgia'],['GH','Ghana'],['GD','Granada'],['GR','Grecia'],['GT','Guatemala'],['GN','Guinea'],['GQ','Guinea Ecuatorial'],['GW','Guinea-Bisáu'],['GY','Guyana'],
  ['HT','Haití'],['HN','Honduras'],['HU','Hungría'],['IN','India'],['ID','Indonesia'],['IQ','Irak'],['IR','Irán'],['IE','Irlanda'],['IS','Islandia'],['MH','Islas Marshall'],['IL','Israel'],['IT','Italia'],['JM','Jamaica'],['JP','Japón'],['JO','Jordania'],
  ['KZ','Kazajistán'],['KE','Kenia'],['KG','Kirguistán'],['KI','Kiribati'],['KW','Kuwait'],['LA','Laos'],['LS','Lesoto'],['LV','Letonia'],['LB','Líbano'],['LR','Liberia'],['LY','Libia'],['LI','Liechtenstein'],['LT','Lituania'],['LU','Luxemburgo'],
  ['MK','Macedonia del Norte'],['MG','Madagascar'],['MY','Malasia'],['MW','Malaui'],['MV','Maldivas'],['ML','Malí'],['MT','Malta'],['MA','Marruecos'],['MU','Mauricio'],['MR','Mauritania'],['MX','México'],['FM','Micronesia'],['MD','Moldavia'],['MC','Mónaco'],['MN','Mongolia'],['ME','Montenegro'],['MZ','Mozambique'],['MM','Myanmar (Birmania)'],
  ['NA','Namibia'],['NR','Nauru'],['NP','Nepal'],['NI','Nicaragua'],['NE','Níger'],['NG','Nigeria'],['NO','Noruega'],['NZ','Nueva Zelanda'],['OM','Omán'],['NL','Países Bajos'],['PK','Pakistán'],['PW','Palaos'],['PA','Panamá'],['PG','Papúa Nueva Guinea'],['PY','Paraguay'],['PE','Perú'],['PL','Polonia'],['PT','Portugal'],
  ['GB','Reino Unido'],['CF','República Centroafricana'],['CZ','República Checa'],['DO','República Dominicana'],['RW','Ruanda'],['RO','Rumanía'],['RU','Rusia'],['WS','Samoa'],['KN','San Cristóbal y Nieves'],['SM','San Marino'],['VC','San Vicente y las Granadinas'],['LC','Santa Lucía'],['ST','Santo Tomé y Príncipe'],['SN','Senegal'],['RS','Serbia'],['SC','Seychelles'],['SL','Sierra Leona'],['SG','Singapur'],['SY','Siria'],['SO','Somalia'],['LK','Sri Lanka'],['ZA','Sudáfrica'],['SD','Sudán'],['SS','Sudán del Sur'],['SE','Suecia'],['CH','Suiza'],['SR','Surinam'],
  ['TH','Tailandia'],['TW','Taiwán'],['TZ','Tanzania'],['TJ','Tayikistán'],['TL','Timor Oriental'],['TG','Togo'],['TO','Tonga'],['TT','Trinidad y Tobago'],['TN','Túnez'],['TM','Turkmenistán'],['TR','Turquía'],['TV','Tuvalu'],
  ['UA','Ucrania'],['UG','Uganda'],['UY','Uruguay'],['UZ','Uzbekistán'],['VU','Vanuatu'],['VE','Venezuela'],['VN','Vietnam'],['YE','Yemen'],['DJ','Yibuti'],['ZM','Zambia'],['ZW','Zimbabue']
];
COUNTRIES.sort(function(a,b){ return a[1].localeCompare(b[1],'es'); });
// Ecuador fijo arriba (mercado local), el resto alfabético.
COUNTRIES = [['EC','Ecuador']].concat(COUNTRIES.filter(function(c){ return c[0]!=='EC'; }));
function _countryOptions(){
  return '<option value="">Selecciona…</option>' +
    COUNTRIES.map(function(c){ return '<option value="'+c[0]+'">'+c[1]+' '+_flag(c[0])+'</option>'; }).join('') +
    '<option value="OTHER">Otro</option>';
}
var CNAMES = {}; COUNTRIES.forEach(function(c){ CNAMES[c[0]] = c[1]; }); CNAMES.OTHER = 'Otro';

// ── HTML ─────────────────────────────────────────────────────────
var HTML=`
<div class="tot-auth">

<button id="tot-user-btn" onclick="TotAuth.toggleDropdown()" title="Mi cuenta">
  <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
  <span class="tot-avatar-letter" id="tot-avatar-letter">?</span>
  <canvas class="tot-avatar-canvas" id="tot-avatar-canvas"></canvas>
</button>

<div id="tot-dropdown">
  <div id="tot-dd-out">
    <div class="tot-dd-item" onclick="TotAuth.openLogin()">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10,17 15,12 10,7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
      Iniciar Sesión
    </div>
    <div class="tot-dd-item" onclick="TotAuth.openRegister()">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
      Registrarse
    </div>
  </div>
  <div id="tot-dd-in" style="display:none">
    <div class="tot-dd-user">
      <div class="tot-dd-uname" id="tot-dd-uname">–</div>
      <div class="tot-dd-fan" id="tot-dd-fan"></div>
      <div class="tot-dd-member-status" id="tot-dd-member-status">Miembro Activo</div>
    </div>
    <div class="tot-dd-item member-cta" id="tot-dd-member-cta" onclick="window.location.href='hazte-miembro'">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26"/></svg>
      Hazte Miembro
    </div>
    <div class="tot-dd-item" onclick="TotAuth.openProfile('account')">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
      Mi Cuenta
    </div>
    <div class="tot-dd-item" onclick="TotAuth.openProfile('notifications')">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      Notificaciones
    </div>
    <div class="tot-dd-sep"></div>
    <div class="tot-dd-item danger" onclick="TotAuth.logout()">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16,17 21,12 16,7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
      Cerrar Sesión
    </div>
  </div>
</div>

<div id="tot-toast"></div>

<!-- ══ REGISTER ══ -->
<div class="tot-backdrop" id="tot-reg-backdrop" onclick="TotAuth.closeOnBg(event,'tot-reg-backdrop')">
<div class="tot-modal tot-auth">
  <div class="tot-modal-beam"></div>
  <div class="tot-mh">
    <div>
      <div class="tot-mh-logo"><img src="logo.png" alt="TT"></div>
      <div class="tot-mh-eyebrow">Top of Talent</div>
      <div class="tot-mh-title" id="reg-title">Crear Cuenta</div>
      <div class="tot-mh-sub" id="reg-sub">Únete a la comunidad</div>
    </div>
    <button class="tot-close" onclick="TotAuth.closeRegister()">✕</button>
  </div>
  <div class="tot-mb">
    <div class="tot-steps">
      <div class="tot-step active" id="reg-s1"></div>
      <div class="tot-step" id="reg-s2"></div>
      <div class="tot-step" id="reg-s3"></div>
      <div class="tot-step" id="reg-s4"></div>
    </div>
    <!-- Step 1: Método -->
    <div class="tot-section active" id="reg-step1">
      <div class="tot-providers">
        <div class="tot-provider" onclick="TotAuth.socialReg('Google')">
          <div class="tot-provider-icon">G</div>Continuar con Google
        </div>
      </div>
      <div class="tot-divider"><span>o con email</span></div>
      <button class="tot-btn ghost" onclick="TotAuth.goRegEmail()" style="margin-top:0">✉ Registrarse con Email</button>
    </div>
    <!-- Step 2: Email/Password -->
    <div class="tot-section" id="reg-step2">
      <div class="tot-grid-2">
        <div><label class="tot-label">Nombre</label><input class="tot-input" id="reg-first" placeholder="Tu nombre"></div>
        <div><label class="tot-label">Apellido</label><input class="tot-input" id="reg-last" placeholder="Tu apellido"></div>
      </div>
      <label class="tot-label">Email</label>
      <div class="tot-input-group"><i class="iico">✉</i><input class="tot-input" id="reg-email" type="email" placeholder="tu@email.com"></div>
      <div class="tot-err" id="reg-email-err">Email inválido o ya registrado</div>
      <label class="tot-label">Nombre de usuario</label>
      <div class="tot-input-group"><i class="iico">@</i><input class="tot-input" id="reg-user" placeholder="tu_usuario" oninput="TotAuth.checkUsername(this)"></div>
      <div class="tot-err" id="reg-user-err">No disponible (3 a 20 caracteres, sin espacios)</div>
      <div class="tot-hint">Letras, números, _ y . únicamente</div>
      <label class="tot-label">Contraseña</label>
      <div class="tot-input-group"><i class="iico">🔒</i><input class="tot-input" id="reg-pwd" type="password" placeholder="Mín. 8 caracteres, 1 mayúscula, 1 número" oninput="TotAuth.checkPwd(this)"><button class="ieye" onclick="TotAuth.togglePwd('reg-pwd',this)" type="button">👁</button></div>
      <div class="tot-pwd-meter"><div class="tot-pwd-bar" id="pb1"></div><div class="tot-pwd-bar" id="pb2"></div><div class="tot-pwd-bar" id="pb3"></div></div>
      <div class="tot-pwd-label" id="pwd-label" style="color:rgba(255,255,255,.22)">Seguridad de contraseña</div>
      <div class="tot-err" id="reg-pwd-err">Mínimo 8 caracteres, 1 mayúscula y 1 número</div>
      <div class="tot-grid-2">
        <div><label class="tot-label">Fecha de nacimiento</label><input class="tot-input" id="reg-dob" type="date" style="color-scheme:dark"></div>
        <div><label class="tot-label">País / Región</label><select class="tot-select" aria-label="País o región" id="reg-country">${_countryOptions()}</select></div>
      </div>
      <div class="tot-err" id="reg-dob-err" style="margin-top:6px">Debes tener al menos 13 años</div>
      <div class="tot-warn-badge" id="reg-parental-warn" style="display:none">⚠️ Eres menor de 16 años. Necesitas autorización de un padre o tutor.</div>
      <button class="tot-btn" onclick="TotAuth.submitEmailReg(event)" style="margin-top:12px">Continuar →</button>
      <button class="tot-btn ghost" onclick="TotAuth.backToStep1()">← Volver</button>
    </div>
    <!-- Step 2b: Google -->
    <div class="tot-section" id="reg-step2b">
      <div class="tot-info-badge"><span>Conectado con</span><strong id="reg-social-name">Google</strong></div>
      <label class="tot-label">Nombre de usuario</label>
      <div class="tot-input-group"><i class="iico">@</i><input class="tot-input" id="reg-s2b-user" placeholder="tu_usuario" oninput="TotAuth.checkUsername(this)"></div>
      <div class="tot-err" id="reg-s2b-user-err">No disponible o inválido</div>
      <label class="tot-label">Fecha de nacimiento</label>
      <input class="tot-input" id="reg-s2b-dob" type="date" style="color-scheme:dark">
      <div class="tot-err" id="reg-s2b-dob-err">Debes tener al menos 13 años</div>
      <div class="tot-warn-badge" id="reg-s2b-parental-warn" style="display:none">⚠️ Se requiere autorización parental.</div>
      <label class="tot-label">País / Región</label>
      <select class="tot-select" aria-label="País o región" id="reg-s2b-country">${_countryOptions()}</select>
      <button class="tot-btn" onclick="TotAuth.goTC()">Continuar →</button>
      <button class="tot-btn ghost" onclick="TotAuth.backToStep1()">← Volver</button>
    </div>
    <!-- Step 3: T&C -->
    <div class="tot-section" id="reg-step3">
      <div class="tot-tc">
        <p><strong style="color:rgba(255,255,255,.7)">Términos · Top of Talent</strong></p>
        <p>Al registrarte aceptas nuestros términos de servicio y política de privacidad.</p>
        <p>Tu información no será vendida a terceros. Top of Talent opera desde Europa, dirigido al público ecuatoriano.</p>
        <p>Tienes derecho a acceder, rectificar y suprimir tus datos. Contacto: contactoftalent@gmail.com</p>
        <p>© 2026 topoftalentoficial.com</p>
      </div>
      <div class="tot-checkbox-row"><input type="checkbox" id="tc1" onchange="TotAuth.checkTC()"><label class="tot-checkbox-label" for="tc1">Acepto los <a href="#" onclick="if(window.TotLegal)TotLegal.open('terminos');return false">Términos y Condiciones</a> y la <a href="#" onclick="if(window.TotLegal)TotLegal.open('privacidad');return false">Política de Privacidad</a></label></div>
      <div class="tot-checkbox-row"><input type="checkbox" id="tc2" onchange="TotAuth.checkTC()"><label class="tot-checkbox-label" for="tc2">Confirmo que tengo al menos 13 años</label></div>
      <div class="tot-checkbox-row" id="tc-parental-row" style="display:none"><input type="checkbox" id="tc-parental" onchange="TotAuth.checkTC()"><label class="tot-checkbox-label" for="tc-parental">Cuento con autorización de mi padre, madre o tutor legal</label></div>
      <div class="tot-checkbox-row"><input type="checkbox" id="tc3" checked><label class="tot-checkbox-label" for="tc3">Quiero recibir notificaciones de Top of Talent (puedes desactivarlas cuando quieras)</label></div>
      <button class="tot-btn" id="tc-btn" onclick="TotAuth.completeRegistration()" disabled style="opacity:.4">Crear cuenta →</button>
    </div>
    <!-- Step 4: Success -->
    <div class="tot-section" id="reg-step4">
      <div class="tot-success">
        <div class="tot-success-icon">✓</div>
        <div class="tot-success-title">¡Cuenta Creada!</div>
        <div class="tot-success-sub">Bienvenido a Top of Talent.<br>Tu cuenta ha sido creada exitosamente.</div>
      </div>
      <div class="tot-output"><div class="tot-output-label">Tu número de fan</div><div class="tot-output-val purple" id="out-fan-val">–</div></div>
      <div class="tot-output"><div class="tot-output-label">Nombre de usuario</div><div class="tot-output-val" id="out-user-val">–</div></div>
      <div class="tot-output"><div class="tot-output-label">Fecha de creación</div><div class="tot-output-val" id="out-date-val">–</div></div>
      <div class="tav-wrap" style="margin:16px 0 6px">
        <canvas class="tav-preview" id="reg-avatar-preview"></canvas>
        <button type="button" class="tot-btn glass tav-personalize" onclick="TotAuth.avTogglePersonalize('reg-avatar-body')">Personalizar mi avatar</button>
        <div class="tav-body" id="reg-avatar-body"></div>
      </div>
      <div class="tot-member-upsell">
        <div class="tot-member-upsell-title">Tu regalo: 2 meses gratis</div>
        <div class="tot-member-upsell-sub">Activa tu membres&iacute;a Premium sin costo durante el prelanzamiento</div>
        <ul class="tot-member-perks">
          <li>Vota por tu artista favorito cada 8 horas</li>
          <li>Aparece en el ranking de fans del artista</li>
          <li>Acceso a la secci&oacute;n de comentarios</li>
          <li>Descuentos en eventos y merch del artista</li>
        </ul>
        <div class="tot-code-hint">Usa el c&oacute;digo de regalo que te enviamos a tu correo:</div>
        <input type="text" id="reg-codigo" class="tot-input tot-code-input" placeholder="C&oacute;digo de regalo" autocomplete="off" spellcheck="false">
        <div class="tot-err" id="reg-codigo-err"></div>
        <button class="tot-btn member-btn" id="reg-codigo-btn" onclick="TotAuth.activarCodigo('reg-codigo','reg-codigo-err','reg-codigo-btn')">Activar 2 meses gratis &rarr;</button>
      </div>
      <button class="tot-btn ghost" style="margin-top:10px" onclick="TotAuth.closeRegister()">Continuar sin membres&iacute;a</button>
    </div>
    <!-- Step 5: Verifica tu correo -->
    <div class="tot-section" id="reg-step5">
      <div class="tot-success">
        <div class="tot-success-icon">&#9993;</div>
        <div class="tot-success-title">Revisa tu correo</div>
        <div class="tot-success-sub">Te enviamos un enlace de verificaci&oacute;n a:</div>
      </div>
      <div class="tot-output"><div class="tot-output-val" id="verify-email-val" style="font-size:15px;word-break:break-all">&ndash;</div></div>
      <p style="font-size:13px;line-height:1.7;color:rgba(255,255,255,.55);margin:16px 2px 0;text-align:center">&Aacute;brelo para activar tu cuenta y recibir tu n&uacute;mero de fan y tu c&oacute;digo de 2 meses gratis. Si no lo ves, revisa la carpeta de spam o correo no deseado.</p>
      <button class="tot-btn" style="margin-top:18px" id="verify-resend-btn" onclick="TotAuth.reenviarVerificacion('verify-resend-btn','verify-resend-msg')">Reenviar enlace</button>
      <div class="tot-err" id="verify-resend-msg" style="color:#4cff91"></div>
      <button class="tot-btn ghost" style="margin-top:10px" onclick="TotAuth.closeRegister()">Cerrar</button>
    </div>
  </div>
</div>
</div>

<!-- ══ LOGIN ══ -->
<div class="tot-backdrop" id="tot-log-backdrop" onclick="TotAuth.closeOnBg(event,'tot-log-backdrop')">
<div class="tot-modal tot-auth">
  <div class="tot-modal-beam"></div>
  <div class="tot-mh">
    <div>
      <div class="tot-mh-logo"><img src="logo.png" alt="TT"></div>
      <div class="tot-mh-eyebrow">Top of Talent</div>
      <div class="tot-mh-title">Bienvenido de vuelta</div>
      <div class="tot-mh-sub">Inicia sesión para continuar</div>
    </div>
    <button class="tot-close" onclick="TotAuth.closeLogin()">✕</button>
  </div>
  <div class="tot-mb">
    <div class="tot-providers">
      <div class="tot-provider" onclick="TotAuth.socialLogin('Google')">
        <div class="tot-provider-icon">G</div>Continuar con Google
      </div>
    </div>
    <div class="tot-divider"><span>o con tu email</span></div>
    <label class="tot-label">Email</label>
    <div class="tot-input-group"><i class="iico">✉</i><input class="tot-input" id="log-email" type="email" placeholder="tu@email.com"></div>
    <label class="tot-label">Contraseña</label>
    <div class="tot-input-group"><i class="iico">🔒</i><input class="tot-input" id="log-pwd" type="password" placeholder="Tu contraseña"><button class="ieye" onclick="TotAuth.togglePwd('log-pwd',this)" type="button">👁</button></div>
    <div class="tot-err" id="log-err">Email o contraseña incorrectos</div>
    <button class="tot-btn" onclick="TotAuth.submitLogin()">Iniciar Sesión →</button>
    <button type="button" id="log-resend-btn" onclick="TotAuth.reenviarVerificacion('log-resend-btn','log-resend-msg')" style="display:none;background:none;border:none;color:rgba(200,108,255,.85);font-family:inherit;font-size:12px;letter-spacing:.02em;margin-top:12px;width:100%;text-align:center;cursor:none!important">Reenviar enlace de verificación</button>
    <div class="tot-err" id="log-resend-msg" style="color:#4cff91"></div>
    <button type="button" onclick="TotAuth.resetPassword()" style="background:none;border:none;color:rgba(200,108,255,.85);font-family:inherit;font-size:12px;letter-spacing:.02em;margin-top:12px;display:block;width:100%;text-align:center;cursor:none!important">¿Olvidaste tu contraseña?</button>
    <button class="tot-btn ghost" onclick="TotAuth.closeLogin();TotAuth.openRegister()" style="margin-top:10px">¿No tienes cuenta? Regístrate</button>
  </div>
</div>
</div>

<!-- ══ PROFILE ══ -->
<div class="tot-backdrop" id="tot-prof-backdrop" onclick="TotAuth.closeOnBg(event,'tot-prof-backdrop')">
<div class="tot-modal tot-auth">
  <div class="tot-modal-beam"></div>
  <div class="tot-mh">
    <div>
      <div class="tot-mh-logo"><img src="logo.png" alt="TT"></div>
      <div class="tot-mh-eyebrow" id="prof-eyebrow">Mi Cuenta</div>
      <div class="tot-mh-title" id="prof-title">Perfil</div>
      <div class="tot-mh-sub" id="prof-sub"></div>
    </div>
    <button class="tot-close" onclick="TotAuth.closeProfile()">✕</button>
  </div>
  <div class="tot-mb">
    <div class="tot-tabs">
      <div class="tot-tab active" id="tab-account" onclick="TotAuth.switchTab('account')">Cuenta</div>
      <div class="tot-tab" id="tab-notifications" onclick="TotAuth.switchTab('notifications')">Avisos</div>
      <div class="tot-tab" id="tab-tc" onclick="TotAuth.switchTab('tc')">T&C</div>
    </div>
    <div class="tot-section active" id="tab-panel-account">
      <div class="tav-wrap" style="margin-bottom:30px">
        <canvas class="tav-preview" id="prof-avatar-preview"></canvas>
        <button type="button" class="tot-btn glass tav-personalize" onclick="TotAuth.avTogglePersonalize('prof-avatar-body')">Personalizar avatar</button>
        <div class="tav-body" id="prof-avatar-body"></div>
      </div>
      <div class="tot-grid-2">
        <div class="tot-output"><div class="tot-output-label">Número de Fan</div><div class="tot-output-val purple" id="prof-fan">–</div></div>
        <div class="tot-output"><div class="tot-output-label">Miembro desde</div><div class="tot-output-val" id="prof-date">–</div></div>
      </div>
      <div class="tot-grid-2">
        <div class="tot-output"><div class="tot-output-label">Método</div><div class="tot-output-val" id="prof-method">–</div></div>
        <div class="tot-output"><div class="tot-output-label">País</div><div class="tot-output-val" id="prof-country-display">–</div></div>
      </div>
      <label class="tot-label" style="margin-top:14px">Nombre</label>
      <input class="tot-input" id="prof-first" placeholder="Tu nombre">
      <label class="tot-label">Apellido</label>
      <input class="tot-input" id="prof-last" placeholder="Tu apellido">
      <label class="tot-label">Nombre de usuario</label>
      <div class="tot-input-group"><i class="iico">@</i><input class="tot-input" id="prof-user" placeholder="username"></div>
      <label class="tot-label">País / Región</label>
      <select class="tot-select" aria-label="País o región" id="prof-country">${_countryOptions()}</select>
      <button class="tot-btn glass primary" onclick="TotAuth.saveProfile()">Guardar Cambios</button>
      <div style="font-family:'JetBrains Mono',monospace;font-size:10px;color:#4cff91;display:none;margin-top:8px" id="prof-saved">✓ Cambios guardados</div>
      <button class="tot-btn glass" onclick="TotAuth.logout()">Cerrar sesión</button>
      <button class="tot-btn danger-btn" onclick="TotAuth.showDeleteConfirm()">⚠ Eliminar Cuenta</button>
      <!-- Paso 1: mensaje emocional -->
      <div id="delete-sad" style="display:none;margin-top:16px;background:rgba(200,108,255,.07);border:1px solid rgba(200,108,255,.22);border-radius:12px;padding:20px 18px;text-align:center">
        <div style="font-size:28px;margin-bottom:10px">💜</div>
        <p style="font-family:'JetBrains Mono',monospace;font-size:12px;color:#fff;font-weight:700;margin-bottom:8px">Nos da mucha tristeza que te vayas</p>
        <p style="font-family:'JetBrains Mono',monospace;font-size:10px;color:rgba(255,255,255,.45);line-height:1.7;margin-bottom:18px">Has sido parte de la comunidad de Top of Talent. ¿Estás seguro de que quieres eliminar tu cuenta?</p>
        <div style="display:flex;gap:10px">
          <button class="tot-btn ghost" style="flex:1;margin-top:0" onclick="TotAuth.cancelDelete()">¡Me quedo! 💜</button>
          <button class="tot-btn danger-btn" style="flex:1;margin-top:0" onclick="TotAuth.showDeleteInput()">Sí, eliminar</button>
        </div>
      </div>
      <!-- Paso 2: confirmación con texto -->
      <div id="delete-confirm" style="display:none;margin-top:16px">
        <div class="tot-delete-warn"><p><strong>ACCIÓN IRREVERSIBLE</strong><br><br>Perderás tu número de fan, historial y acceso a funciones exclusivas.</p></div>
        <label class="tot-label">Escribe <strong style="color:#ff5050">ELIMINAR</strong> para confirmar</label>
        <input class="tot-input" id="delete-confirm-input" placeholder="ELIMINAR">
        <div style="display:flex;gap:10px;margin-top:8px">
          <button class="tot-btn danger-btn" style="flex:1;margin-top:0" onclick="TotAuth.deleteAccount()">Eliminar para siempre</button>
          <button class="tot-btn ghost" style="flex:1;margin-top:0" onclick="TotAuth.cancelDelete()">Cancelar</button>
        </div>
      </div>
    </div>
    <div class="tot-section" id="tab-panel-notifications">
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">Recordatorios de voto</div><div class="tot-toggle-desc">Cuando puedes volver a votar y si dejas de votar</div></div><label class="tot-toggle"><input type="checkbox" id="pref-voto" checked><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">Mi posición</div><div class="tot-toggle-desc">Cuando entras o sales del Top Fans de un artista</div></div><label class="tot-toggle"><input type="checkbox" id="pref-posicion" checked><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">Logros y hitos</div><div class="tot-toggle-desc">Cuando tu artista llega al #1 (dentro del resumen semanal)</div></div><label class="tot-toggle"><input type="checkbox" id="pref-hitos" checked><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">Novedades y nuevo talento</div><div class="tot-toggle-desc">Cuando se agrega un artista o hay novedades</div></div><label class="tot-toggle"><input type="checkbox" id="pref-novedades" checked><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">TOP 7 y resumen semanal</div><div class="tot-toggle-desc">Tu resumen del viernes: TOP 7, tu puesto, tu #1 y comunidad</div></div><label class="tot-toggle"><input type="checkbox" id="pref-semanal" checked><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">Eventos y beneficios</div><div class="tot-toggle-desc">Conciertos, festivales y el contenido nuevo del mes</div></div><label class="tot-toggle"><input type="checkbox" id="pref-eventos" checked><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-row"><div><div class="tot-toggle-title">Comunidad y promos</div><div class="tot-toggle-desc">Actividad de la comunidad, dentro del resumen semanal</div></div><label class="tot-toggle"><input type="checkbox" id="pref-comunidad"><div class="tot-toggle-slider"></div></label></div>
      <div class="tot-toggle-desc" style="margin-top:14px;opacity:.6;line-height:1.5">Los correos de tu cuenta y membresía (verificación, pagos) siempre se envían por seguridad.</div>
      <button class="tot-btn" style="margin-top:16px" onclick="TotAuth.saveNotifications()">Guardar Preferencias</button>
    </div>
    <div class="tot-section" id="tab-panel-tc">
      <div class="tot-tc" style="max-height:260px">
        <p><strong style="color:rgba(255,255,255,.7)">Términos y Condiciones de Top of Talent</strong></p>
        <p>Al registrarte aceptas nuestros términos de servicio y política de privacidad.</p>
        <p>Tienes derecho a acceder, rectificar y eliminar tus datos (RGPD). Menores de 16 años requieren autorización parental.</p>
        <p>© 2026 topoftalentoficial.com</p>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:14px">
        <button class="tot-btn ghost" style="margin-top:0" onclick="if(window.TotLegal)TotLegal.open('terminos')">Ver Términos completos</button>
        <button class="tot-btn ghost" style="margin-top:0" onclick="if(window.TotLegal)TotLegal.open('privacidad')">Ver Política de Privacidad</button>
        <button class="tot-btn ghost" style="margin-top:0" onclick="if(window.TotLegal)TotLegal.open('cookies')">Ver Política de Cookies</button>
      </div>
    </div>
  </div>
</div>
</div>
</div>`;

// ── INJECT ────────────────────────────────────────────────────────
var styleEl = document.createElement('style');
styleEl.textContent = css;
document.head.appendChild(styleEl);
var wrapper = document.createElement('div');
wrapper.innerHTML = HTML;
document.body.insertBefore(wrapper, document.body.firstChild);

var maxDate = new Date().toISOString().split('T')[0];
['reg-dob','reg-s2b-dob'].forEach(function(id){ var el=document.getElementById(id); if(el) el.setAttribute('max', maxDate); });

var _regProvider = null;
var _pendingUser = {};
var _verifyEmail = ''; // correo pendiente de verificar (pantalla "Revisa tu correo")

// ── FIREBASE AUTH STATE LISTENER ─────────────────────────────────
onAuthStateChanged(auth, async function(fbUser) {
  if (fbUser) {
    var userDoc = await getUserDoc(fbUser.uid);
    window._totCurrentUser = userDoc || { uid: fbUser.uid, email: fbUser.email, username: fbUser.email.split('@')[0] };
  } else {
    window._totCurrentUser = null;
  }
  TotAuth._updateBtn();
  window.dispatchEvent(new Event('tot-auth-change'));
});

// ── PUBLIC API ────────────────────────────────────────────────────
window.TotAuth = {

  toggleDropdown: function() {
    var dd = document.getElementById('tot-dropdown');
    dd.classList.toggle('open');
    if (dd.classList.contains('open')) {
      setTimeout(function(){ document.addEventListener('click', TotAuth._closeDD, {once:true}); }, 10);
    }
  },
  _closeDD: function(e) {
    if (!e.target.closest('#tot-dropdown') && !e.target.closest('#tot-user-btn'))
      document.getElementById('tot-dropdown').classList.remove('open');
  },

  // ── REGISTER ──
  openRegister: function() {
    document.getElementById('tot-dropdown').classList.remove('open');
    TotAuth._resetReg();
    document.getElementById('tot-reg-backdrop').classList.add('open');
    document.body.style.overflow = 'hidden';
  },
  closeRegister: function() {
    document.getElementById('tot-reg-backdrop').classList.remove('open');
    document.body.style.overflow = '';
  },
  _resetReg: function() {
    _regProvider = null; _pendingUser = {};
    TotAuth._showRegStep(1);
    document.getElementById('reg-step1').classList.add('active');
    ['reg-first','reg-last','reg-email','reg-user','reg-pwd','reg-s2b-user','reg-dob','reg-s2b-dob'].forEach(function(id){ var el=document.getElementById(id); if(el) el.value=''; });
    ['reg-email-err','reg-user-err','reg-pwd-err','reg-dob-err','reg-s2b-dob-err','reg-s2b-user-err'].forEach(function(id){ var el=document.getElementById(id); if(el) el.classList.remove('show'); });
    document.getElementById('tc1').checked = false;
    document.getElementById('tc2').checked = false;
    document.getElementById('tc-btn').disabled = true;
    document.getElementById('tc-btn').style.opacity = '.4';
  },
  _showRegStep: function(n) {
    ['reg-step1','reg-step2','reg-step2b','reg-step3','reg-step4','reg-step5'].forEach(function(id){ var el=document.getElementById(id); if(el) el.classList.remove('active'); });
    for (var s=1; s<=4; s++) { var b=document.getElementById('reg-s'+s); if(!b) continue; b.classList.remove('active','done'); if(s<n) b.classList.add('done'); else if(s===n) b.classList.add('active'); }
    var titles = {1:['Crear Cuenta','Únete a la comunidad'],2:['Tu información','Completa tu perfil'],3:['Términos','Último paso'],4:['¡Listo!','Cuenta creada'],5:['Revisa tu correo','Verifica tu cuenta']};
    var t = titles[n] || titles[1];
    document.getElementById('reg-title').textContent = t[0];
    document.getElementById('reg-sub').textContent = t[1];
  },

  socialReg: function(provider) {
    if (provider !== 'Google') { TotAuth.showToast('Próximamente'); return; }
    signInWithPopup(auth, googleProvider).then(async function(result) {
      var fbUser = result.user;
      var existing = await getUserDoc(fbUser.uid);
      if (existing) {
        // Already has account → login flow
        window._totCurrentUser = existing;
        TotAuth.closeRegister();
        TotAuth._updateBtn();
        TotAuth.showToast('Hola, @' + existing.username + '!');
        return;
      }
      // New Google user → needs username + DOB
      _regProvider = 'Google';
      _pendingUser = { uid: fbUser.uid, provider: 'google', email: fbUser.email, fanNum: fanNum(), createdAt: today() };
      document.getElementById('reg-social-name').textContent = 'Google';
      TotAuth._showRegStep(2);
      document.getElementById('reg-step2b').classList.add('active');
    }).catch(function(e) {
      console.error(e);
      TotAuth.showToast('Error al conectar con Google');
    });
  },

  goRegEmail: function() { TotAuth._showRegStep(2); document.getElementById('reg-step2').classList.add('active'); },
  backToStep1: function() { TotAuth._showRegStep(1); document.getElementById('reg-step1').classList.add('active'); },

  _checkDob: function(dobId, errId, warnId) {
    var dob = document.getElementById(dobId).value;
    if (!dob) return false;
    var age = calcAge(dob);
    var err = document.getElementById(errId);
    var warn = document.getElementById(warnId);
    if (age < 13) { err.classList.add('show'); return false; }
    err.classList.remove('show');
    if (warn) warn.style.display = (age < 16) ? 'block' : 'none';
    var pRow = document.getElementById('tc-parental-row');
    if (pRow) pRow.style.display = (age < 16) ? 'flex' : 'none';
    return true;
  },

  submitEmailReg: async function(ev) {
    var first   = document.getElementById('reg-first').value.trim();
    var last    = document.getElementById('reg-last').value.trim();
    var email   = document.getElementById('reg-email').value.trim();
    var user    = document.getElementById('reg-user').value.trim();
    var pwd     = document.getElementById('reg-pwd').value;
    var country = document.getElementById('reg-country').value;
    var emailErr = document.getElementById('reg-email-err');
    var ok = true;
    if (!isValidEmail(email))  { emailErr.textContent = 'Correo inválido'; emailErr.classList.add('show'); ok=false; } else emailErr.classList.remove('show');
    if (!isValidUsername(user)){ document.getElementById('reg-user-err').classList.add('show');  ok=false; } else document.getElementById('reg-user-err').classList.remove('show');
    if (!isStrongPwd(pwd))     { document.getElementById('reg-pwd-err').classList.add('show');   ok=false; } else document.getElementById('reg-pwd-err').classList.remove('show');
    if (!TotAuth._checkDob('reg-dob','reg-dob-err','reg-parental-warn')) ok=false;
    if (!first || !last || !country) ok=false;
    if (!ok) return;

    // Chequeo temprano: ¿el correo ya tiene cuenta? Así el usuario lo ve
    // aquí mismo (paso de datos) y no después de darle a CREAR CUENTA.
    var btn = ev && ev.target ? ev.target : null;
    var original = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="tot-spinner"></span> Verificando…'; }
    try {
      var methods = await fetchSignInMethodsForEmail(auth, email);
      if (methods && methods.length) {
        emailErr.textContent = methods.indexOf('google.com') !== -1
          ? 'Ese correo ya está registrado con Google. Inicia sesión con Google.'
          : 'Ese correo ya tiene una cuenta. Inicia sesión o usa otro correo.';
        emailErr.classList.add('show');
        TotAuth.showToast('Ese correo ya tiene una cuenta.');
        if (btn) { btn.disabled = false; btn.innerHTML = original; }
        return;
      }
    } catch (e) {
      // Si Firebase no responde (o la protección anti-enumeración oculta el
      // resultado), seguimos: el duplicado se detecta al crear la cuenta.
      console.warn('fetchSignInMethodsForEmail:', e);
    }
    if (btn) { btn.disabled = false; btn.innerHTML = original; }

    var dob = document.getElementById('reg-dob').value;
    _pendingUser = { provider:'email', firstName:first, lastName:last, email:email, username:user, country:country, dob:dob, age:calcAge(dob), fanNum:fanNum(), createdAt:today() };
    TotAuth.goTC();
  },

  goTC: function() {
    if (_regProvider === 'Google') {
      var user    = document.getElementById('reg-s2b-user').value.trim();
      var country = document.getElementById('reg-s2b-country').value;
      var dob     = document.getElementById('reg-s2b-dob').value;
      if (!user || !country || !dob) { TotAuth.showToast('Completa todos los campos'); return; }
      if (!isValidUsername(user)) { document.getElementById('reg-s2b-user-err').classList.add('show'); return; }
      document.getElementById('reg-s2b-user-err').classList.remove('show');
      if (!TotAuth._checkDob('reg-s2b-dob','reg-s2b-dob-err','reg-s2b-parental-warn')) return;
      _pendingUser.username = user; _pendingUser.country = country;
      _pendingUser.dob = dob; _pendingUser.age = calcAge(dob);
    }
    TotAuth._showRegStep(3);
    document.getElementById('reg-step3').classList.add('active');
  },

  checkTC: function() {
    var age = _pendingUser.age || 99;
    var needsParental = (age < 16);
    var parentalOk = !needsParental || document.getElementById('tc-parental').checked;
    var ok = document.getElementById('tc1').checked && document.getElementById('tc2').checked && parentalOk;
    document.getElementById('tc-btn').disabled = !ok;
    document.getElementById('tc-btn').style.opacity = ok ? '1' : '.4';
  },

  completeRegistration: async function() {
    var btn = document.getElementById('tc-btn');
    btn.innerHTML = '<span class="tot-spinner"></span> Creando cuenta…';
    btn.disabled = true;
    try {
      var fbUser;
      if (_pendingUser.provider === 'email') {
        var cred = await createUserWithEmailAndPassword(auth, _pendingUser.email, document.getElementById('reg-pwd').value);
        fbUser = cred.user;
        await updateProfile(fbUser, { displayName: _pendingUser.firstName + ' ' + _pendingUser.lastName });
      } else {
        // Google: user already signed in via popup, just save doc
        fbUser = auth.currentUser;
      }
      var userData = Object.assign({ uid: fbUser.uid }, _pendingUser);
      delete userData.age; // calculated on the fly
      // Consentimiento de avisos (checkbox opcional del registro). Si lo acepta,
      // activa los avisos por categoría (comunidad queda opt-in aparte); si no,
      // nace sin avisos. Siempre puede cambiarlo en la sección "Avisos" del perfil.
      var tc3El = document.getElementById('tc3');
      var aceptaAvisos = !!(tc3El && tc3El.checked);
      var prefs = aceptaAvisos
        ? { voto:true, posicion:true, hitos:true, novedades:true, semanal:true, eventos:true, comunidad:false }
        : { voto:false, posicion:false, hitos:false, novedades:false, semanal:false, eventos:false, comunidad:false };
      // Timestamps reales (para lógica de notificaciones: inactividad, 8h, etc.)
      // Google llega ya verificado por el proveedor; el registro por correo
      // nace sin verificar y debe confirmar antes de usar la cuenta.
      var verificado = !!fbUser.emailVerified;
      var writeData = Object.assign({}, userData, {
        createdAtTS: serverTimestamp(),
        lastActivityAt: serverTimestamp(),
        hasVoted: false,
        emailVerified: verificado,
        prefs: prefs,
        // Avatar por defecto: Aura, morado, con iniciales (Helvética).
        avatarStyle: 'aura', avatarVariant: 0, avatarShowInitials: true, avatarFont: 'helv'
      });
      await saveUserDoc(fbUser.uid, writeData);

      if (!verificado) {
        // BLOQUEO TOTAL: no damos sesión ni mostramos nº de fan / regalo hasta
        // verificar. El doc recién creado dispara el correo de verificación
        // (onUserCreated). Cerramos la sesión y mostramos "Revisa tu correo".
        _verifyEmail = userData.email;
        await signOut(auth);
        var vEl = document.getElementById('verify-email-val');
        if (vEl) vEl.textContent = userData.email;
        var vMsg = document.getElementById('verify-resend-msg');
        if (vMsg) { vMsg.textContent = ''; vMsg.classList.remove('show'); }
        TotAuth._showRegStep(5);
        document.getElementById('reg-step5').classList.add('active');
        TotAuth._updateBtn();
      } else {
        window._totCurrentUser = Object.assign(userData, { avatarStyle:'aura', avatarVariant:0, avatarShowInitials:true, avatarFont:'helv' });
        document.getElementById('out-fan-val').textContent = userData.fanNum;
        document.getElementById('out-user-val').textContent = '@' + userData.username;
        document.getElementById('out-date-val').textContent = userData.createdAt;
        TotAuth._showRegStep(4);
        document.getElementById('reg-step4').classList.add('active');
        // Selector de avatar en el registro (guarda al cambiar).
        var rb = document.getElementById('reg-avatar-body'); if (rb) rb.classList.remove('open');
        TotAuth._regAv = TotAuth._avStateFrom(window._totCurrentUser);
        TotAuth.buildAvatarPicker('reg-avatar-body', 'reg-avatar-preview', TotAuth._regAv, function(st){ TotAuth._saveAvatarFields(st); });
        TotAuth._updateBtn();
        setTimeout(function(){ TotAuth.showToast('Hola, @' + userData.username + '!'); }, 400);
      }
    } catch(e) {
      console.error(e);
      var dup = (e.code === 'auth/email-already-in-use');
      var msg = dup
        ? 'Ese correo ya tiene una cuenta. Inicia sesión o usa otro correo.'
        : (e.code === 'auth/weak-password'
            ? 'La contraseña es muy débil: mínimo 8 caracteres, 1 mayúscula y 1 número.'
            : 'No se pudo crear la cuenta. Revisa tus datos e inténtalo de nuevo.');
      var emailErr = document.getElementById('reg-email-err');
      emailErr.textContent = msg;
      emailErr.classList.add('show');
      TotAuth.showToast(msg);
      // El campo de correo (y su error) vive en el paso 2: si falló por correo
      // duplicado, llevamos al usuario ahí para que vea el mensaje junto al campo.
      if (dup) {
        TotAuth._showRegStep(2);
        document.getElementById('reg-step2').classList.add('active');
        if (emailErr.scrollIntoView) emailErr.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      btn.innerHTML = 'Crear cuenta →';
      btn.disabled = false;
    }
  },

  // ── LOGIN ──
  openLogin: function() {
    document.getElementById('tot-dropdown').classList.remove('open');
    document.getElementById('log-email').value = '';
    document.getElementById('log-pwd').value = '';
    var _le = document.getElementById('log-err'); _le.textContent = 'Email o contraseña incorrectos'; _le.classList.remove('show');
    var _lrb = document.getElementById('log-resend-btn'); if (_lrb) _lrb.style.display = 'none';
    var _lrm = document.getElementById('log-resend-msg'); if (_lrm) { _lrm.textContent = ''; _lrm.classList.remove('show'); }
    document.getElementById('tot-log-backdrop').classList.add('open');
    document.body.style.overflow = 'hidden';
  },
  closeLogin: function() { document.getElementById('tot-log-backdrop').classList.remove('open'); document.body.style.overflow = ''; },

  socialLogin: function(provider) {
    if (provider !== 'Google') { TotAuth.showToast('Próximamente'); return; }
    signInWithPopup(auth, googleProvider).then(async function(result) {
      var fbUser = result.user;
      var existing = await getUserDoc(fbUser.uid);
      if (existing) {
        window._totCurrentUser = existing;
        saveUserDoc(fbUser.uid, { lastActivityAt: serverTimestamp() }); // actividad
        TotAuth.closeLogin(); TotAuth._updateBtn();
        TotAuth.showToast('Hola, @' + existing.username + '!');
      } else {
        // No profile doc → send to register to complete profile
        TotAuth.closeLogin();
        TotAuth.openRegister();
        _regProvider = 'Google';
        _pendingUser = { uid: fbUser.uid, provider: 'google', email: fbUser.email, fanNum: fanNum(), createdAt: today() };
        document.getElementById('reg-social-name').textContent = 'Google';
        TotAuth._showRegStep(2);
        document.getElementById('reg-step2b').classList.add('active');
      }
    }).catch(function(e) { console.error(e); TotAuth.showToast('Error al conectar con Google'); });
  },

  submitLogin: async function() {
    var email  = document.getElementById('log-email').value.trim();
    var pwd    = document.getElementById('log-pwd').value;
    var errEl  = document.getElementById('log-err');
    var btn    = document.querySelector('#tot-log-backdrop .tot-btn');
    if (btn) { btn.innerHTML = '<span class="tot-spinner"></span> Entrando…'; btn.disabled = true; }
    // Oculta el aviso de reenvío de intentos anteriores.
    var resendBtn = document.getElementById('log-resend-btn');
    var resendMsg = document.getElementById('log-resend-msg');
    if (resendBtn) resendBtn.style.display = 'none';
    if (resendMsg) { resendMsg.textContent = ''; resendMsg.classList.remove('show'); }
    try {
      var cred = await signInWithEmailAndPassword(auth, email, pwd);
      // Refresca el estado del usuario por si acaba de verificar en otra pestaña.
      try { await reload(cred.user); } catch (_) {}

      // BLOQUEO TOTAL: sin correo verificado no se entra. Cerramos la sesión
      // y ofrecemos reenviar el enlace.
      if (!cred.user.emailVerified) {
        _verifyEmail = email;
        await signOut(auth);
        errEl.textContent = 'Verifica tu correo para entrar. Te enviamos un enlace al registrarte.';
        errEl.classList.add('show');
        if (resendBtn) resendBtn.style.display = 'block';
        if (btn) { btn.innerHTML = 'Iniciar Sesión →'; btn.disabled = false; }
        return;
      }

      var userDoc = await getUserDoc(cred.user.uid);
      // Si el correo ya está verificado pero el doc aún no lo refleja, lo
      // confirmamos en el servidor (marca el doc + envía la bienvenida + regalo).
      if (!userDoc || userDoc.emailVerified !== true) {
        try {
          var conf = httpsCallable(getFunctions(getApp(), 'us-east1'), 'confirmarEmail');
          await conf({});
          userDoc = await getUserDoc(cred.user.uid); // relee con el flag actualizado
        } catch (e2) { console.warn('confirmarEmail:', e2); }
      }
      // SUSPENSIÓN: si la cuenta está baneada por reportes (bannedUntil en el
      // futuro) no se entra. Se cierra la sesión y se muestra el aviso.
      var banMs = (function(b){
        if (!b) return 0;
        if (b.toMillis) return b.toMillis();
        if (b.seconds)  return b.seconds * 1000;
        if (typeof b === 'number') return b;
        var t = Date.parse(b); return isNaN(t) ? 0 : t;
      })(userDoc && userDoc.bannedUntil);
      if (banMs > Date.now()) {
        await signOut(auth);
        var fecha = new Date(banMs).toLocaleDateString('es', { day: 'numeric', month: 'long' });
        errEl.textContent = 'Tu cuenta está suspendida por reportes hasta el ' + fecha + '.';
        errEl.classList.add('show');
        if (btn) { btn.innerHTML = 'Iniciar Sesión →'; btn.disabled = false; }
        return;
      }
      window._totCurrentUser = userDoc || { uid: cred.user.uid, email: email };
      saveUserDoc(cred.user.uid, { lastActivityAt: serverTimestamp() }); // actividad
      TotAuth.closeLogin(); TotAuth._updateBtn();
      TotAuth.showToast('Hola, @' + (userDoc && userDoc.username ? userDoc.username : email) + '!');
    } catch(e) {
      errEl.textContent = 'Email o contraseña incorrectos';
      errEl.classList.add('show');
      if (btn) { btn.innerHTML = 'Iniciar Sesión →'; btn.disabled = false; }
    }
  },

  // Reenvía el correo de verificación (callable neutro). btnId/msgId
  // identifican el botón a deshabilitar y dónde mostrar la confirmación.
  reenviarVerificacion: async function(btnId, msgId) {
    var email = _verifyEmail || (document.getElementById('log-email') ? document.getElementById('log-email').value.trim() : '');
    var msg = msgId ? document.getElementById(msgId) : null;
    var btn = btnId ? document.getElementById(btnId) : null;
    if (!isValidEmail(email)) { if (msg) { msg.style.color = '#ff6b6b'; msg.textContent = 'Escribe tu correo arriba.'; msg.classList.add('show'); } return; }
    // Anti-spam: si el botón está en enfriamiento, no reenvía.
    if (btn && btn.dataset.cooldown === '1') return;
    // Recuerda el texto original del botón para restaurarlo luego.
    var original = btn ? (btn.dataset.label || btn.innerHTML) : '';
    if (btn) btn.dataset.label = original;
    if (btn) { btn.disabled = true; btn.innerHTML = 'Enviando…'; }
    try {
      var call = httpsCallable(getFunctions(getApp(), 'us-east1'), 'reenviarVerificacion');
      await call({ email: email });
    } catch (e) { console.warn('reenviarVerificacion:', e); }
    if (msg) { msg.style.color = '#4cff91'; msg.textContent = 'Listo. Revisa tu correo (y la carpeta de spam).'; msg.classList.add('show'); }
    // Enfriamiento de 60s con cuenta regresiva (anti-spam del lado cliente).
    if (btn) {
      var queda = 60;
      btn.dataset.cooldown = '1';
      btn.disabled = true;
      btn.innerHTML = 'Reenviar en ' + queda + 's';
      var iv = setInterval(function() {
        queda--;
        if (queda <= 0) {
          clearInterval(iv);
          btn.dataset.cooldown = '0';
          btn.disabled = false;
          btn.innerHTML = original;
        } else {
          btn.innerHTML = 'Reenviar en ' + queda + 's';
        }
      }, 1000);
    }
  },

  // Restablecer contraseña: envía el correo de reset de Firebase.
  // Por privacidad mostramos el mismo mensaje exista o no la cuenta,
  // para no revelar qué correos están registrados.
  resetPassword: async function() {
    var email = document.getElementById('log-email').value.trim();
    if (!isValidEmail(email)) {
      TotAuth.showToast('Escribe tu email arriba y te enviamos el enlace');
      return;
    }
    try {
      // Correo de reset con la marca (función en Brevo), no el genérico de Firebase.
      var call = httpsCallable(getFunctions(getApp(), 'us-east1'), 'enviarResetPassword');
      await call({ email: email });
    } catch(e) {
      console.error('resetPassword:', e);
    }
    TotAuth.showToast('Si ese correo tiene cuenta, te enviamos un enlace para restablecerla');
  },

  // ── PROFILE ──
  openProfile: async function(tab) {
    document.getElementById('tot-dropdown').classList.remove('open');
    var u = window._totCurrentUser; if (!u) return;
    var cNames = CNAMES;
    document.getElementById('prof-eyebrow').textContent = '@' + (u.username || '');
    document.getElementById('prof-title').textContent = (u.firstName||'') + ' ' + (u.lastName||'');
    document.getElementById('prof-sub').textContent = (u.isMember || u.isAdmin) ? 'Membresía activa · 2 meses' : 'Cuenta gratuita';
    document.getElementById('prof-fan').textContent = u.fanNum || '–';
    document.getElementById('prof-date').textContent = u.createdAt || '–';
    document.getElementById('prof-method').textContent = u.provider || 'email';
    document.getElementById('prof-country-display').textContent = cNames[u.country] || u.country || '·';
    document.getElementById('prof-first').value = u.firstName || '';
    document.getElementById('prof-last').value = u.lastName || '';
    document.getElementById('prof-user').value = u.username || '';
    document.getElementById('prof-country').value = u.country || '';
    var p = u.prefs || {};
    // Todas ON por defecto salvo "comunidad" (opt-in).
    document.getElementById('pref-voto').checked      = p.voto      !== false;
    document.getElementById('pref-posicion').checked  = p.posicion  !== false;
    document.getElementById('pref-hitos').checked     = p.hitos     !== false;
    document.getElementById('pref-novedades').checked = p.novedades !== false;
    document.getElementById('pref-semanal').checked   = p.semanal   !== false;
    document.getElementById('pref-eventos').checked   = p.eventos   !== false;
    document.getElementById('pref-comunidad').checked = p.comunidad === true;
    document.getElementById('delete-sad').style.display = 'none';
    document.getElementById('delete-confirm').style.display = 'none';
    document.getElementById('prof-saved').style.display = 'none';
    // Avatar: construye el selector con el estado actual del usuario.
    var avBody = document.getElementById('prof-avatar-body');
    if (avBody) avBody.classList.remove('open');
    TotAuth._profAv = TotAuth._avStateFrom(u);
    TotAuth.buildAvatarPicker('prof-avatar-body', 'prof-avatar-preview', TotAuth._profAv, null);
    TotAuth._avWatchIdentity('prof-first', 'prof-last', 'prof-user');
    TotAuth.switchTab(tab || 'account');
    document.getElementById('tot-prof-backdrop').classList.add('open');
    document.body.style.overflow = 'hidden';
  },
  closeProfile: function() { document.getElementById('tot-prof-backdrop').classList.remove('open'); document.body.style.overflow = ''; },
  switchTab: function(tab) {
    ['account','notifications','tc'].forEach(function(t) {
      document.getElementById('tab-'+t).classList.toggle('active', t===tab);
      document.getElementById('tab-panel-'+t).classList.toggle('active', t===tab);
    });
  },

  saveProfile: async function() {
    var u = window._totCurrentUser; if (!u) return;
    var newUsername = document.getElementById('prof-user').value.trim();
    if (!isValidUsername(newUsername)) { TotAuth.showToast('Usuario inválido'); return; }
    u.firstName = document.getElementById('prof-first').value.trim();
    u.lastName  = document.getElementById('prof-last').value.trim();
    u.username  = newUsername;
    u.country   = document.getElementById('prof-country').value;
    // Avatar elegido en el selector.
    var av = TotAuth._profAv;
    if (av) {
      u.avatarStyle = av.style; u.avatarVariant = av.variant;
      u.avatarShowInitials = av.showInitials; u.avatarFont = av.font;
    }
    await saveUserDoc(u.uid, u);
    TotAuth._syncPublicAvatar(u);
    window._totCurrentUser = u;
    TotAuth._updateBtn();
    var s = document.getElementById('prof-saved'); s.style.display='block';
    setTimeout(function(){ s.style.display='none'; }, 3000);
  },

  saveNotifications: async function() {
    var u = window._totCurrentUser; if (!u) return;
    // Estas claves son las que el backend (Cloud Functions) respeta antes de enviar.
    u.prefs = {
      voto:      document.getElementById('pref-voto').checked,
      posicion:  document.getElementById('pref-posicion').checked,
      hitos:     document.getElementById('pref-hitos').checked,
      novedades: document.getElementById('pref-novedades').checked,
      semanal:   document.getElementById('pref-semanal').checked,
      eventos:   document.getElementById('pref-eventos').checked,
      comunidad: document.getElementById('pref-comunidad').checked
    };
    await saveUserDoc(u.uid, { prefs: u.prefs });
    window._totCurrentUser = u;
    TotAuth.showToast('Preferencias guardadas');
  },

  showDeleteConfirm: function() { document.getElementById('delete-sad').style.display='block'; document.getElementById('delete-confirm').style.display='none'; },
  showDeleteInput:   function() { document.getElementById('delete-sad').style.display='none'; document.getElementById('delete-confirm').style.display='block'; document.getElementById('delete-confirm-input').value=''; },
  cancelDelete:      function() { document.getElementById('delete-sad').style.display='none'; document.getElementById('delete-confirm').style.display='none'; },

  deleteAccount: async function() {
    var val = document.getElementById('delete-confirm-input').value.trim();
    if (val !== 'ELIMINAR') { TotAuth.showToast('Escribe ELIMINAR para confirmar'); return; }
    var u = window._totCurrentUser; if (!u) return;
    try {
      await deleteDoc(doc(db, 'users', u.uid));
      await auth.currentUser.delete();
      window._totCurrentUser = null;
      TotAuth.closeProfile(); TotAuth._updateBtn();
      TotAuth.showToast('Cuenta eliminada');
    } catch(e) {
      // Firebase may require recent login for delete
      TotAuth.showToast('Vuelve a iniciar sesión para eliminar');
    }
  },

  logout: async function() {
    await signOut(auth);
    window._totCurrentUser = null;
    document.getElementById('tot-dropdown').classList.remove('open');
    TotAuth._updateBtn();
    window.dispatchEvent(new Event('tot-auth-change'));
  },

  closeOnBg: function(e, id) { if (e.target.id === id) document.getElementById(id).classList.remove('open'); },

  checkUsername: function(input) {
    var v = input.value.trim();
    var errMap = {'reg-user':'reg-user-err','reg-s2b-user':'reg-s2b-user-err'};
    var errId = errMap[input.id]; var err = errId && document.getElementById(errId); if (!err) return;
    if (v && !isValidUsername(v)) { err.classList.add('show'); input.classList.add('error'); }
    else { err.classList.remove('show'); input.classList.remove('error'); }
  },

  checkPwd: function(input) {
    var p = input.value;
    var bars = ['pb1','pb2','pb3'].map(function(id){ return document.getElementById(id); });
    var label = document.getElementById('pwd-label');
    bars.forEach(function(b){ if(b) b.className='tot-pwd-bar'; });
    if (!p) { if(label){label.style.color='rgba(255,255,255,.22)';label.textContent='Seguridad de contraseña';}return; }
    var score=0; if(p.length>=8)score++; if(/[A-Z]/.test(p)&&/[0-9]/.test(p))score++; if(p.length>=12&&/[^a-zA-Z0-9]/.test(p))score++;
    var levels=['weak','medium','strong'],labels=['Débil','Media','Fuerte'],colors=['rgba(255,80,80,.8)','rgba(255,170,0,.8)','rgba(76,255,145,.8)'];
    for(var i=0;i<score;i++){if(bars[i])bars[i].classList.add(levels[score-1]);}
    if(label){label.textContent=labels[score-1]||'Débil';label.style.color=colors[score-1]||colors[0];}
  },

  togglePwd: function(id, btn) { var inp=document.getElementById(id); if(!inp)return; inp.type=inp.type==='password'?'text':'password'; btn.textContent=inp.type==='password'?'👁':'🙈'; },

  showToast: function(msg) {
    var t = document.getElementById('tot-toast'); if(!t) return;
    t.textContent = msg; t.classList.add('show');
    setTimeout(function(){ t.classList.remove('show'); }, 3200);
  },

  // Activa la membresía de prueba con el código (pop-up y página).
  activarCodigo: async function(inputId, errId, btnId) {
    var inp = document.getElementById(inputId);
    var err = errId && document.getElementById(errId);
    var btn = btnId && document.getElementById(btnId);
    if (!inp) return;
    var codigo = inp.value.trim();
    if (err) { err.textContent = ''; err.classList.remove('show'); }
    if (!codigo) {
      if (err) { err.textContent = 'Ingresa tu código de regalo.'; err.classList.add('show'); }
      return;
    }
    if (!window._totCurrentUser) {
      if (err) { err.textContent = 'Inicia sesión para activar tu membresía.'; err.classList.add('show'); }
      return;
    }
    var original = btn ? btn.innerHTML : '';
    inp.classList.remove('error','ok');
    if (btn) { btn.disabled = true; btn.style.opacity = '.6'; btn.textContent = 'Activando…'; }
    try {
      var call = httpsCallable(getFunctions(getApp(), 'us-east1'), 'activarMembresia');
      var res = await call({ codigo: codigo });
      var data = res.data || {};
      if (window._totCurrentUser) window._totCurrentUser.isMember = true;
      TotAuth._updateBtn();
      inp.classList.add('ok');
      if (btn) { btn.textContent = '✓ Membresía activada'; btn.classList.add('ok'); btn.style.opacity = '1'; }
      TotAuth.showToast(data.already ? 'Tu membresía ya estaba activa.' : 'Listo. Tienes 2 meses de membresía gratis.');
      setTimeout(function(){
        var reg = document.getElementById('tot-reg-backdrop');
        if (reg && reg.classList.contains('open')) TotAuth.closeRegister();
        if (window.TotMembresia) TotMembresia.close();
      }, 2400);
    } catch (e) {
      if (btn) { btn.disabled = false; btn.style.opacity = '1'; btn.innerHTML = original; }
      inp.classList.add('error');
      var raw = (e && e.message) ? e.message : '';
      var msg;
      if (/inválid|invalid|no es válido|argument/i.test(raw)) msg = 'Código incorrecto. Revisa el correo de bienvenida.';
      else if (/unauthenticated|sesión/i.test(raw)) msg = 'Tu sesión expiró. Vuelve a iniciar sesión.';
      else msg = raw || 'No se pudo activar. Intenta de nuevo.';
      if (err) { err.textContent = msg; err.classList.add('show'); }
      if (_canAutoFocus()) { inp.focus(); inp.select(); }
      console.error('activarMembresia:', e);
    }
  },

  // ── AVATAR (perfil generativo) ──
  _avStateFrom: function(u) {
    return {
      style:        (u && u.avatarStyle) || 'aura',
      variant:      (u && typeof u.avatarVariant === 'number') ? u.avatarVariant : 0,
      showInitials: !(u && u.avatarShowInitials === false),
      font:         (u && u.avatarFont) || 'helv',
      seed:         (u && u.username) || (u && u.uid) || 'TOT',
      initials:     (window.TotAvatar ? TotAvatar.initialsFrom((u && u.firstName) || (u && u.username) || '', (u && u.lastName) || '') : '')
    };
  },
  _avOpts: function(st, size, animate) {
    return { seed: st.seed, style: st.style, variant: st.variant,
             initials: st.showInitials ? st.initials : '', font: st.font, size: size, animate: animate };
  },
  _avPreview: function() {
    var c = TotAuth._avCtx; if (!c || !window.TotAvatar) return;
    var cv = document.getElementById(c.previewId);
    if (cv) TotAvatar.render(cv, TotAuth._avOpts(c.state, 92, 'always'));
  },
  buildAvatarPicker: function(bodyId, previewId, state, onChange) {
    TotAuth._avCtx = { state: state, previewId: previewId, bodyId: bodyId, onChange: onChange || null };
    TotAuth._avPreview();
    var body = document.getElementById(bodyId); if (!body || !window.TotAvatar) return;
    var h = '';
    h += '<div class="tav-lbl">Estilo</div><div class="tav-row">';
    h += '<button type="button" class="tav-chip av-style' + (state.style==='aura'?' on':'') + '" data-v="aura" onclick="TotAuth.avSet(\'style\',\'aura\')">Aura</button>';
    h += '<button type="button" class="tav-chip av-style' + (state.style==='pixel'?' on':'') + '" data-v="pixel" onclick="TotAuth.avSet(\'style\',\'pixel\')">Píxel</button>';
    h += '</div>';
    h += '<div class="tav-lbl">Color</div><div class="tav-colors">';
    for (var i = 0; i < TotAvatar.HUES.length; i++) {
      var hu = TotAvatar.HUES[i];
      var a = TotAvatar.hslToRgb(hu, 60, 62), b = TotAvatar.hslToRgb(hu, 52, 42);
      var bg = 'linear-gradient(135deg,rgb(' + a.join(',') + '),rgb(' + b.join(',') + '))';
      h += '<button type="button" class="tav-sw av-color' + (state.variant===i?' on':'') + '" data-v="' + i + '" style="background:' + bg + '" title="' + TotAvatar.HUE_NAMES[i] + '" onclick="TotAuth.avSet(\'variant\',' + i + ')"></button>';
    }
    h += '</div>';
    h += '<div class="tav-lbl">Iniciales</div>';
    h += '<div class="tav-toggle"><span class="tav-toggle-lbl">Mostrar iniciales' + (state.initials ? ' (' + state.initials + ')' : '') + '</span><button type="button" class="tav-switch av-sw-init' + (state.showInitials?' on':'') + '" onclick="TotAuth.avToggleInitials()"></button></div>';
    h += '<div class="tav-lbl av-fonts-lbl"' + (state.showInitials?'':' style="display:none"') + '>Tipografía</div>';
    h += '<div class="tav-row tav-fonts"' + (state.showInitials?'':' style="display:none"') + '>';
    TotAvatar.FONT_KEYS.forEach(function(fk) {
      h += '<button type="button" class="tav-chip av-font' + (state.font===fk?' on':'') + '" data-v="' + fk + '" onclick="TotAuth.avSet(\'font\',\'' + fk + '\')">' + TotAvatar.FONTS[fk].label + '</button>';
    });
    h += '</div>';
    body.innerHTML = h;
  },
  avSet: function(key, val) {
    var c = TotAuth._avCtx; if (!c) return;
    c.state[key] = val;
    var body = document.getElementById(c.bodyId); if (!body) return;
    var sel = key==='style'?'.av-style':key==='variant'?'.av-color':key==='font'?'.av-font':null;
    if (sel) body.querySelectorAll(sel).forEach(function(el){ el.classList.toggle('on', String(el.dataset.v)===String(val)); });
    TotAuth._avPreview();
    if (c.onChange) c.onChange(c.state);
  },
  avToggleInitials: function() {
    var c = TotAuth._avCtx; if (!c) return;
    c.state.showInitials = !c.state.showInitials;
    var body = document.getElementById(c.bodyId); if (!body) return;
    var sw = body.querySelector('.av-sw-init'); if (sw) sw.classList.toggle('on', c.state.showInitials);
    body.querySelectorAll('.av-fonts-lbl,.tav-fonts').forEach(function(el){ el.style.display = c.state.showInitials ? '' : 'none'; });
    TotAuth._avPreview();
    if (c.onChange) c.onChange(c.state);
  },
  avTogglePersonalize: function(bodyId) {
    var b = document.getElementById(bodyId); if (b) b.classList.toggle('open');
  },
  // Recalcula iniciales + semilla del avatar desde los campos de identidad y
  // repinta el preview en vivo (sin cerrar el perfil).
  _avSyncIdentity: function(firstId, lastId, userId) {
    var c = TotAuth._avCtx; if (!c || !window.TotAvatar) return;
    var fv = function(id){ var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    var first = fv(firstId), last = fv(lastId), user = fv(userId);
    c.state.seed = user || first || 'TOT';
    c.state.initials = TotAvatar.initialsFrom(first || user || '', last || '');
    var body = document.getElementById(c.bodyId);
    if (body) {
      var lbl = body.querySelector('.tav-toggle-lbl');
      if (lbl) lbl.textContent = 'Mostrar iniciales' + (c.state.initials ? ' (' + c.state.initials + ')' : '');
    }
    TotAuth._avPreview();
  },
  // Engancha oninput (idempotente) en los campos de identidad del perfil.
  _avWatchIdentity: function(firstId, lastId, userId) {
    [firstId, lastId, userId].forEach(function(id) {
      var e = document.getElementById(id); if (!e) return;
      e.oninput = function(){ TotAuth._avSyncIdentity(firstId, lastId, userId); };
    });
  },
  _saveAvatarFields: function(st) {
    var u = window._totCurrentUser; if (!u) return;
    u.avatarStyle = st.style; u.avatarVariant = st.variant;
    u.avatarShowInitials = st.showInitials; u.avatarFont = st.font;
    window._totCurrentUser = u;
    saveUserDoc(u.uid, { avatarStyle: st.style, avatarVariant: st.variant, avatarShowInitials: st.showInitials, avatarFont: st.font });
    TotAuth._syncPublicAvatar(u);
    TotAuth._updateBtn();
  },

  // Escribe la FUENTE ÚNICA pública del avatar (avatars/{uid}), que las fichas
  // leen en vivo para pintar el avatar actual del usuario en todos los
  // comentarios y rankings, sin depender de la copia congelada de cada
  // comentario (que es inmutable). Best-effort, no bloquea el guardado.
  _syncPublicAvatar: async function(u) {
    if (!u || !u.uid) return;
    try {
      var initials = window.TotAvatar ? TotAvatar.initialsFrom(u.firstName || u.username || '', u.lastName || '') : '';
      await setDoc(doc(db, 'avatars', u.uid), {
        seed:    String(u.username || '').slice(0, 40),
        style:   u.avatarStyle || 'aura',
        variant: typeof u.avatarVariant === 'number' ? u.avatarVariant : 0,
        font:    u.avatarFont || 'helv',
        show:    u.avatarShowInitials !== false,
        init:    String(initials || '').slice(0, 3),
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (e) { /* best-effort */ }
  },

  _updateBtn: function() {
    var u = window._totCurrentUser;
    var btn    = document.getElementById('tot-user-btn');
    var letter = document.getElementById('tot-avatar-letter');
    var ddOut  = document.getElementById('tot-dd-out');
    var ddIn   = document.getElementById('tot-dd-in');
    if (u) {
      btn.classList.add('logged-in');
      var navCv = document.getElementById('tot-avatar-canvas');
      if (window.TotAvatar && navCv) TotAvatar.render(navCv, TotAuth._avOpts(TotAuth._avStateFrom(u), 33, 'hover'));
      else letter.textContent = (u.username || '?')[0].toUpperCase();
      ddOut.style.display = 'none'; ddIn.style.display = 'block';
      document.getElementById('tot-dd-uname').textContent = '@' + (u.username || '');
      document.getElementById('tot-dd-fan').textContent = u.fanNum || '';
      var memberCta    = document.getElementById('tot-dd-member-cta');
      var memberStatus = document.getElementById('tot-dd-member-status');
      if (u.isMember) {
        if (memberCta) memberCta.style.display = 'none';
        if (memberStatus) { memberStatus.style.display='block'; memberStatus.classList.add('show'); }
      } else {
        if (memberCta) memberCta.style.display = 'flex';
        if (memberStatus) memberStatus.style.display = 'none';
      }
      var wm = document.getElementById('inicio-welcome-msg');
      if (wm) wm.textContent = 'Hola, @' + u.username;
      var wa = document.getElementById('inicio-auth-area');
      var wi = document.getElementById('inicio-welcome');
      if (wa && wi) { wa.style.display='none'; wi.style.display='flex'; }
    } else {
      btn.classList.remove('logged-in'); letter.textContent = '?';
      var navCv2 = document.getElementById('tot-avatar-canvas');
      if (navCv2 && navCv2._totAvatarStop) navCv2._totAvatarStop();
      ddOut.style.display = 'block'; ddIn.style.display = 'none';
      var wa2 = document.getElementById('inicio-auth-area');
      var wi2 = document.getElementById('inicio-welcome');
      if (wa2 && wi2) { wa2.style.display='block'; wi2.style.display='none'; }
    }
  }
};

// Escape closes modal
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Escape') return;
  if (document.getElementById('tot-reg-backdrop').classList.contains('open')) TotAuth.closeRegister();
  else if (document.getElementById('tot-log-backdrop').classList.contains('open')) TotAuth.closeLogin();
  else if (document.getElementById('tot-prof-backdrop').classList.contains('open')) TotAuth.closeProfile();
});

})();
