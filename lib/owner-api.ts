import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getOwnerApiSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user || !session.user.email || !["OWNER", "ADMIN"].includes(session.user.role)) return null;
  await prisma.chandlerOwner.upsert({
    where: { id: session.user.id },
    create: { id: session.user.id, email: session.user.email, name: session.user.name },
    update: { email: session.user.email, name: session.user.name },
  });
  return session;
}
