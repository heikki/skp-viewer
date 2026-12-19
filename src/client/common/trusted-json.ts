/* eslint-disable @typescript-eslint/no-unsafe-type-assertion, @typescript-eslint/no-unnecessary-type-parameters -- this file is the one trusted boundary */

// The processes of the app write this JSON for each other, so the type is
// the contract between them. This is the one place that takes it on trust.
export function trusted<T>(value: unknown): T {
  return value as T;
}
