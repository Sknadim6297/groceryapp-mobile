/** Serialize read-modify-write operations on a vault shared by multiple owners. */
export function serialVault() {
  let pending: Promise<unknown> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const next = pending.then(operation);
    pending = next.catch(() => {});
    return next;
  };
}
