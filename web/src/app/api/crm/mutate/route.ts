import { withAuditActor } from "@/server/audit-context";
import { finishUserActivity } from "@/server/activity-command";
import { checkCompanyWrite } from "@/server/company-access";
import { routeCommand } from "@/server/route-command";
import { NextResponse } from "next/server";
import { jsonAuthError, withSession } from "@/server/auth/http";
import { invalidateCrmReadCache } from "@/server/crm";
import { addActivityRecord, addContactRecord, deleteCompanyRecord, moveDealRecord, registerCompany, updateCompanyRecord } from "@/server/persist";
import { syncRegistrationTask } from "@/server/cadastro";
import { markNotificationsRead, sendNudge } from "@/server/nudges";
import { previousRouteCompanies, deleteSalesRoute, saveSalesRoute } from "@/server/sales-routes";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await withSession(request);
    return await withAuditActor(session.userId, async () => {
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
          await checkCompanyWrite(session, body.action, { companyId: body.id });
          await updateCompanyRecord(body.id, body.patch, session.userId);
          await syncRegistrationTask(body.id);
          response = NextResponse.json({ ok: true });
          break;
        }
        case "addContact": {
          await checkCompanyWrite(session, body.action, { companyId: body.contact?.companyId });
          const id = await addContactRecord(body.contact, session.userId);
          if (body.contact?.companyId) await syncRegistrationTask(body.contact.companyId);
          response = NextResponse.json({ id });
          break;
        }
        case "sendCobranca": {
          // Cobrança é do gestor (ou admin) para o vendedor responsável pela conta.
          if (!session.isAdmin && session.role !== "gestor") return NextResponse.json({ error: "Só gestor ou administrador envia cobrança." }, { status: 403 });
          const id = await sendNudge(session.userId, { commandId: body.commandId, companyId: body.companyId, toUserId: body.toUserId, texto: body.texto });
          response = NextResponse.json({ id });
          break;
        }
        case "markNotificationsRead": {
          await markNotificationsRead(session.userId, body.ids);
          return NextResponse.json({ ok: true });
        }
        case "addActivity": {
          await checkCompanyWrite(session, body.action, { companyId: body.activity?.companyId, dealId: body.activity?.dealId });
          const id = await addActivityRecord(body.activity, { actorId: session.userId, actorType: "user" });
          response = NextResponse.json({ id });
          break;
        }
        case "completeActivity": {
          await checkCompanyWrite(session, body.action, { activityId: body.id, companyId: body.next?.companyId });
          const nextId = await finishUserActivity(session.userId, body.id, body.resultado, body.next);
          response = NextResponse.json({ nextId });
          break;
        }
        case "deleteCompany": {
          await checkCompanyWrite(session, body.action, { companyId: body.id });
          await deleteCompanyRecord(body.id, session.userId, body.reason);
          response = NextResponse.json({ ok: true });
          break;
        }
        case "saveRoute":
        case "confirmRoute":
        case "deleteRoute": {
          const id = await routeCommand(body, session.userId);
          response = NextResponse.json({ id });
          break;
        }
        case "saveSalesRoute": {
          // Criar, renomear, trocar o vendedor e escolher as empresas da rota: só gestor e admin.
          if (!session.isAdmin && session.role !== "gestor" && session.role !== "admin") {
            return NextResponse.json({ error: "Só gestor ou administrador monta as rotas." }, { status: 403 });
          }
          const previous = await previousRouteCompanies(body.route?.id);
          const id = await saveSalesRoute(body.route);
          const touched = [...new Set<string>([...previous, ...(body.route.companyIds ?? [])])];
          for (let i = 0; i < touched.length; i += 8) await Promise.all(touched.slice(i, i + 8).map((cid) => syncRegistrationTask(cid)));
          response = NextResponse.json({ id });
          break;
        }
        case "deleteSalesRoute": {
          if (!session.isAdmin && session.role !== "gestor" && session.role !== "admin") {
            return NextResponse.json({ error: "Só gestor ou administrador exclui rotas." }, { status: 403 });
          }
          const touched = await previousRouteCompanies(body.id);
          await deleteSalesRoute(body.id);
          for (let i = 0; i < touched.length; i += 8) await Promise.all(touched.slice(i, i + 8).map(cid => syncRegistrationTask(cid)));
          response = NextResponse.json({ ok: true });
          break;
        }
        case "moveDeal": {
          await checkCompanyWrite(session, body.action, { dealId: body.dealId });
          await moveDealRecord({ ...body, actorId: session.userId, actorType: "user", requestId: undefined });
          response = NextResponse.json({ ok: true });
          break;
        }
        default:
          return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
      }
      invalidateCrmReadCache();
      return response;
    });
  } catch (e) {
    return jsonAuthError(e) ?? NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao gravar no banco." }, { status: 400 });
  }
}
