import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const MX_TZ = "America/Mexico_City";

function fecha(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: MX_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

type EventoRow = {
  id: string;
  nombre: string;
  fecha_evento: string;
  lugar: string | null;
  estado: string;
};

export default async function PanelHome() {
  const supabase = createClient();
  const { data: eventos, error } = await supabase
    .from("eventos")
    .select("id, nombre, fecha_evento, lugar, estado")
    .order("fecha_evento", { ascending: true });

  return (
    <>
      <div className="row" style={{ marginBottom: 18 }}>
        <div>
          <h1>Tus eventos</h1>
          <p className="sub" style={{ margin: 0 }}>Bodas, XV y fiestas que administras.</p>
        </div>
        <div className="spacer" />
        <Link href="/panel/nuevo" className="btn">+ Nuevo evento</Link>
      </div>

      {error && <div className="error">No pudimos cargar los eventos: {error.message}</div>}

      {!error && (!eventos || eventos.length === 0) && (
        <div className="card empty">
          Aún no tienes eventos. Crea el primero con <strong>+ Nuevo evento</strong>.
        </div>
      )}

      {eventos && eventos.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table>
            <thead>
              <tr>
                <th>Evento</th>
                <th>Fecha</th>
                <th>Lugar</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {(eventos as EventoRow[]).map((e) => (
                <tr key={e.id}>
                  <td><Link href={`/panel/${e.id}`}>{e.nombre}</Link></td>
                  <td>{fecha(e.fecha_evento)}</td>
                  <td>{e.lugar ?? "—"}</td>
                  <td><span className={`chip ${e.estado}`}>{e.estado}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
