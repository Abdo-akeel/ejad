import "dotenv/config";
import { runSlaCheck } from "../src/server/sla";

console.log(await runSlaCheck());
process.exit(0);
