import { Injectable } from '@nestjs/common';
import { extractText, getDocumentProxy } from 'unpdf';

export const PDF_PARSER = Symbol('PDF_PARSER');

export interface OpenPdf {
  pages: number;
  text(): Promise<string>;
  close(): Promise<void>;
}

export interface PdfParser {
  open(data: Uint8Array): Promise<OpenPdf>;
}

@Injectable()
export class UnpdfParser implements PdfParser {
  async open(data: Uint8Array): Promise<OpenPdf> {
    // PDF.js takes ownership of the bytes, so it gets a copy. verbosity 0: the file is untrusted and
    // PDF.js warnings can quote the document.
    const pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 });
    return {
      pages: pdf.numPages,
      text: async () => (await extractText(pdf, { mergePages: true })).text,
      close: () => pdf.loadingTask.destroy(),
    };
  }
}
