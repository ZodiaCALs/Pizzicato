export function confirm(title: string, message: string, _confirmLabel = 'OK', _destructive = false): Promise<boolean> {
  return Promise.resolve(globalThis.confirm ? globalThis.confirm(`${title}\n\n${message}`) : true);
}
