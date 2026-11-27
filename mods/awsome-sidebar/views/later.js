// Queues fn to run in its own task after the frame, then redraws. Work never starts in render:
// render (follow) only compares what Herdr reports with what is kept, and queues the rest here.
// With a flag name, a queued task is not queued again. The flag clears first, so fn reads what
// changed while the task waited, and a throw in fn cannot leave the flag set.
export function later(owner, cx, fn, flag) {
  if (flag) {
    if (owner[flag]) return;
    owner[flag] = true;
  }
  cx.spawn(async (cx) => {
    await null;
    if (flag) owner[flag] = false;
    try {
      fn(cx);
    } finally {
      cx.notify();
    }
  });
}
