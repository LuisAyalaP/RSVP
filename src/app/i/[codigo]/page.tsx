import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { InvitacionPublica } from "@/lib/types";
import Invitation from "./Invitation";
import "./invitation.css";

export const dynamic = "force-dynamic";

async function cargarInvitacion(
  codigo: string,
): Promise<InvitacionPublica | null> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("rsvp_ver_invitacion", {
    p_codigo: codigo,
  });
  if (error || !data) return null;
  return data as InvitacionPublica;
}

export async function generateMetadata({
  params,
}: {
  params: { codigo: string };
}): Promise<Metadata> {
  const inv = await cargarInvitacion(params.codigo);
  if (!inv) return { title: "Invitación" };

  const titulo = inv.evento.nombre || `Invitación · ${inv.evento.nombres_anfitriones}`;
  const descripcion = `${inv.nombre_mostrar}, acompáñanos a celebrar. Confirma tu asistencia aquí.`;
  const imagen = inv.evento.og_image_url ?? inv.evento.diseno?.foto_portada_url ?? undefined;

  return {
    title: titulo,
    description: descripcion,
    openGraph: {
      title: titulo,
      description: descripcion,
      type: "website",
      images: imagen ? [{ url: imagen }] : undefined,
    },
    twitter: {
      card: imagen ? "summary_large_image" : "summary",
      title: titulo,
      description: descripcion,
      images: imagen ? [imagen] : undefined,
    },
  };
}

export default async function InvitacionPage({
  params,
}: {
  params: { codigo: string };
}) {
  const inv = await cargarInvitacion(params.codigo);

  if (!inv) {
    return (
      <div className="inv-root">
        <div className="inv-msg">
          <div className="script" style={{ fontSize: 48, color: "#5c6642" }}>Invitación</div>
          <div className="serif" style={{ fontSize: 24, fontStyle: "italic", color: "#4a5235" }}>No encontramos esta invitación</div>
          <div style={{ fontSize: 14, color: "#8d856b", maxWidth: 300 }}>
            El link puede estar incompleto o haber cambiado. Revisa el enlace que
            recibiste o contacta a quien te invitó.
          </div>
        </div>
      </div>
    );
  }

  return <Invitation data={inv} codigo={params.codigo} />;
}
