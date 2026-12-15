export interface AppError {
  readonly code: string;
  readonly message: string;
  readonly recoverable: boolean;
}

export type AsyncState<T> =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'empty' }
  | { readonly status: 'error'; readonly error: AppError }
  | { readonly status: 'success'; readonly data: T };

export function idleState<T>(): AsyncState<T> {
  return { status: 'idle' };
}

export function loadingState<T>(): AsyncState<T> {
  return { status: 'loading' };
}

export function emptyState<T>(): AsyncState<T> {
  return { status: 'empty' };
}

export function errorState<T>(error: AppError): AsyncState<T> {
  return { status: 'error', error };
}

export function successState<T>(data: T): AsyncState<T> {
  return { status: 'success', data };
}

export function isStateLoading<T>(state: AsyncState<T>): boolean {
  return state.status === 'loading';
}

export function isStateSuccess<T>(
  state: AsyncState<T>,
): state is { readonly status: 'success'; readonly data: T } {
  return state.status === 'success';
}

export function toAppError(err: unknown, fallbackCode: string = 'UNKNOWN_ERROR'): AppError {
  if (err instanceof Error) {
    return {
      code: fallbackCode,
      message: err.message || 'An unexpected error occurred.',
      recoverable: true,
    };
  }
  if (typeof err === 'string' && err.length > 0) {
    return {
      code: fallbackCode,
      message: err,
      recoverable: true,
    };
  }
  return {
    code: fallbackCode,
    message: 'An unexpected error occurred.',
    recoverable: true,
  };
}
