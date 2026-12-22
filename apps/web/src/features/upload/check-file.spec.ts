import { ERROR_META, LIMITS } from '@cvf/shared';
import { checkFile } from './check-file';

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

describe('checkFile', () => {
  it.each([['cv.pdf'], ['CV.PDF']])('accepts %s', (name) => {
    const chosen = file(name);
    expect(checkFile([chosen])).toEqual({ ok: true, file: chosen });
  });

  it('accepts exactly the largest size', () => {
    expect(checkFile([file('cv.pdf', LIMITS.maxFileBytes)]).ok).toBe(true);
  });

  it.each([
    ['nothing', [], 'Drop a PDF file.'],
    ['two files', [file('a.pdf'), file('b.pdf')], 'Choose one file.'],
    ['another type', [file('cv.docx')], ERROR_META.CV_NOT_PDF.message],
    ['a name that only contains pdf', [file('cv.pdf.exe')], ERROR_META.CV_NOT_PDF.message],
    ['a file that is too large', [file('cv.pdf', LIMITS.maxFileBytes + 1)], ERROR_META.CV_TOO_LARGE.message],
  ])('refuses %s', (_, files, message) => {
    expect(checkFile(files)).toEqual({ ok: false, message });
  });
});
