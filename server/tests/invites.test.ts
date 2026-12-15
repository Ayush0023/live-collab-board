import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { api, makeBoard, makeUser, prisma, resetDb } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("invite links", () => {
  it("lets someone preview and join with the link's role", async () => {
    const owner = await makeUser();
    const guest = await makeUser();
    const b = await makeBoard(owner.auth, "Fest");
    const inv = await api().post(`/api/boards/${b.board.id}/invites`).set(owner.auth).send({ role: "VIEWER" });
    expect(inv.status).toBe(201);
    const token = inv.body.invite.token as string;
    expect(token.length).toBeGreaterThanOrEqual(20);

    const preview = await api().get(`/api/invites/${token}`).set(guest.auth);
    expect(preview.body.invite).toMatchObject({ role: "VIEWER", board: { title: "Fest" } });

    const join = await api().post(`/api/invites/${token}/accept`).set(guest.auth);
    expect(join.status).toBe(201);
    const full = await api().get(`/api/boards/${b.board.id}`).set(guest.auth);
    expect(full.body.myRole).toBe("VIEWER");

    const again = await api().post(`/api/invites/${token}/accept`).set(guest.auth);
    expect(again.body.alreadyMember).toBe(true);
  });

  it("stops at maxUses, after revoke and after expiry", async () => {
    const owner = await makeUser();
    const [a, b2] = [await makeUser(), await makeUser()];
    const b = await makeBoard(owner.auth);
    const inv = await api().post(`/api/boards/${b.board.id}/invites`).set(owner.auth).send({ maxUses: 1 });
    const token = inv.body.invite.token;
    expect((await api().post(`/api/invites/${token}/accept`).set(a.auth)).status).toBe(201);
    expect((await api().post(`/api/invites/${token}/accept`).set(b2.auth)).status).toBe(410);

    const inv2 = await api().post(`/api/boards/${b.board.id}/invites`).set(owner.auth).send({});
    const list = await api().get(`/api/boards/${b.board.id}/invites`).set(owner.auth);
    expect(list.body.invites.length).toBe(2);
    await api().delete(`/api/boards/${b.board.id}/invites/${inv2.body.invite.id}`).set(owner.auth);
    expect((await api().post(`/api/invites/${inv2.body.invite.token}/accept`).set(b2.auth)).status).toBe(404);

    const inv3 = await api().post(`/api/boards/${b.board.id}/invites`).set(owner.auth).send({});
    await prisma.invite.update({ where: { id: inv3.body.invite.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await api().post(`/api/invites/${inv3.body.invite.token}/accept`).set(b2.auth);
    expect(expired.status).toBe(410);
    expect(expired.body.error.code).toBe("expired");
  });

  it("needs login to accept", async () => {
    const owner = await makeUser();
    const b = await makeBoard(owner.auth);
    const inv = await api().post(`/api/boards/${b.board.id}/invites`).set(owner.auth).send({});
    expect((await api().post(`/api/invites/${inv.body.invite.token}/accept`)).status).toBe(401);
  });
});
