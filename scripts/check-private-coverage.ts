import { getPublicationDateKst } from "../src/contracts";
import { readPrivateCoverage } from "../src/lib/ai/private-journal";

const today = getPublicationDateKst(new Date().toISOString());
const report = await readPrivateCoverage(today);
console.log(JSON.stringify(report, null, 2));
if (!report.coverageMet) process.exitCode = 1;
