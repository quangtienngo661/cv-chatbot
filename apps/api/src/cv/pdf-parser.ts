import { Worker } from 'node:worker_threads';
import { Injectable } from '@nestjs/common';

export const PDF_PARSER = Symbol('PDF_PARSER');

export interface ParsedPdf {
  pages: number;
  /** null when the document has more pages than asked for: its text is then not read. */
  text: string | null;
}

export interface PdfParser {
  /** Stops all work when the signal aborts. */
  parse(data: Uint8Array, maxPages: number, signal: AbortSignal): Promise<ParsedPdf>;
}

// Tests run the TypeScript source; the build emits JavaScript.
const WORKER = new URL(import.meta.url.endsWith('.ts') ? './pdf-worker.ts' : './pdf-worker.js', import.meta.url);

/** Enough for any real CV; a file that needs more is given up on. */
const MAX_HEAP_MB = 256;

@Injectable()
export class UnpdfParser implements PdfParser {
  parse(data: Uint8Array, maxPages: number, signal: AbortSignal): Promise<ParsedPdf> {
    signal.throwIfAborted();
    // PDF.js takes ownership of the bytes, so the worker gets a copy of its own.
    const copy = new Uint8Array(data);
    const worker = new Worker(WORKER, {
      workerData: { data: copy, maxPages },
      transferList: [copy.buffer],
      resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB },
      // Kept away from the process output, so that nothing the parser prints can reach the logs.
      stdout: true,
      stderr: true,
    });
    worker.stdout.resume();
    worker.stderr.resume();

    return new Promise<ParsedPdf>((resolve, reject) => {
      const stop = () => reject(signal.reason);
      signal.addEventListener('abort', stop, { once: true });
      worker.once('message', resolve);
      worker.once('error', reject);
      // Covers a worker that ends without an answer; after a message this does nothing.
      worker.once('exit', () => reject(new Error('the PDF worker stopped')));
    }).finally(() => void worker.terminate());
  }
}
