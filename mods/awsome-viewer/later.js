// Shared byte-identical post-render microtask helper (scripts/ui-check.py SHARED).
// Queues fn to run in its own task after the frame, then redraws.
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
