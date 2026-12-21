"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/client";

const MX_TZ = "America/Mexico_City";

export type Evento = {
  id: string;
  nombre: string;
  nombres_anfitriones: string;
  fecha_evento: string;
  lugar: string | null;
  direccion: string | null;
  maps_url: string | null;
  inicio_confirmaciones: string | null;
  cierre_confirmaciones: string | null;
  fecha_envio: string | null;
  entrega_lista_festejados: string | null;
  estado: string;
  textos_mensajes: Record<string, string> | null;
};

export type Invitado = {
  id: string;
  nombre_mostrar: string;
  tipo: "familia" | "individual";
  lugares_maximos: number;
  lugares_confirmados: number;
  estado: string;
  telefono: string | null;
  codigo_pais: string;
  tiene_whatsapp: boolean;
  codigo_unico: string;
  mensaje_invitado: string | null;
};

// --- helpers de fecha (CDMX = UTC-6 fijo) -----------------------------------
function isoToLocalMx(iso: string | null): string {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: MX_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
function localMxToIso(v: string): string | null {
  if (!v) return null;
  const conSeg = v.length === 16 ? `${v}:00` : v;
  return `${conSeg}-06:00`;
}
function fechaLarga(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("es-MX", { timeZone: MX_TZ, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}
function normal(s: unknown): string {
  return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export default function EventoDetalle({ evento, invitados }: { evento: Evento; invitados: Invitado[] }) {
  const [tab, setTab] = useState<"resumen" | "invitados" | "fechas">("resumen");
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const stats = useMemo(() => {
    const by = (e: string) => invitados.filter((i) => i.estado === e).length;
    const personas = invitados.filter((i) => i.estado === "confirmada").reduce((a, i) => a + i.lugares_confirmados, 0);
    const diffMs = evento.cierre_confirmaciones ? new Date(evento.cierre_confirmaciones).getTime() - Date.now() : null;
    const dias = diffMs === null ? null : Math.max(0, Math.ceil(diffMs / 86400000));
    return {
      total: invitados.length,
      confirmados: by("confirmada"),
      declinados: by("declinada"),
      cancelados: by("cancelada"),
      pendientes: by("pendiente") + by("enviada"),
      sinResp: by("sin_respuesta"),
      personas,
      dias,
    };
  }, [invitados, evento.cierre_confirmaciones]);

  const linkDe = (i: Invitado) => `${origin}/i/${i.codigo_unico}`;

  return (
    <>
      <div style={{ marginBottom: 14 }}><Link href="/panel">← Eventos</Link></div>
      <div className="row">
        <div>
          <h1>{evento.nombre}</h1>
          <p className="sub" style={{ margin: 0 }}>
            {fechaLarga(evento.fecha_evento)} {evento.lugar ? `· ${evento.lugar}` : ""} · <span className={`chip ${evento.estado}`}>{evento.estado}</span>
          </p>
        </div>
        <div className="spacer" />
        <Link href={`/panel/${evento.id}/invitacion`} className="btn-o">Editar invitación</Link>
      </div>

      <div className="tabs" style={{ marginTop: 20 }}>
        <button className={`tab ${tab === "resumen" ? "active" : ""}`} onClick={() => setTab("resumen")}>Resumen</button>
        <button className={`tab ${tab === "invitados" ? "active" : ""}`} onClick={() => setTab("invitados")}>Invitados ({stats.total})</button>
        <button className={`tab ${tab === "fechas" ? "active" : ""}`} onClick={() => setTab("fechas")}>Fechas</button>
      </div>

      {tab === "resumen" && <Resumen evento={evento} invitados={invitados} stats={stats} />}
      {tab === "invitados" && <Invitados evento={evento} invitados={invitados} linkDe={linkDe} />}
      {tab === "fechas" && <Fechas evento={evento} />}
    </>
  );
}

// ======================== RESUMEN + EXPORT CSV =============================
function Resumen({
  evento,
  invitados,
  stats,
}: {
  evento: Evento;
  invitados: Invitado[];
  stats: { total: number; confirmados: number; declinados: number; cancelados: number; pendientes: number; sinResp: number; personas: number; dias: number | null };
}) {
  function exportarCSV() {
    const cab = ["Nombre", "Tipo", "Telefono", "Estado", "Lugares maximos", "Lugares confirmados", "Mensaje"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const filas = invitados.map((i) =>
      [i.nombre_mostrar, i.tipo, (i.telefono ? `${i.codigo_pais} ${i.telefono}` : ""), i.estado, i.lugares_maximos, i.lugares_confirmados, i.mensaje_invitado ?? ""].map(esc).join(","),
    );
    const csv = "\uFEFF" + [cab.map(esc).join(","), ...filas].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${evento.nombre.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-respuestas.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="stats" style={{ marginBottom: 18 }}>
        <div className="stat"><b>{stats.confirmados}</b><small>Confirmados</small></div>
        <div className="stat"><b>{stats.personas}</b><small>Personas</small></div>
        <div className="stat"><b>{stats.pendientes}</b><small>Pendientes</small></div>
        <div className="stat"><b>{stats.declinados}</b><small>No asisten</small></div>
        <div className="stat"><b>{stats.cancelados}</b><small>Cancelados</small></div>
        <div className="stat"><b>{stats.dias === null ? "—" : stats.dias}</b><small>Días para el cierre</small></div>
      </div>
      <div className="card">
        <div className="row">
          <div>
            <h2 style={{ marginBottom: 4 }}>Exportar respuestas</h2>
            <p className="sub" style={{ margin: 0 }}>Descarga la lista completa en CSV (se abre en Excel).</p>
          </div>
          <div className="spacer" />
          <button className="btn-o" onClick={exportarCSV} disabled={invitados.length === 0}>Descargar CSV</button>
        </div>
      </div>
    </>
  );
}

// ======================== INVITADOS: import + tabla =======================
type Nuevo = {
  nombre_mostrar: string;
  tipo: "familia" | "individual";
  lugares_maximos: number;
  telefono: string | null;
  codigo_pais: string;
  tiene_whatsapp: boolean;
  envio_manual: boolean;
  notas: string | null;
};

// ---- Compartir la plantilla de Excel (en blanco) con el cliente ----------
function CompartirPlantilla({ evento }: { evento: Evento }) {
  const [origin, setOrigin] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);

  const url = `${origin}/plantilla-invitados.xlsx`;
  const mensaje = `Hola, te comparto la plantilla para capturar tu lista de invitados de ${evento.nombre}. Descárgala, llénala y me la regresas: ${url}`;
  const wa = `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
  const mail = `mailto:?subject=${encodeURIComponent("Plantilla de lista de invitados")}&body=${encodeURIComponent(mensaje)}`;
  const puedeNativo = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function compartirArchivo() {
    setAviso(null);
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const file = new File([blob], "Plantilla lista de invitados.xlsx", { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Plantilla de invitados", text: mensaje });
      } else {
        await navigator.share({ title: "Plantilla de invitados", text: mensaje, url });
      }
    } catch {
      setAviso("No se pudo abrir el menú de compartir aquí. Usa WhatsApp, Correo o Descargar.");
    }
  }

  function copiar() {
    navigator.clipboard?.writeText(url);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  }

  return (
    <div className="card">
      <div className="row">
        <div>
          <h2 style={{ marginBottom: 4 }}>Plantilla para el cliente</h2>
          <p className="sub" style={{ margin: 0 }}>Comparte el Excel en blanco para que capture su lista.</p>
        </div>
        <div className="spacer" />
        <button className="btn-o" onClick={() => setAbierto((v) => !v)}>Compartir plantilla</button>
      </div>
      {abierto && (
        <>
          <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: "wrap" }}>
            {puedeNativo && <button className="btn btn-sm" onClick={compartirArchivo}>Compartir (celular)</button>}
            <a className="btn-o btn-sm" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>
            <a className="btn-o btn-sm" href={mail}>Correo</a>
            <a className="btn-o btn-sm" href={url} download>Descargar</a>
            <button className="btn-o btn-sm" onClick={copiar}>{copiado ? "¡Copiado!" : "Copiar link"}</button>
          </div>
          <p className="sub" style={{ margin: "10px 0 0", fontSize: 12 }}>
            WhatsApp y correo envían un <strong>link de descarga</strong> (no adjuntan el archivo). «Compartir (celular)» sí adjunta el Excel donde el dispositivo lo permite.
          </p>
          {aviso && <div className="error">{aviso}</div>}
        </>
      )}
    </div>
  );
}

function Invitados({ evento, invitados, linkDe }: { evento: Evento; invitados: Invitado[]; linkDe: (i: Invitado) => string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [importando, setImportando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportando(true);
    setMsg(null);
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      const ws = wb.getWorksheet("Lista de invitados") ?? wb.worksheets[0];
      if (!ws) throw new Error("El archivo no tiene hojas.");

      // Valor de celda a texto plano (exceljs puede devolver objetos).
      const cel = (r: number, c: number): string => {
        const v = ws.getRow(r).getCell(c).value as unknown;
        if (v === null || v === undefined) return "";
        if (typeof v === "object") {
          const o = v as { text?: string; result?: unknown; hyperlink?: string };
          return String(o.text ?? o.result ?? o.hyperlink ?? "");
        }
        return String(v);
      };

      // Construye filas (0-index) leyendo hasta 12 columnas.
      const NCOL = 12;
      const rows: string[][] = [];
      for (let r = 1; r <= ws.rowCount; r++) {
        const fila: string[] = [];
        for (let c = 1; c <= NCOL; c++) fila.push(cel(r, c));
        rows.push(fila);
      }
      if (rows.length < 2) throw new Error("La hoja no tiene filas de invitados.");

      // La plantilla trae un título combinado en la fila 1 y los encabezados en
      // la fila 2. Buscamos la fila de encabezados (la que contiene "nombre").
      const headerRow = rows.findIndex(
        (fila, idx) => idx < 15 && fila.some((c) => normal(c).includes("nombre")),
      );
      if (headerRow < 0) throw new Error("No encontré la fila de encabezados (con «Nombre a mostrar»).");

      const head = rows[headerRow].map(normal);
      const col = (...claves: string[]) => head.findIndex((h) => claves.some((c) => h.includes(c)));
      const iNombre = col("nombre a mostrar", "nombre");
      const iTipo = col("tipo");
      const iCupo = col("lugares");
      const iTel = col("telefono");
      const iPais = col("codigo de pais", "codigo de país", "pais");
      const iWa = col("whatsapp");
      const iNota = col("nota");
      if (iNombre < 0) throw new Error("No encontré la columna «Nombre a mostrar».");

      // Clave nombre+teléfono: distingue dos "Familia López" con teléfonos
      // distintos y no confunde a un invitado real con una fila de ejemplo.
      const key = (nombre: string, tel: string) => `${normal(nombre)}|${tel}`;
      // Filas de ejemplo exactas que trae la plantilla (nombre + teléfono).
      const EJEMPLOS = new Set([
        "familia perez lopez|5512345678",
        "laura gomez|5598765432",
        "john smith|2025550147",
      ]);
      // Evita duplicar al re-subir: compara contra los invitados ya existentes.
      const existentes = new Set(invitados.map((i) => key(i.nombre_mostrar, i.telefono ?? "")));

      const nuevos: Nuevo[] = [];
      let vacias = 0, sinTel = 0;
      const omitEjemplo: string[] = [], omitDup: string[] = [];
      for (let r = headerRow + 1; r < rows.length; r++) {
        const fila = rows[r];
        const nombre = (fila[iNombre] ?? "").trim();
        if (!nombre) { vacias++; continue; }
        const telDig = iTel >= 0 ? (fila[iTel] ?? "").replace(/\D/g, "") : "";
        const telefono = telDig.length === 10 ? telDig : null;
        const k = key(nombre, telefono ?? "");
        if (EJEMPLOS.has(k)) { omitEjemplo.push(nombre); continue; }
        if (existentes.has(k)) { omitDup.push(nombre); continue; }
        existentes.add(k);
        const tipo: "familia" | "individual" = normal(iTipo >= 0 ? fila[iTipo] : "").startsWith("indiv") ? "individual" : "familia";
        let cupo = iCupo >= 0 ? parseInt((fila[iCupo] ?? "").replace(/\D/g, ""), 10) : 1;
        if (!Number.isFinite(cupo) || cupo < 1) cupo = 1;
        if (cupo > 20) cupo = 20;
        if (tipo === "individual") cupo = 1;
        if (iTel >= 0 && telDig.length > 0 && telefono === null) sinTel++;
        let pais = iPais >= 0 ? (fila[iPais] ?? "").replace(/\D/g, "") : "";
        if (!pais) pais = "52";
        const waTxt = iWa >= 0 ? normal(fila[iWa]) : "";
        const tiene_whatsapp = waTxt === "no" ? false : true;
        const notas = iNota >= 0 ? ((fila[iNota] ?? "").trim() || null) : null;
        nuevos.push({ nombre_mostrar: nombre, tipo, lugares_maximos: cupo, telefono, codigo_pais: pais, tiene_whatsapp, envio_manual: !tiene_whatsapp, notas });
      }

      if (nuevos.length === 0) {
        const motivo = omitDup.length > 0 ? " (parece que ya estaban importados)" : omitEjemplo.length > 0 ? " (solo había filas de ejemplo)" : "";
        throw new Error(`No se importó ningún invitado nuevo${motivo}.`);
      }

      const supabase = createClient();
      const { error } = await supabase.from("invitaciones").insert(nuevos.map((n) => ({ ...n, evento_id: evento.id })));
      if (error) throw new Error(error.message);

      const resumen = (lista: string[]) => (lista.length <= 3 ? lista.join(", ") : `${lista.slice(0, 3).join(", ")} y ${lista.length - 3} más`);
      const extras: string[] = [];
      if (omitEjemplo.length) extras.push(`${omitEjemplo.length} de ejemplo (${resumen(omitEjemplo)})`);
      if (omitDup.length) extras.push(`${omitDup.length} ya existente(s) (${resumen(omitDup)})`);
      if (sinTel) extras.push(`${sinTel} sin teléfono válido (se importaron sin teléfono)`);
      if (vacias) extras.push(`${vacias} fila(s) vacía(s)`);
      setMsg(`Se importaron ${nuevos.length} invitado(s).${extras.length ? ` Se omitieron/ajustaron: ${extras.join("; ")}.` : ""}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos leer el archivo.");
    } finally {
      setImportando(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function copiar(texto: string, id: string) {
    navigator.clipboard?.writeText(texto);
    setCopiado(id);
    setTimeout(() => setCopiado((c) => (c === id ? null : c)), 1500);
  }

  function waUrl(i: Invitado): string | null {
    if (!i.telefono || !i.tiene_whatsapp) return null;
    const plantilla =
      evento.textos_mensajes?.recordatorio ??
      "Hola {nombre}, te recordamos confirmar tu asistencia a {evento}. Aquí está tu invitación: {link}";
    const texto = plantilla
      .replace("{nombre}", i.nombre_mostrar)
      .replace("{evento}", evento.nombre)
      .replace("{link}", linkDe(i));
    // México: WhatsApp usa 52 + 1 + 10 dígitos para celulares.
    const prefijo = i.codigo_pais === "52" ? "521" : i.codigo_pais;
    return `https://wa.me/${prefijo}${i.telefono}?text=${encodeURIComponent(texto)}`;
  }

  return (
    <>
      <CompartirPlantilla evento={evento} />
      <div className="card">
        <div className="row">
          <div>
            <h2 style={{ marginBottom: 4 }}>Importar lista</h2>
            <p className="sub" style={{ margin: 0 }}>Sube la plantilla de Excel (hoja «Lista de invitados»).</p>
          </div>
          <div className="spacer" />
          <input ref={fileRef} type="file" accept=".xlsx" onChange={onFile} style={{ display: "none" }} />
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={importando}>
            {importando ? "Importando…" : "Subir Excel"}
          </button>
        </div>
        {msg && <div className="ok-msg">{msg}</div>}
        {error && <div className="error">{error}</div>}
      </div>

      {invitados.length === 0 ? (
        <div className="card empty">Aún no hay invitados. Sube la plantilla de Excel para empezar.</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Invitado</th>
                <th>Estado</th>
                <th>Lugares</th>
                <th>Mensaje</th>
                <th>Link</th>
                <th>Recordatorio</th>
              </tr>
            </thead>
            <tbody>
              {invitados.map((i) => {
                const wa = waUrl(i);
                return (
                  <tr key={i.id}>
                    <td>
                      {i.nombre_mostrar}
                      <div className="copy">{i.tipo} · {i.telefono ? `${i.codigo_pais} ${i.telefono}` : "sin teléfono"}</div>
                    </td>
                    <td><span className={`chip ${i.estado}`}>{i.estado}</span></td>
                    <td>{i.estado === "confirmada" ? `${i.lugares_confirmados} / ${i.lugares_maximos}` : `— / ${i.lugares_maximos}`}</td>
                    <td style={{ maxWidth: 220 }}>{i.mensaje_invitado ? <span style={{ fontStyle: "italic", color: "var(--muted)" }}>“{i.mensaje_invitado}”</span> : "—"}</td>
                    <td>
                      <button className="btn-o btn-sm" onClick={() => copiar(linkDe(i), i.id)}>{copiado === i.id ? "¡Copiado!" : "Copiar link"}</button>
                    </td>
                    <td>
                      {wa ? (
                        <a className="btn-o btn-sm" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>
                      ) : (
                        <span className="copy">envío manual</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ======================== FECHAS ==========================================
function Fechas({ evento }: { evento: Evento }) {
  const router = useRouter();
  const [f, setF] = useState({
    fecha_envio: evento.fecha_envio ?? "",
    inicio_confirmaciones: isoToLocalMx(evento.inicio_confirmaciones),
    cierre_confirmaciones: isoToLocalMx(evento.cierre_confirmaciones),
    entrega_lista_festejados: evento.entrega_lista_festejados ?? "",
  });
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setMsg(null);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("eventos")
      .update({
        fecha_envio: f.fecha_envio || null,
        inicio_confirmaciones: localMxToIso(f.inicio_confirmaciones),
        cierre_confirmaciones: localMxToIso(f.cierre_confirmaciones),
        entrega_lista_festejados: f.entrega_lista_festejados || null,
      })
      .eq("id", evento.id);
    setGuardando(false);
    if (error) { setError(error.message); return; }
    setMsg("Fechas guardadas.");
    router.refresh();
  }

  return (
    <form className="card" onSubmit={guardar} style={{ maxWidth: 620 }}>
      <div className="note">
        <strong>Recomendación:</strong> cerrar confirmaciones unos 3 meses antes del evento y enviar las invitaciones ~5 meses antes. Puedes poner las fechas que quieras; la única regla es que el cierre no sea después del evento.
      </div>
      <div className="grid2">
        <div className="field">
          <label>Envío de invitaciones</label>
          <input type="date" value={f.fecha_envio} onChange={(e) => setF({ ...f, fecha_envio: e.target.value })} />
        </div>
        <div className="field">
          <label>Inicio de confirmaciones</label>
          <input type="datetime-local" value={f.inicio_confirmaciones} onChange={(e) => setF({ ...f, inicio_confirmaciones: e.target.value })} />
        </div>
        <div className="field">
          <label>Cierre de confirmaciones (fecha límite)</label>
          <input type="datetime-local" value={f.cierre_confirmaciones} onChange={(e) => setF({ ...f, cierre_confirmaciones: e.target.value })} />
        </div>
        <div className="field">
          <label>Entrega de lista a los festejados</label>
          <input type="date" value={f.entrega_lista_festejados} onChange={(e) => setF({ ...f, entrega_lista_festejados: e.target.value })} />
        </div>
      </div>
      {msg && <div className="ok-msg">{msg}</div>}
      {error && <div className="error">{error}</div>}
      <button className="btn" disabled={guardando}>{guardando ? "Guardando…" : "Guardar fechas"}</button>
    </form>
  );
}
