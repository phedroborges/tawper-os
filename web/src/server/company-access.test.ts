import { expect, it } from "vitest";
import { checkWritePolicy } from "./company-access";

it("protege contas arquivadas e reserva a restauração ao administrador", () => {
  const session = { userId:"test", exp:1, role:"gestor" as const };
  const admin = { ...session, isAdmin:true };
  for (const action of ["winDeal","loseDeal","moveDeal","updateCompany","addActivity","saveStrategy","addInteraction","deleteCompany","setStatus"]) {
    expect(() => checkWritePolicy("archived",admin,action)).toThrow();
  }
  expect(() => checkWritePolicy("archived",session,"restoreCompany")).toThrow();
  expect(() => checkWritePolicy("active",admin,"restoreCompany")).toThrow();
  expect(() => checkWritePolicy("archived",admin,"restoreCompany")).not.toThrow();
  expect(() => checkWritePolicy("active",session,"addActivity")).not.toThrow();
});
