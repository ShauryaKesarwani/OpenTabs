export class DocumentReadError extends Error {
  constructor() {
    super('Could not read local documents. Check storage and reopen Documents before retrying. Review any fields already filled.');
  }
}

// Retry only transient IndexedDB reads. A timed-out request is abandoned without replay.
export async function readDocuments<T>(read: () => Promise<T>, signal?: AbortSignal, timeout = 4000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([read(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DocumentReadError()), timeout);
      })]);
      signal?.throwIfAborted();
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt >= 3 || !(error instanceof DOMException) ||
          !['AbortError', 'UnknownError', 'InvalidStateError'].includes(error.name)) throw new DocumentReadError();
      await new Promise(resolve => setTimeout(resolve, 50 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
}
