import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { DisenoEvento } from "@/lib/types";
import EditorInvitacion from "./EditorInvitacion";

export const dynamic = "force-dynamic";

export default async function EditorPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createClient();
  const { data: evento } = await supabase
    .from("eventos")
    .select("id, nombre, nombres_anfitriones, diseno")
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

  // Un invitado cualquiera para la vista previa de la invitación.
  const { data: inv } = await supabase
    .from("invitaciones")
    .select("codigo_unico")
    .eq("evento_id", params.id)
    .limit(1)
    .maybeSingle();

  return (
    <EditorInvitacion
      eventoId={evento.id as string}
      nombre={evento.nombre as string}
      diseno={(evento.diseno as DisenoEvento) ?? {}}
      codigoPreview={(inv?.codigo_unico as string | undefined) ?? null}
    />
  );
}
