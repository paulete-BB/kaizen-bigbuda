import { notFound } from "next/navigation";
import { ClienteView } from "@/components/clientes/ClienteView";
import { getClienteDetalle } from "@/lib/data/cliente-detalle";
import { getBitacoraCliente } from "@/lib/data/bitacora";
import { getOnboardingCliente } from "@/lib/data/onboarding";
import { getOffboardingCliente } from "@/lib/data/offboarding";
import { listReunionesCliente } from "@/lib/data/meetings";
import { listResponsables } from "@/lib/data/users";
import { listarPedidosEquipo } from "@/lib/data/pedidos-equipo";
import { listarAprobacionesCliente, listarOptimizacionesBloqueables } from "@/lib/data/approvals";
import { getSettings } from "@/lib/data/settings";
import { requireUser } from "@/lib/auth/server";

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireUser();

  const cliente = await getClienteDetalle(id);
  if (!cliente) notFound();

  const [bitacora, onboarding, offboarding, reuniones, responsables, aprobaciones, optimizacionesBloqueables, settings, pedidosEquipo] = await Promise.all([
    getBitacoraCliente(id),
    getOnboardingCliente(id),
    getOffboardingCliente(id),
    listReunionesCliente(id),
    listResponsables(),
    listarAprobacionesCliente(id),
    listarOptimizacionesBloqueables(id),
    getSettings(),
    listarPedidosEquipo(id),
  ]);

  return (
    <ClienteView
      cliente={cliente}
      bitacora={bitacora}
      onboarding={onboarding}
      offboarding={offboarding}
      reuniones={reuniones}
      responsables={responsables}
      aprobaciones={aprobaciones}
      optimizacionesBloqueables={optimizacionesBloqueables}
      settings={settings}
      pedidosEquipo={pedidosEquipo}
      usuario={{
        nombre: session.nombre,
        iniciales: session.nombre.slice(0, 2).toUpperCase(),
        rolLabel: session.rol === "admin" ? "Admin" : session.rol === "lector" ? "Solo lectura" : "Miembro del equipo",
      }}
    />
  );
}
