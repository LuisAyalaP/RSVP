"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { DisenoEvento } from "@/lib/types";

const BUCKET = "invitaciones";

// ---------- subida de fotos a Supabase Storage ----------
function FotoInput({
  eventoId,
  campo,
  url,
  onChange,
}: {
  eventoId: string;
  campo: string;
  url?: string | null;
  onChange: (url: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubiendo(true);
    setErr(null);
    const supabase = createClient();
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${eventoId}/${campo}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    if (error) {
      setErr(error.message.includes("Bucket not found") ? "Falta crear el almacenamiento de fotos (corre el SQL de storage)." : error.message);
      setSubiendo(false);
      return;
    }
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    onChange(data.publicUrl);
    setSubiendo(false);
    if (ref.current) ref.current.value = "";
  }

  return (
    <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
      <div
        style={{
          width: 72, height: 72, borderRadius: 8, border: "1px solid var(--line)", flex: "none",
          background: url ? `center/cover no-repeat url(${url})` : "#eee9dd",
          display: "flex", alignItems: "center", justifyContent: "center", color: "var(--muted)", fontSize: 11,
        }}
      >
        {url ? "" : "sin foto"}
      </div>
      <div>
        <input ref={ref} type="file" accept="image/*" onChange={onFile} style={{ display: "none" }} />
        <button type="button" className="btn-o btn-sm" onClick={() => ref.current?.click()} disabled={subiendo}>
          {subiendo ? "Subiendo…" : url ? "Cambiar foto" : "Subir foto"}
        </button>
        {url && <button type="button" className="btn-ghost" style={{ marginLeft: 8 }} onClick={() => onChange(null)}>Quitar</button>}
        {err && <div className="error" style={{ marginTop: 8 }}>{err}</div>}
      </div>
    </div>
  );
}

const PALETA_DEFAULT = ["#4a5235", "#8a9663", "#c9b07a", "#e4dcc8", "#b98c6a"];

export default function EditorInvitacion({
  eventoId,
  nombre,
  diseno,
  codigoPreview,
}: {
  eventoId: string;
  nombre: string;
  diseno: DisenoEvento;
  codigoPreview: string | null;
}) {
  const router = useRouter();
  const [d, setD] = useState<DisenoEvento>({
    ...diseno,
    cancion: diseno.cancion ?? {},
    ceremonia: diseno.ceremonia ?? {},
    recepcion: diseno.recepcion ?? {},
    vestimenta: diseno.vestimenta ?? {},
    regalos: diseno.regalos ?? {},
    itinerario: diseno.itinerario ?? [],
    galeria: diseno.galeria ?? [],
  });
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const up = (patch: Partial<DisenoEvento>) => setD((x) => ({ ...x, ...patch }));
  const paleta = d.vestimenta?.paleta?.length ? d.vestimenta.paleta : PALETA_DEFAULT;

  async function guardar() {
    setGuardando(true);
    setMsg(null);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.from("eventos").update({ diseno: d }).eq("id", eventoId);
    setGuardando(false);
    if (error) { setError(error.message); return; }
    setMsg("Invitación guardada.");
    router.refresh();
  }

  return (
    <>
      <div style={{ marginBottom: 14 }}><Link href={`/panel/${eventoId}`}>← {nombre}</Link></div>
      <div className="row">
        <div>
          <h1>Editar invitación</h1>
          <p className="sub" style={{ margin: 0 }}>Lo que pongas aquí se muestra en la invitación de tus invitados.</p>
        </div>
        <div className="spacer" />
        {codigoPreview && <a className="btn-o" href={`/i/${codigoPreview}`} target="_blank" rel="noreferrer">Ver invitación</a>}
      </div>

      <div className="note" style={{ marginTop: 16 }}>
        Los datos del evento (nombres, fecha, lugar) se editan en la pestaña del evento. Aquí va el <strong>contenido de la plantilla</strong>. Las secciones que dejes vacías no aparecen en la invitación.
      </div>

      {/* FOTOS */}
      <div className="card">
        <h2>Fotos</h2>
        <div className="field"><label>Foto de portada (hero)</label><FotoInput eventoId={eventoId} campo="portada" url={d.foto_portada_url} onChange={(u) => up({ foto_portada_url: u })} /></div>
        <div className="field"><label>Foto intermedia</label><FotoInput eventoId={eventoId} campo="media" url={d.foto_media_url} onChange={(u) => up({ foto_media_url: u })} /></div>
        <label>Galería (hasta 4)</label>
        <div className="grid2">
          {[0, 1, 2, 3].map((i) => (
            <FotoInput
              key={i}
              eventoId={eventoId}
              campo={`galeria-${i}`}
              url={d.galeria?.[i] ?? null}
              onChange={(u) => {
                const g = [...(d.galeria ?? [])];
                if (u) g[i] = u; else g.splice(i, 1);
                up({ galeria: g.filter(Boolean) });
              }}
            />
          ))}
        </div>
      </div>

      {/* MÚSICA */}
      <div className="card">
        <h2>Música</h2>
        <div className="grid2">
          <div className="field"><label>Título de la canción</label><input value={d.cancion?.titulo ?? ""} onChange={(e) => up({ cancion: { ...d.cancion, titulo: e.target.value } })} placeholder="Better Together" /></div>
          <div className="field"><label>Artista / subtítulo</label><input value={d.cancion?.artista ?? ""} onChange={(e) => up({ cancion: { ...d.cancion, artista: e.target.value } })} placeholder="Jack Johnson · nuestra canción" /></div>
        </div>
      </div>

      {/* CEREMONIA / RECEPCIÓN */}
      <div className="card">
        <h2>Ceremonia</h2>
        <div className="grid2">
          <div className="field"><label>Hora</label><input value={d.ceremonia?.hora ?? ""} onChange={(e) => up({ ceremonia: { ...d.ceremonia, hora: e.target.value } })} placeholder="16:00" /></div>
          <div className="field"><label>Lugar</label><input value={d.ceremonia?.lugar ?? ""} onChange={(e) => up({ ceremonia: { ...d.ceremonia, lugar: e.target.value } })} placeholder="Parroquia de San Gabriel" /></div>
        </div>
        <div className="field"><label>Zona / ciudad</label><input value={d.ceremonia?.zona ?? ""} onChange={(e) => up({ ceremonia: { ...d.ceremonia, zona: e.target.value } })} placeholder="Centro, Querétaro" /></div>
      </div>
      <div className="card">
        <h2>Recepción</h2>
        <div className="grid2">
          <div className="field"><label>Hora</label><input value={d.recepcion?.hora ?? ""} onChange={(e) => up({ recepcion: { ...d.recepcion, hora: e.target.value } })} placeholder="18:30" /></div>
          <div className="field"><label>Lugar</label><input value={d.recepcion?.lugar ?? ""} onChange={(e) => up({ recepcion: { ...d.recepcion, lugar: e.target.value } })} placeholder="Hacienda San Gabriel" /></div>
        </div>
        <div className="field"><label>Zona / ciudad</label><input value={d.recepcion?.zona ?? ""} onChange={(e) => up({ recepcion: { ...d.recepcion, zona: e.target.value } })} placeholder="El Marqués, Querétaro" /></div>
      </div>

      {/* ITINERARIO */}
      <div className="card">
        <h2>Itinerario</h2>
        {(d.itinerario ?? []).map((it, i) => (
          <div className="row" key={i} style={{ marginBottom: 8, gap: 8 }}>
            <input style={{ width: 110 }} value={it.hora} onChange={(e) => { const a = [...(d.itinerario ?? [])]; a[i] = { ...a[i], hora: e.target.value }; up({ itinerario: a }); }} placeholder="16:00" />
            <input value={it.texto} onChange={(e) => { const a = [...(d.itinerario ?? [])]; a[i] = { ...a[i], texto: e.target.value }; up({ itinerario: a }); }} placeholder="Ceremonia" />
            <button type="button" className="btn-ghost" onClick={() => { const a = [...(d.itinerario ?? [])]; a.splice(i, 1); up({ itinerario: a }); }}>Quitar</button>
          </div>
        ))}
        <button type="button" className="btn-o btn-sm" onClick={() => up({ itinerario: [...(d.itinerario ?? []), { hora: "", texto: "" }] })}>+ Agregar momento</button>
      </div>

      {/* VESTIMENTA */}
      <div className="card">
        <h2>Código de vestimenta</h2>
        <div className="field"><label>Texto</label><input value={d.vestimenta?.texto ?? ""} onChange={(e) => up({ vestimenta: { ...d.vestimenta, texto: e.target.value } })} placeholder="Formal de jardín" /></div>
        <label>Paleta de colores</label>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {paleta.map((c, i) => (
            <span key={i} className="row" style={{ gap: 4 }}>
              <input type="color" value={c} onChange={(e) => { const a = [...paleta]; a[i] = e.target.value; up({ vestimenta: { ...d.vestimenta, paleta: a } }); }} style={{ width: 42, height: 34, padding: 2 }} />
              <button type="button" className="btn-ghost" onClick={() => { const a = paleta.filter((_, j) => j !== i); up({ vestimenta: { ...d.vestimenta, paleta: a } }); }}>×</button>
            </span>
          ))}
          <button type="button" className="btn-o btn-sm" onClick={() => up({ vestimenta: { ...d.vestimenta, paleta: [...paleta, "#8a9663"] } })}>+ Color</button>
        </div>
      </div>

      {/* HASHTAG + REGALOS */}
      <div className="card">
        <h2>Hashtag y mesa de regalos</h2>
        <div className="field"><label>Hashtag</label><input value={d.hashtag ?? ""} onChange={(e) => up({ hashtag: e.target.value })} placeholder="#AnaYDiego" /></div>
        <div className="field"><label>Mesa de regalos — descripción</label><input value={d.regalos?.descripcion ?? ""} onChange={(e) => up({ regalos: { ...d.regalos, descripcion: e.target.value } })} placeholder="Tu presencia es nuestro mejor regalo…" /></div>
        <div className="field"><label>Mesa de regalos — link</label><input value={d.regalos?.url ?? ""} onChange={(e) => up({ regalos: { ...d.regalos, url: e.target.value || null } })} placeholder="https://…" /></div>
      </div>

      {/* INFO + QUOTE */}
      <div className="card">
        <h2>Información y frase</h2>
        <div className="field"><label>Transporte</label><textarea rows={2} value={d.transporte ?? ""} onChange={(e) => up({ transporte: e.target.value })} placeholder="Habrá shuttle desde…" /></div>
        <div className="field"><label>Hospedaje</label><textarea rows={2} value={d.hospedaje ?? ""} onChange={(e) => up({ hospedaje: e.target.value })} placeholder="Tarifa especial en…" /></div>
        <div className="field"><label>Frase / cita</label><textarea rows={3} value={d.quote ?? ""} onChange={(e) => up({ quote: e.target.value })} placeholder="En todo el mundo no hay un corazón para mí como el tuyo…" /></div>
      </div>

      {msg && <div className="ok-msg">{msg}</div>}
      {error && <div className="error">{error}</div>}

      <div className="row" style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "12px 0", borderTop: "1px solid var(--line)" }}>
        <button className="btn" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar invitación"}</button>
        {codigoPreview && <a className="btn-ghost" href={`/i/${codigoPreview}`} target="_blank" rel="noreferrer">Ver cómo queda</a>}
      </div>
    </>
  );
}
