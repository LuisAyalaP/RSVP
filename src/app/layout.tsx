import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RSVP",
  description: "Invitaciones web con confirmación de asistencia por link único.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
