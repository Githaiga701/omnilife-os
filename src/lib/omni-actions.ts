"use server";

import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { handleServerError, revalidateAll } from "@/lib/server-utils";
import { ensurePrimaryAccount } from "@/lib/accounts";

export async function createProject(formData: FormData) {
  try {
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const status = String(formData.get("status") ?? "ACTIVE");

    if (!title) throw new Error("Project title is required");
    if (title.length > 200) throw new Error("Title too long (max 200 chars)");

    const user = await getCurrentUser();

    await db.project.create({
      data: {
        userId: user.id,
        title,
        description: description || null,
        status,
      },
    });

    revalidateAll();
  } catch (e) {
    handleServerError(e, "createProject");
    throw e;
  }
}

export async function updateProjectStatus(formData: FormData) {
  try {
    const projectId = String(formData.get("projectId") ?? "").trim();
    const status = String(formData.get("status") ?? "ACTIVE");

    if (!projectId) throw new Error("Project ID is required");

    const validStatuses = ["ACTIVE", "PAUSED", "COMPLETED"];
    if (!validStatuses.includes(status)) throw new Error("Invalid status");

    const user = await getCurrentUser();
    const project = await db.project.findUnique({ where: { id: projectId } });
    if (!project || project.userId !== user.id) throw new Error("Project not found or access denied");

    await db.project.update({
      where: { id: projectId },
      data: { status },
    });

    revalidateAll();
  } catch (e) {
    handleServerError(e, "updateProjectStatus");
    throw e;
  }
}

export async function createTransaction(formData: FormData) {
  try {
    const description = String(formData.get("description") ?? "").trim();
    const category = String(formData.get("category") ?? "General").trim();
    const type = String(formData.get("type") ?? "expense");
    const amountInput = Number(formData.get("amount") ?? 0);
    const isPending = String(formData.get("isPending") ?? "false") === "on";

    if (!description) return { error: "Description is required" };
    if (Number.isNaN(amountInput) || amountInput <= 0) return { error: "Invalid amount" };

    const user = await getCurrentUser();
    const account = await ensurePrimaryAccount(user.id);
    const amount = type === "income" ? Math.abs(amountInput) : -Math.abs(amountInput);

    await db.transaction.create({
      data: {
        accountId: account.id,
        userId: user.id,
        amount,
        description,
        category: category || "General",
        isPending,
      },
    });

    revalidateAll();
    return { success: true };
  } catch (e) {
    return handleServerError(e, "createTransaction");
  }
}
