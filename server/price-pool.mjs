// Start the next lookup as soon as a slot frees up, without raising the source concurrency cap.
export async function runPriceTasks(tasks,limit,run) {
  let next=0;
  async function worker() {
    while(next<tasks.length) await run(tasks[next++]);
  }
  await Promise.all(Array.from({length:Math.min(limit,tasks.length)},worker));
}
