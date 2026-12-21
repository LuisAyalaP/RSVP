import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import EventoDetalle, { type Evento, type Invitado } from "./EventoDetalle";

export const dynamic = "force-dynamic";

export default async function EventoPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createClient();

  const { data: evento } = await supabase
    .from("eventos")
    .select(
      "id, nombre, nombres_anfitriones, fecha_evento, lugar, direccion, maps_url, inicio_confirmaciones, cierre_confirmaciones, fecha_envio, entrega_lista_festejados, estado, textos_mensajes",
    )
    .eq("id", params.id)
    .single();

  if (!evento) {
    return (
      <>
        <div style={{ marginBottom: 14 }}><Link href="/panel">← Eventos</Link></div>
        <div className="card empty">No encontramos este evento (o no es tuyo).</div>
      </>
    );
  }

  const { data: invitados } = await supabase
    .from("invitaciones")
    .select(
      "id, nombre_mostrar, tipo, lugares_maximos, lugares_confirmados, estado, telefono, codigo_pais, tiene_whatsapp, codigo_unico, mensaje_invitado",
    )
    .eq("evento_id", params.id)
    .order("nombre_mostrar", { ascending: true });

  return (
    <EventoDetalle
      evento={evento as Evento}
      invitados={(invitados as Invitado[]) ?? []}
    />
  );
}
