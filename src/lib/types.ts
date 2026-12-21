// Tipos del payload que devuelve la RPC rsvp_ver_invitacion.

export type EstadoInvitacion =
  | "pendiente"
  | "enviada"
  | "confirmada"
  | "declinada"
  | "sin_respuesta"
  | "cancelada";

export type TipoInvitacion = "familia" | "individual";

/** Contenido editable de la plantilla (columna eventos.diseno, jsonb). */
export interface DisenoEvento {
  foto_portada_url?: string | null;
  cancion?: {
    titulo?: string;
    artista?: string;
    audio_url?: string | null;
  };
  ceremonia?: { hora?: string; lugar?: string; zona?: string };
  recepcion?: { hora?: string; lugar?: string; zona?: string };
  itinerario?: { hora: string; texto: string }[];
  vestimenta?: { texto?: string; paleta?: string[] };
  galeria?: string[];
  hashtag?: string;
  playlist_url?: string | null;
  regalos?: { descripcion?: string; url?: string | null };
  transporte?: string;
  hospedaje?: string;
  quote?: string;
  foto_media_url?: string | null;
}

export interface EventoPublico {
  nombre: string;
  nombres_anfitriones: string;
  fecha_evento: string; // ISO timestamptz
  lugar: string | null;
  direccion: string | null;
  maps_url: string | null;
  cierre_confirmaciones: string | null; // ISO timestamptz
  textos_mensajes: Record<string, unknown>;
  diseno: DisenoEvento;
  og_image_url: string | null;
}

export interface InvitacionPublica {
  nombre_mostrar: string;
  tipo: TipoInvitacion;
  lugares_maximos: number;
  lugares_confirmados: number;
  estado: EstadoInvitacion;
  evento: EventoPublico;
  plazo_abierto: boolean;
}
