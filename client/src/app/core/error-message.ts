import { HttpErrorResponse } from '@angular/common/http';

/** The API's own message when it sent one, otherwise a general one. */
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && typeof error.error?.error === 'string') {
    return error.error.error;
  }
  return 'Could not reach the server. Please try again.';
}
