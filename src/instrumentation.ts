/** فحص SLA دوري من داخل الخادم. التنبيه الواحد لا يتكرر، فلا ضرر من أكثر من خادم أو من cron خارجي معه */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const minutes = Number(process.env.SLA_INTERVAL_MINUTES ?? 15);
  if (!(minutes > 0)) return;
  const { runSlaCheck } = await import("./server/sla");
  setInterval(() => runSlaCheck().catch((e) => console.error("sla", e)), minutes * 60e3).unref();
}
