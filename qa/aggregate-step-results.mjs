const requiredStepIds = process.env.REQUIRED_STEP_IDS?.split(",").filter(Boolean) ?? [];
const results = JSON.parse(process.env.STEP_RESULTS ?? "{}");
let failed = requiredStepIds.length === 0;

if (failed) {
  console.error("No required step IDs were configured");
}

for (const stepId of requiredStepIds) {
  const outcome = results[stepId]?.outcome;
  console.log(`${stepId}: ${outcome ?? "missing"}`);
  if (outcome !== "success") {
    failed = true;
  }
}

if (failed) {
  process.exitCode = 1;
}
