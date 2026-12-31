// Bound UI waits even when a native operation or the session lookup never settles.
// A deadline does not cancel a POST. Its outcome must still be checked on the server.
export async function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Waktu tunggu habis. Silakan coba lagi.")), ms);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}
