const { spawnSync } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");

const baseline = "20261221180000_baseline_now4laterweb";

async function main() {
  const prisma = new PrismaClient();
  try {
    const [state] = await prisma.$queryRaw`
      SELECT
        to_regclass('public."_prisma_migrations"')::text AS "migrationTable",
        to_regclass('public."User"')::text AS "users",
        to_regclass('public."Agreement"')::text AS "agreements",
        to_regclass('public."Signature"')::text AS "signatures",
        to_regclass('public."Payment"')::text AS "payments",
        to_regclass('public."UpdateRequest"')::text AS "updateRequests",
        to_regclass('public."ProjectFile"')::text AS "projectFiles"
    `;
    const hasMigrationHistory = Boolean(state.migrationTable);
    const hasExistingPortalSchema = [
      state.users,
      state.agreements,
      state.signatures,
      state.payments,
      state.updateRequests,
      state.projectFiles,
    ].every(Boolean);

    if (!hasMigrationHistory && hasExistingPortalSchema) {
      console.log("Existing NOW4LATERWEB schema found; recording its baseline before additive migrations.");
      const result = spawnSync(
        process.execPath,
        [require.resolve("prisma/build/index.js"), "migrate", "resolve", "--applied", baseline],
        { stdio: "inherit" },
      );
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error("Could not record the existing database baseline.");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Could not safely prepare the database migration state.");
  console.error(error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
