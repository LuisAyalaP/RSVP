export default function Home() {
  return (
    <main>
      <h1>RSVP</h1>
      <p>
        Invitaciones web por evento con confirmación de asistencia por link
        único. Este es el punto de partida del proyecto.
      </p>
      <p style={{ color: "var(--muted)" }}>
        Stack: Next.js (App Router, TypeScript) · Supabase · Vercel.
      </p>
      <h2>Siguientes pasos</h2>
      <ul>
        <li>Invitación web real (plantilla botánica) con datos por link único.</li>
        <li>Formulario de RSVP conectado a Supabase (número de personas).</li>
        <li>Dashboard: crear evento, importar Excel, generar links, ver respuestas.</li>
      </ul>
    </main>
  );
}
