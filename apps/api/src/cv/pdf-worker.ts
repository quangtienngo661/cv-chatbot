// Reads one PDF, in its own thread: PDF.js can keep a thread busy for minutes, and only a thread can be stopped.
import { parentPort, workerData } from 'node:worker_threads';
import { extractText, getDocumentProxy } from 'unpdf';

const { data, maxPages } = workerData as { data: Uint8Array; maxPages: number };
// verbosity 0: the file is untrusted and PDF.js warnings can quote the document.
const pdf = await getDocumentProxy(data, { verbosity: 0 });
const text = pdf.numPages > maxPages ? null : (await extractText(pdf, { mergePages: true })).text;
parentPort!.postMessage({ pages: pdf.numPages, text });
