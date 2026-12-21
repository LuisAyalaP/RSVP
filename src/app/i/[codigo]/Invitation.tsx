"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import type { InvitacionPublica } from "@/lib/types";
import "./invitation.css";

const MX_TZ = "America/Mexico_City";

function initialesMonograma(nombres: string): string {
  // "Ana y Diego" -> "A·D"; "Ana & Diego" -> "A·D"
  const partes = nombres
    .split(/\s+(?:y|e|&)\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const inis = (partes.length >= 2 ? partes : nombres.split(/\s+/))
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase());
  return inis.join("\u00B7");
}

function fechaCorta(iso: string): string {
  const d = new Date(iso);
  const p = new Intl.DateTimeFormat("es-MX", {
    timeZone: MX_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("day")} \u00B7 ${get("month")} \u00B7 ${get("year")}`;
}

function fechaLarga(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: MX_TZ,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

function useCountdown(iso: string) {
  const target = useMemo(() => new Date(iso).getTime(), [iso]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, target - now);
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return { d, h, m, s };
}

const PALETA_DEFAULT = ["#4a5235", "#8a9663", "#c9b07a", "#e4dcc8", "#b98c6a"];
const ITINERARIO_DEFAULT = [
  { hora: "15:00", texto: "Llegada" },
  { hora: "16:00", texto: "Ceremonia" },
  { hora: "17:00", texto: "Brindis" },
  { hora: "18:30", texto: "Cena" },
  { hora: "21:00", texto: "Fiesta" },
];

type Paso = "choose" | "yes" | "no" | "done-yes" | "done-no" | "cerrado";

export default function Invitation({
  data,
  codigo,
}: {
  data: InvitacionPublica;
  codigo: string;
}) {
  const { evento } = data;
  const dis = evento.diseno ?? {};
  const [opened, setOpened] = useState(false);
  const cd = useCountdown(evento.fecha_evento);

  const monograma = initialesMonograma(evento.nombres_anfitriones);
  const anfitriones = evento.nombres_anfitriones;
  const hashtag = dis.hashtag ?? "";

  // Estado inicial del formulario según lo ya respondido.
  const pasoInicial: Paso = (() => {
    if (data.estado === "confirmada") return "done-yes";
    if (data.estado === "declinada") return "done-no";
    if (data.estado === "cancelada") return "choose";
    if (!data.plazo_abierto) return "cerrado";
    return "choose";
  })();

  const [paso, setPaso] = useState<Paso>(pasoInicial);
  const [seats, setSeats] = useState(() =>
    Math.min(data.lugares_confirmados || 2, data.lugares_maximos),
  );
  const [confirmados, setConfirmados] = useState(data.lugares_confirmados);
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supabase = useMemo(() => createClient(), []);
  const max = data.lugares_maximos;

  async function confirmar() {
    setEnviando(true);
    setError(null);
    const { error } = await supabase.rpc("rsvp_confirmar", {
      p_codigo: codigo,
      p_lugares: seats,
      p_mensaje: mensaje.trim() || null,
    });
    setEnviando(false);
    if (error) {
      setError("No pudimos guardar tu confirmación. Inténtalo de nuevo.");
      return;
    }
    setConfirmados(seats);
    setPaso("done-yes");
  }

  async function declinar() {
    setEnviando(true);
    setError(null);
    const { error } = await supabase.rpc("rsvp_declinar", {
      p_codigo: codigo,
      p_mensaje: mensaje.trim() || null,
    });
    setEnviando(false);
    if (error) {
      setError("No pudimos guardar tu respuesta. Inténtalo de nuevo.");
      return;
    }
    setPaso("done-no");
  }

  async function cancelar() {
    setEnviando(true);
    setError(null);
    const { error } = await supabase.rpc("rsvp_cancelar", { p_codigo: codigo });
    setEnviando(false);
    if (error) {
      setError("No pudimos cancelar. Inténtalo de nuevo.");
      return;
    }
    setConfirmados(0);
    setPaso("done-no");
  }

  const bgFoto = (url?: string | null): CSSProperties =>
    url ? { backgroundImage: `url(${url})` } : {};

  const cer = dis.ceremonia ?? {};
  const rec = dis.recepcion ?? {};
  const vest = dis.vestimenta ?? {};
  const paleta = vest.paleta?.length ? vest.paleta : PALETA_DEFAULT;
  const itinerario = dis.itinerario?.length ? dis.itinerario : ITINERARIO_DEFAULT;
  const galeria = dis.galeria ?? [];

  return (
    <div className="inv-root">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="paperGrain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </svg>

      <div className="inv-wrap">
        {/* INTRO — sobre animado */}
        <div className={`intro ${opened ? "is-open" : ""}`} aria-hidden={opened}>
          <div className={`env ${opened ? "is-open" : ""}`}>
            <div className="paper">
              <svg className="grain" preserveAspectRatio="none" aria-hidden="true"><rect width="100%" height="100%" filter="url(#paperGrain)" /></svg>
            </div>
            <svg className="emb" style={{ top: 16, left: 20, width: 76, height: 76 }} viewBox="0 0 76 76"><path d="M38 66 C38 44 22 40 15 22 M38 57 C38 44 53 42 62 26 M38 48 C38 37 28 33 24 22" /><circle cx="38" cy="15" r="6.5" /></svg>
            <svg className="emb" style={{ bottom: 16, right: 20, width: 76, height: 76 }} viewBox="0 0 76 76"><path d="M38 10 C38 32 54 36 61 54 M38 19 C38 32 23 34 14 50 M38 28 C38 39 48 43 52 54" /><circle cx="38" cy="61" r="6.5" /></svg>

            <div className="pocket">
              <svg className="grain" preserveAspectRatio="none" aria-hidden="true"><rect width="100%" height="100%" filter="url(#paperGrain)" /></svg>
            </div>
            <svg className="crease" viewBox="0 0 310 214" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 L155 94 L310 0 M0 214 L155 94 L310 214" /></svg>

            <div className={`flap ${opened ? "is-open" : ""}`}>
              <div className="edge"></div>
              <svg className="grain" preserveAspectRatio="none" aria-hidden="true"><rect width="100%" height="100%" filter="url(#paperGrain)" /></svg>
            </div>

            <button
              className={`seal ${opened ? "is-open" : ""}`}
              onClick={() => setOpened(true)}
              aria-label="Tocar el sello para abrir la invitación"
            >
              <div className="ring"></div>
              <svg className="grain" preserveAspectRatio="none" aria-hidden="true"><rect width="100%" height="100%" filter="url(#paperGrain)" /></svg>
              <span>{monograma}</span>
            </button>

            <div className={`whiteout ${opened ? "is-open" : ""}`}></div>
          </div>

          <div className={`hint ${opened ? "is-open" : ""}`}>
            <div className="lbl">Toca el sello para abrir</div>
          </div>

          <svg className="grain" preserveAspectRatio="none" aria-hidden="true" style={{ opacity: 0.06 }}><rect width="100%" height="100%" filter="url(#paperGrain)" /></svg>
        </div>

        {/* HERO */}
        <div className="hero">
          <div className="ph" style={bgFoto(dis.foto_portada_url)}>{dis.foto_portada_url ? "" : "Foto de la pareja"}</div>
          <div className="veil"></div>
          <div className="lbl" style={{ color: "#f0ecdd" }}>Nos casamos</div>
          <div className="script" style={{ color: "#fff", fontSize: 62, lineHeight: 0.9, margin: "6px 0 2px" }}>{anfitriones}</div>
          <div style={{ fontSize: 13, letterSpacing: 4 }}>{fechaCorta(evento.fecha_evento)}</div>
          <div className="flour" style={{ color: "#e6e2cf", marginTop: 8 }}>⟶ ✿ ⟵</div>
        </div>

        {/* MUSIC PLAYER */}
        {(dis.cancion?.titulo || dis.cancion?.artista) && (
          <div className="player">
            <button aria-label="Reproducir canción" style={{ flex: "none", width: 42, height: 42, borderRadius: "50%", background: "#6E7A4F", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="#F3EFE4"><path d="M4 3l9 5-9 5z" /></svg>
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="serif" style={{ fontSize: 16, color: "#4a5235" }}>{dis.cancion?.titulo}</div>
              <div style={{ fontSize: 11, color: "#9aa07c" }}>{dis.cancion?.artista}</div>
              <div className="bar"></div>
            </div>
          </div>
        )}

        {/* COUNTDOWN */}
        <div className="sec" style={{ paddingTop: 40 }}>
          <div className="lbl">Cuenta regresiva</div>
          <div className="cd">
            <div><b>{cd.d}</b><small>Días</small></div>
            <div><b>{String(cd.h).padStart(2, "0")}</b><small>Horas</small></div>
            <div><b>{String(cd.m).padStart(2, "0")}</b><small>Min</small></div>
            <div><b>{String(cd.s).padStart(2, "0")}</b><small>Seg</small></div>
          </div>
        </div>

        {/* CEREMONY */}
        <div className="sec" style={{ paddingTop: 8 }}>
          <svg className="ic" viewBox="0 0 24 24"><path d="M12 2v4M10 4h4M4 22v-9l8-5 8 5v9M9 22v-5a3 3 0 0 1 6 0v5" /></svg>
          <div className="serif" style={{ fontSize: 27, fontStyle: "italic", marginTop: 10, color: "#4a5235" }}>Ceremonia</div>
          {cer.hora && <div style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 20, color: "#5c6642", marginTop: 4 }}>{cer.hora}</div>}
          <div className="lbl" style={{ marginTop: 8 }}>{cer.lugar ?? evento.lugar ?? ""}</div>
          {(cer.zona || evento.direccion) && <div style={{ fontSize: 13, color: "#8d856b", marginTop: 4 }}>{cer.zona ?? evento.direccion}</div>}
          <div style={{ marginTop: 18 }}><a href="#rsvp" className="btn-o">Ver detalles</a></div>
          <div className="flour" style={{ marginTop: 26 }}>⟶ ✿ ⟵</div>
        </div>

        {/* RECEPTION */}
        {(rec.hora || rec.lugar) && (
          <div className="sec" style={{ paddingTop: 8 }}>
            <svg className="ic" viewBox="0 0 24 24"><path d="M8 3l1 7a3 3 0 0 0 6 0l1-7M8 3h8M7 21h10M12 13v8M9 6h6" /></svg>
            <div className="serif" style={{ fontSize: 27, fontStyle: "italic", marginTop: 10, color: "#4a5235" }}>Recepción</div>
            {rec.hora && <div style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 20, color: "#5c6642", marginTop: 4 }}>{rec.hora}</div>}
            <div className="lbl" style={{ marginTop: 8 }}>{rec.lugar}</div>
            {rec.zona && <div style={{ fontSize: 13, color: "#8d856b", marginTop: 4 }}>{rec.zona}</div>}
            <div style={{ marginTop: 18 }}><a href="#rsvp" className="btn-o">Ver detalles</a></div>
          </div>
        )}

        {/* PHOTO */}
        <div className="ph" style={{ height: 300, ...bgFoto(dis.foto_media_url) }}>{dis.foto_media_url ? "" : "Foto de la pareja"}</div>

        {/* ITINERARY */}
        <div className="sec panel">
          <div className="lbl">El gran día</div>
          <div className="serif" style={{ fontSize: 30, fontStyle: "italic", margin: "4px 0 22px" }}>Itinerario</div>
          <div className="tl">
            {itinerario.map((it, i) => (
              <div className="tl-row" key={i}>
                <svg className="ic-sm" style={{ stroke: "#c6ce9f" }} viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></svg>
                <div><b style={{ color: "#f1efe0" }}>{it.hora}</b> · {it.texto}</div>
              </div>
            ))}
          </div>
          {(vest.texto || paleta) && (
            <>
              <div className="rule" style={{ background: "#6b744a", marginTop: 28 }}></div>
              <div className="lbl" style={{ marginTop: 22 }}>Código de vestimenta</div>
              {vest.texto && <div className="script" style={{ color: "#e9e7d2", fontSize: 34, marginTop: 2 }}>{vest.texto}</div>}
              <div className="pal">
                {paleta.map((c, i) => <i key={i} style={{ background: c }}></i>)}
              </div>
            </>
          )}
        </div>

        {/* GALLERY */}
        {galeria.length > 0 && (
          <div className="sec">
            <div className="lbl">Galería</div>
            <div className="serif" style={{ fontSize: 28, fontStyle: "italic", color: "#4a5235", marginTop: 4 }}>Nuestros momentos</div>
            <div className="gal">
              {galeria.slice(0, 4).map((url, i) => (
                <div className="ph" key={i} style={bgFoto(url)}></div>
              ))}
            </div>
          </div>
        )}

        {/* HASHTAG */}
        {hashtag && (
          <div className="sec" style={{ background: "#e9e4d4", paddingTop: 44 }}>
            <svg className="ic" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="#6E7A4F" stroke="none" /></svg>
            <div className="serif" style={{ fontSize: 24, fontStyle: "italic", color: "#4a5235", marginTop: 10 }}>Comparte la foto</div>
            <div style={{ fontSize: 13, color: "#8d856b", marginTop: 6, maxWidth: 260, marginLeft: "auto", marginRight: "auto" }}>Ayúdanos a capturar el día etiquetando tus fotos</div>
            <div className="script" style={{ fontSize: 36, marginTop: 10 }}>{hashtag}</div>
          </div>
        )}

        {/* GIFT */}
        {dis.regalos && (dis.regalos.descripcion || dis.regalos.url) && (
          <div className="sec panel" style={{ paddingTop: 48 }}>
            <svg className="ic" style={{ stroke: "#c6ce9f" }} viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="13" rx="1" /><path d="M3 12h18M12 8v13M12 8S10 3 7.5 4 9 8 12 8 14 3 16.5 4 12 8 12 8" /></svg>
            <div className="serif" style={{ fontSize: 26, fontStyle: "italic", marginTop: 10 }}>Mesa de regalos</div>
            <div style={{ fontSize: 13, color: "#cdd1b4", marginTop: 8, maxWidth: 280, marginLeft: "auto", marginRight: "auto" }}>{dis.regalos.descripcion ?? "Tu presencia es nuestro mejor regalo."}</div>
            {dis.regalos.url && <div style={{ marginTop: 18 }}><a href={dis.regalos.url} className="btn" target="_blank" rel="noreferrer">Ver mesa de regalos</a></div>}
          </div>
        )}

        {/* RSVP — formulario conectado */}
        <div className="sec" id="rsvp" style={{ paddingTop: 50 }}>
          <div className="lbl">Confirmación de asistencia</div>
          <div className="serif" style={{ fontSize: 30, fontStyle: "italic", color: "#4a5235", margin: "4px 0 6px" }}>¿Nos acompañas?</div>
          {evento.cierre_confirmaciones && (
            <div style={{ fontSize: 13, color: "#8d856b" }}>Confirma antes del {fechaLarga(evento.cierre_confirmaciones)}</div>
          )}

          <div className="rsvp-box">
            {paso === "choose" && (
              <>
                <div className="serif" style={{ fontSize: 24, fontStyle: "italic", color: "#4a5235", marginTop: 18 }}>Hola, {data.nombre_mostrar}</div>
                <div style={{ fontSize: 13.5, color: "#8d856b", marginTop: 8, lineHeight: 1.5 }}>Reservamos un lugar especial para ti.<br />¿Nos acompañas en nuestro gran día?</div>
                <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12, textAlign: "center" }}>
                  <button className="btn-f" onClick={() => setPaso("yes")}>Sí, ahí estaré</button>
                  <button className="btn-of" onClick={() => setPaso("no")}>No podré asistir</button>
                </div>
              </>
            )}

            {paso === "yes" && (
              <>
                <div className="serif" style={{ fontSize: 24, fontStyle: "italic", color: "#4a5235", marginTop: 18 }}>¡Qué alegría!</div>
                <div className="card">
                  <label style={{ display: "block", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "#8a9268", margin: "0 0 6px", textAlign: "center" }}>¿Cuántas personas asistirán?</label>
                  <div className="step">
                    <button type="button" onClick={() => setSeats((s) => Math.max(1, s - 1))} disabled={seats <= 1} aria-label="Quitar un lugar">−</button>
                    <span className="num">{seats}</span>
                    <button type="button" onClick={() => setSeats((s) => Math.min(max, s + 1))} disabled={seats >= max} aria-label="Agregar un lugar">+</button>
                  </div>
                  <div className="seats-cap">Tienes hasta {max} {max === 1 ? "lugar" : "lugares"} reservado{max === 1 ? "" : "s"}</div>
                  <div style={{ marginTop: 22 }}>
                    <label style={{ display: "block", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "#8a9268", margin: "0 0 6px" }}>Mensaje para los novios (opcional)</label>
                    <textarea rows={2} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Déjales unas palabras" aria-label="Mensaje para los novios" style={{ width: "100%", border: "none", borderBottom: "1px solid #cdc6af", background: "transparent", padding: "9px 2px", fontFamily: "'Jost'", fontSize: 15, color: "#3a3d33", outline: "none", resize: "none" }} />
                  </div>
                </div>
                {error && <div className="err">{error}</div>}
                <div style={{ marginTop: 18 }}><button className="btn-f" onClick={confirmar} disabled={enviando}>{enviando ? "Enviando…" : "Enviar confirmación"}</button></div>
                <button className="link" onClick={() => { setError(null); setPaso("choose"); }}>← Volver</button>
              </>
            )}

            {paso === "no" && (
              <>
                <div className="serif" style={{ fontSize: 24, fontStyle: "italic", color: "#4a5235", marginTop: 18 }}>Te vamos a extrañar</div>
                <div className="card">
                  <div style={{ fontSize: 13.5, color: "#8d856b", lineHeight: 1.5 }}>Lamentamos que no puedas acompañarnos. Si quieres, déjales un mensaje:</div>
                  <div style={{ marginTop: 16 }}>
                    <label style={{ display: "block", fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "#8a9268", margin: "0 0 6px" }}>Mensaje para los novios (opcional)</label>
                    <textarea rows={3} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Déjales unas palabras" aria-label="Mensaje para los novios" style={{ width: "100%", border: "none", borderBottom: "1px solid #cdc6af", background: "transparent", padding: "9px 2px", fontFamily: "'Jost'", fontSize: 15, color: "#3a3d33", outline: "none", resize: "none" }} />
                  </div>
                </div>
                {error && <div className="err">{error}</div>}
                <div style={{ marginTop: 18 }}><button className="btn-f" onClick={declinar} disabled={enviando}>{enviando ? "Enviando…" : "Enviar respuesta"}</button></div>
                <button className="link" onClick={() => { setError(null); setPaso("choose"); }}>← Volver</button>
              </>
            )}

            {paso === "done-yes" && (
              <div style={{ marginTop: 30 }}>
                <div className="ok"><svg width="30" height="30" viewBox="0 0 24 24" style={{ stroke: "#F3EFE4", strokeWidth: 2, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }}><path d="M5 12l4.5 4.5L19 7" /></svg></div>
                <div className="serif" style={{ fontSize: 30, fontStyle: "italic", color: "#4a5235", marginTop: 18 }}>¡Confirmado!</div>
                <div style={{ fontSize: 14, color: "#8d856b", marginTop: 10, lineHeight: 1.55 }}>Guardamos {confirmados} {confirmados === 1 ? "lugar" : "lugares"}. Nos vemos pronto para celebrar juntos.</div>
                <div className="flour" style={{ marginTop: 20 }}>⟶ ✿ ⟵</div>
                <div className="script" style={{ fontSize: 30, marginTop: 4 }}>Con cariño, {anfitriones}</div>
                {error && <div className="err">{error}</div>}
                {data.plazo_abierto ? (
                  <button className="link" onClick={() => { setError(null); setPaso("choose"); }} style={{ marginTop: 22 }}>Cambiar mi respuesta</button>
                ) : (
                  <button className="link" onClick={cancelar} disabled={enviando} style={{ marginTop: 22 }}>{enviando ? "Cancelando…" : "Cancelar mi asistencia"}</button>
                )}
              </div>
            )}

            {paso === "done-no" && (
              <div style={{ marginTop: 30 }}>
                <div className="ok" style={{ background: "#b7bfa0" }}><svg width="26" height="26" viewBox="0 0 24 24" style={{ stroke: "#F3EFE4", strokeWidth: 2, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" }}><path d="M5 12l4.5 4.5L19 7" /></svg></div>
                <div className="serif" style={{ fontSize: 28, fontStyle: "italic", color: "#4a5235", marginTop: 18 }}>Gracias por avisarnos</div>
                <div style={{ fontSize: 14, color: "#8d856b", marginTop: 10, lineHeight: 1.55 }}>Te vamos a extrañar. Gracias por tomarte un momento para responder.</div>
                <div className="flour" style={{ marginTop: 20 }}>⟶ ✿ ⟵</div>
                {data.plazo_abierto && <button className="link" onClick={() => { setError(null); setPaso("choose"); }} style={{ marginTop: 14 }}>Cambiar mi respuesta</button>}
              </div>
            )}

            {paso === "cerrado" && (
              <div className="card" style={{ marginTop: 22, textAlign: "center" }}>
                <div style={{ fontSize: 14, color: "#8d856b", lineHeight: 1.55 }}>Las confirmaciones para este evento ya están cerradas. Si necesitas avisar un cambio, contacta directamente a los anfitriones.</div>
              </div>
            )}
          </div>
        </div>

        {/* GUEST INFO */}
        {(dis.transporte || dis.hospedaje) && (
          <div className="sec" style={{ background: "#e9e4d4", textAlign: "left", paddingTop: 44 }}>
            <div className="lbl" style={{ textAlign: "center" }}>Información para invitados</div>
            <div className="info" style={{ marginTop: 22 }}>
              {dis.transporte && (
                <div className="info-row">
                  <svg className="ic-sm" style={{ flex: "none" }} viewBox="0 0 24 24"><path d="M3 13l2-5h14l2 5v5h-3M3 18v-5m0 5h3m12 0H9m-3 0a2 2 0 1 0 0 .01M18 18a2 2 0 1 0 0 .01" /></svg>
                  <div><b style={{ color: "#4a5235" }}>Transporte</b><div style={{ fontSize: 12.5, color: "#8d856b" }}>{dis.transporte}</div></div>
                </div>
              )}
              {dis.hospedaje && (
                <div className="info-row">
                  <svg className="ic-sm" style={{ flex: "none" }} viewBox="0 0 24 24"><path d="M3 18v-6a2 2 0 0 1 2-2h11a3 3 0 0 1 3 3v5M3 14h18M3 18h18M6 10V8a1 1 0 0 1 1-1h3" /></svg>
                  <div><b style={{ color: "#4a5235" }}>Hospedaje</b><div style={{ fontSize: 12.5, color: "#8d856b" }}>{dis.hospedaje}</div></div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* QUOTE */}
        {dis.quote && (
          <div className="sec" style={{ padding: "56px 30px" }}>
            <div className="flour">❝</div>
            <div className="quote">{dis.quote}</div>
            <div className="flour" style={{ marginTop: 18 }}>⟶ ✿ ⟵</div>
            <div className="script" style={{ fontSize: 30, marginTop: 10 }}>{anfitriones}</div>
          </div>
        )}
      </div>
    </div>
  );
}
