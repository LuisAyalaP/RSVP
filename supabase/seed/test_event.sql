-- =============================================================================
-- Evento de PRUEBA para la invitación web.
-- Correr en el SQL Editor de Supabase DESPUÉS del esquema y del fix de permisos.
-- Es seguro repetirlo: borra el evento demo anterior antes de crearlo de nuevo.
--
-- Requisito: tiene que existir al menos un usuario en Authentication
-- (Supabase > Authentication > Users > Add user). El evento se asigna a ese
-- usuario como dueño (owner_id), porque la tabla exige un dueño real.
--
-- Al final devuelve los LINKS de invitación para abrir en el navegador.
-- =============================================================================

-- 0) Verifica que exista un usuario dueño.
do $$ begin
  if not exists (select 1 from auth.users) then
    raise exception 'No hay usuarios. Crea uno en Authentication > Users > Add user y vuelve a correr este script.';
  end if;
end $$;

-- 1) Limpia el evento demo anterior (cascada borra sus invitaciones).
delete from public.eventos where slug = 'boda-ana-diego-demo';

-- 2) Crea el evento + 2 invitaciones y devuelve los links.
with u as (
  select id from auth.users order by created_at asc limit 1
),
ev as (
  insert into public.eventos (
    owner_id, nombre, nombres_anfitriones, fecha_evento,
    lugar, direccion, maps_url, slug,
    inicio_confirmaciones, cierre_confirmaciones, estado, diseno
  )
  select
    u.id,
    'Boda Ana & Diego',
    'Ana & Diego',
    (now() + interval '5 months'),
    'Hacienda San Gabriel',
    'El Marqués, Querétaro',
    'https://maps.google.com/?q=Hacienda+San+Gabriel+Queretaro',
    'boda-ana-diego-demo',
    now(),
    (now() + interval '1 month'),
    'activo',
    jsonb_build_object(
      'foto_portada_url', null,
      'cancion', jsonb_build_object('titulo','Better Together','artista','Jack Johnson · nuestra canción'),
      'ceremonia', jsonb_build_object('hora','16:00','lugar','Parroquia de San Gabriel','zona','Centro, Querétaro'),
      'recepcion', jsonb_build_object('hora','18:30','lugar','Hacienda San Gabriel','zona','El Marqués, Querétaro'),
      'itinerario', jsonb_build_array(
        jsonb_build_object('hora','15:00','texto','Llegada'),
        jsonb_build_object('hora','16:00','texto','Ceremonia'),
        jsonb_build_object('hora','17:00','texto','Brindis'),
        jsonb_build_object('hora','18:30','texto','Cena'),
        jsonb_build_object('hora','21:00','texto','Fiesta')
      ),
      'vestimenta', jsonb_build_object('texto','Formal de jardín','paleta',
        jsonb_build_array('#4a5235','#8a9663','#c9b07a','#e4dcc8','#b98c6a')),
      'hashtag', '#AnaYDiego',
      'regalos', jsonb_build_object('descripcion','Tu presencia es nuestro mejor regalo. Si deseas tener un detalle, con gusto.','url',null),
      'transporte', 'Habrá shuttle desde el centro de Querétaro a las 15:00.',
      'hospedaje', 'Tarifa especial en Hotel San Gabriel con el código ANAYDIEGO.',
      'quote', 'En todo el mundo no hay un corazón para mí como el tuyo. En todo el mundo no hay un amor para ti como el mío.'
    )
  from u
  returning id
),
inv as (
  insert into public.invitaciones (evento_id, nombre_mostrar, tipo, lugares_maximos, telefono, tiene_whatsapp)
  select ev.id, x.nombre, x.tipo::public.tipo_invitacion, x.cupo, x.tel, true
  from ev
  cross join (values
    ('Familia López', 'familia',    4, '4421234567'),
    ('Laura Gómez',   'individual', 1, '4427654321')
  ) as x(nombre, tipo, cupo, tel)
  returning nombre_mostrar, codigo_unico
)
select
  nombre_mostrar as invitado,
  codigo_unico   as codigo,
  'https://rsvp-blush-six.vercel.app/i/' || codigo_unico as link
from inv
order by invitado;
