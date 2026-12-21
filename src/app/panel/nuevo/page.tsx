"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

// CDMX es UTC-6 fijo (sin horario de verano). Convierte el valor de
// datetime-local (hora de pared) a un ISO con offset de México.
function aIsoMexico(valorLocal: string): string {
  // "2026-05-16T16:00" -> "2026-05-16T16:00:00-06:00"
  const conSeg = valorLocal.length === 16 ? `${valorLocal}:00` : valorLocal;
  return `${conSeg}-06:00`;
}

export default function NuevoEvento() {
  const router = useRouter();
  const [form, setForm] = useState({
    nombre: "",
    nombres_anfitriones: "",
    fecha_evento: "",
    lugar: "",
    direccion: "",
    maps_url: "",
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("eventos")
      .insert({
        nombre: form.nombre,
        nombres_anfitriones: form.nombres_anfitriones,
        fecha_evento: aIsoMexico(form.fecha_evento),
        lugar: form.lugar || null,
        direccion: form.direccion || null,
        maps_url: form.maps_url || null,
      })
      .select("id")
      .single();

    if (error || !data) {
      setGuardando(false);
      setError(error?.message ?? "No pudimos crear el evento.");
      return;
    }
    router.push(`/panel/${data.id}`);
    router.refresh();
  }

  return (
    <>
      <div style={{ marginBottom: 14 }}>
        <Link href="/panel">← Eventos</Link>
      </div>
      <h1>Nuevo evento</h1>
      <p className="sub">Los datos básicos. Las fechas de confirmación se prellenan solas y las puedes ajustar después.</p>

      <form className="card" onSubmit={crear} style={{ maxWidth: 620 }}>
        <div className="field">
          <label>Nombre del evento *</label>
          <input value={form.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Boda Ana &amp; Diego" required />
        </div>
        <div className="field">
          <label>Anfitriones (como se muestran) *</label>
          <input value={form.nombres_anfitriones} onChange={(e) => set("nombres_anfitriones", e.target.value)} placeholder="Ana &amp; Diego" required />
        </div>
        <div className="field">
          <label>Fecha y hora del evento *</label>
          <input type="datetime-local" value={form.fecha_evento} onChange={(e) => set("fecha_evento", e.target.value)} required />
        </div>
        <div className="grid2">
          <div className="field">
            <label>Lugar</label>
            <input value={form.lugar} onChange={(e) => set("lugar", e.target.value)} placeholder="Hacienda San Gabriel" />
          </div>
          <div className="field">
            <label>Dirección</label>
            <input value={form.direccion} onChange={(e) => set("direccion", e.target.value)} placeholder="El Marqués, Querétaro" />
          </div>
        </div>
        <div className="field">
          <label>Link de Google Maps</label>
          <input value={form.maps_url} onChange={(e) => set("maps_url", e.target.value)} placeholder="https://maps.google.com/…" />
        </div>

        {error && <div className="error">{error}</div>}

        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" disabled={guardando}>{guardando ? "Creando…" : "Crear evento"}</button>
          <Link href="/panel" className="btn-ghost">Cancelar</Link>
        </div>
      </form>
    </>
  );
}
