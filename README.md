# RSVP

Invitaciones web por evento con confirmación de asistencia (**RSVP**) por link
único, para bodas y XV años. Luis opera todo desde un dashboard; el invitado
recibe su link por WhatsApp y confirma cuántas personas asistirán.

**Stack:** [Next.js](https://nextjs.org/) (App Router, TypeScript) ·
[Supabase](https://supabase.com/) (PostgreSQL + Auth) ·
[Vercel](https://vercel.com/) (deploy). Envío de WhatsApp manual por `wa.me` en
el MVP.

## Estructura

```
src/
  app/                 Rutas de Next.js (App Router)
    layout.tsx
    page.tsx
    globals.css
  lib/supabase/
    client.ts          Cliente de Supabase para el navegador
    server.ts          Cliente de Supabase para el servidor
  middleware.ts        Refresca la sesión en cada petición
supabase/
  config.toml          Config del proyecto local (Supabase CLI)
  migrations/          Esquema de la base de datos (SQL)
```

## Requisitos

- Node.js 18.18 o superior (recomendado 20+).
- Una cuenta de [Supabase](https://supabase.com/) y otra de
  [Vercel](https://vercel.com/) (ambas de Luis).

## Puesta en marcha local

1. Instala las dependencias:

   ```bash
   npm install
   ```

2. Copia las variables de entorno y rellénalas:

   ```bash
   cp .env.example .env.local
   ```

   Los valores salen de **Supabase → Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL` — URL del proyecto.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — clave pública `anon`.
   - `SUPABASE_SERVICE_ROLE_KEY` — clave `service_role` (secreta, solo servidor).

3. Levanta el servidor de desarrollo:

   ```bash
   npm run dev
   ```

   Abre [http://localhost:3000](http://localhost:3000).

## Base de datos (Supabase)

El esquema completo está en `supabase/migrations/`. Incluye las tablas
(`eventos`, `invitaciones`, `asistentes`, `historial_cambios`,
`notificaciones`), las funciones RPC para el invitado (`rsvp_ver_invitacion`,
`rsvp_confirmar`, `rsvp_declinar`, `rsvp_cancelar`), el cierre automático diario
con `pg_cron` y las políticas de Row Level Security.

**Opción rápida (recomendada para empezar):** en el panel de Supabase, entra al
**SQL Editor**, pega el contenido del archivo de migración y ejecútalo de una
vez. Es idempotente en lo razonable.

**Opción con Supabase CLI** (para un flujo de migraciones):

```bash
npm install -g supabase        # o usa npx supabase
supabase link --project-ref <TU_PROJECT_REF>
supabase db push
```

> El formulario de RSVP pide **solo el número de personas**, no los nombres de
> los acompañantes. La tabla `asistentes` queda disponible para una fase
> posterior; la RPC `rsvp_confirmar` acepta los nombres como parámetro opcional.

## Deploy en Vercel

1. En [vercel.com](https://vercel.com/), **Add New → Project** e importa el repo
   `luisayalap/rsvp` desde GitHub.
2. Vercel detecta Next.js automáticamente; no hay que cambiar el build.
3. En **Settings → Environment Variables**, agrega las mismas tres variables del
   `.env.local` (URL, anon key y service role key).
4. **Deploy.** Cada push a la rama principal genera un despliegue nuevo.

## Variables de entorno

| Variable                          | Dónde se usa | Secreta |
| --------------------------------- | ------------ | ------- |
| `NEXT_PUBLIC_SUPABASE_URL`        | navegador + servidor | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`   | navegador + servidor | No |
| `SUPABASE_SERVICE_ROLE_KEY`       | solo servidor | **Sí** |
