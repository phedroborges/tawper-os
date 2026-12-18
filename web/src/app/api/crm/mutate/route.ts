import { confirmRouteRecord, deleteRouteRecord, saveRouteRecord } from "@/server/routes";
import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { invalidateCrmReadCache } from "@/server/crm";
import { addActivityRecord, addContactRecord, completeActivityRecord, deleteCompanyRecord, moveDealRecord, registerCompany, updateCompanyRecord } from "@/server/persist";
import { syncRegistrationTask } from "@/server/cadastro";
import { deleteSalesRoute, saveSalesRoute } from "@/server/sales-routes";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await withSession(request);
    const body = await request.json();
    let response: NextResponse;
    switch (body.action) {
      case "createCompany": {
        const saved = await registerCompany({ ...body, actorId: session.userId });
        if (saved?.company?.id) await syncRegistrationTask(saved.company.id, { createIfMissing: true });
        response = NextResponse.json(saved);
        break;
      }
      case "updateCompany": {
        await updateCompanyRecord(body.id, body.patch, session.userId);
        await syncRegistrationTask(body.id);
        response = NextResponse.json({ ok: true });
        break;
      }
      case "addContact": {
        const id = await addContactRecord(body.contact, session.userId);
        if (body.contact?.companyId) await syncRegistrationTask(body.contact.companyId);
        response = NextResponse.json({ id });
        break;
      }
      case "addActivity": {
        const id = await addActivityRecord(body.activity, { actorId: session.userId, actorType: "user" });
        response = NextResponse.json({ id });
        break;
      }
      case "completeActivity": {
        const nextId = await completeActivityRecord(body.id, body.resultado, body.next, { actorId: session.userId, actorType: "user" });
        response = NextResponse.json({ nextId });
        break;
      }
      case "deleteCompany": {
        await deleteCompanyRecord(body.id, session.userId, body.reason);
        response = NextResponse.json({ ok: true });
        break;
      }
      case "saveRoute": {
        const id = await saveRouteRecord(body.route, body.ownerId, session.userId);
        response = NextResponse.json({ id });
        break;
      }
      case "confirmRoute": {
        await confirmRouteRecord(body.id);
        response = NextResponse.json({ ok: true });
        break;
      }
      case "deleteRoute": {
        await deleteRouteRecord(body.id);
        response = NextResponse.json({ ok: true });
        break;
      }
      case "saveSalesRoute": {
        // Criar, renomear, trocar o vendedor e escolher as empresas da rota: só gestor e admin.
        if (!session.isAdmin && session.role !== "gestor" && session.role !== "admin") {
          return NextResponse.json({ error: "Só gestor ou administrador monta as rotas." }, { status: 403 });
        }
        const id = await saveSalesRoute(body.route);
        const touched: string[] = Array.isArray(body.route?.companyIds) ? body.route.companyIds : [];
        for (let i = 0; i < touched.length; i += 8) await Promise.all(touched.slice(i, i + 8).map((cid) => syncRegistrationTask(cid)));
        response = NextResponse.json({ id });
        break;
      }
      case "deleteSalesRoute": {
        if (!session.isAdmin && session.role !== "gestor" && session.role !== "admin") {
          return NextResponse.json({ error: "Só gestor ou administrador exclui rotas." }, { status: 403 });
        }
        await deleteSalesRoute(body.id);
        response = NextResponse.json({ ok: true });
        break;
      }
      case "moveDeal": {
        await moveDealRecord({ ...body, actorId: session.userId });
        response = NextResponse.json({ ok: true });
        break;
      }
      default:
        return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
    }
    invalidateCrmReadCache();
    return response;
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gravar no banco." }, { status: 400 });
  }
}
