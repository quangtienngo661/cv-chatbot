import { ERROR_META, LIMITS } from '@cvf/shared';

export type CheckedFile = { ok: true; file: File } | { ok: false; message: string };

/** What can be told about a chosen or dropped file before it is uploaded. The API checks everything again. */
export function checkFile(files: ArrayLike<File>): CheckedFile {
  const file = files[0];
  if (!file) return { ok: false, message: 'Drop a PDF file.' };
  if (files.length > 1) return { ok: false, message: 'Choose one file.' };
  if (!file.name.toLowerCase().endsWith('.pdf')) return { ok: false, message: ERROR_META.CV_NOT_PDF.message };
  if (file.size > LIMITS.maxFileBytes) return { ok: false, message: ERROR_META.CV_TOO_LARGE.message };
  return { ok: true, file };
}
