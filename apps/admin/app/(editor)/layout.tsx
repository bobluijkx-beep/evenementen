/** Routegroep voor schermvullende editors (paginabouwer) — zonder het admin-menu van (dashboard). */
export default function EditorLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-white text-neutral-900">{children}</div>;
}
