import { deflateSync } from 'node:zlib';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/** A fictional CV, comfortably longer than the minimum. */
export const SAMPLE_CV = [
  'Nguyen Minh Anh - Junior Backend Developer',
  'Experience: Intern at a small software company, 2026.',
  'Responsible for developing REST APIs for the order management system.',
  'Worked with the team to fix bugs in the payment module.',
  'Projects: library booking app with NestJS and PostgreSQL.',
  'Skills: TypeScript, Node.js, SQL, Docker, Git.',
  'Education: BSc in Computer Science, 2022 to 2026.',
].join('\n');

/** ASCII only. Lines are wrapped at spaces; a longer word is cut at the page edge. */
export async function makePdf(o: { pages?: number; text?: string } = {}): Promise<Buffer> {
  const { pages = 1, text = SAMPLE_CV } = o;
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = document.addPage([595, 842]);
    if (text) page.drawText(text, { x: 40, y: 800, size: 10, lineHeight: 14, maxWidth: 515, font });
  }
  return Buffer.from(await document.save());
}

/**
 * One page whose drawing instructions compress very well: a small file that keeps PDF.js busy for seconds.
 * Written by hand, because pdf-lib would take as long to build it as PDF.js takes to read it.
 */
export function makeDensePdf(megabytes: number): Buffer {
  const line = 'BT /F1 8 Tf 10 10 Td (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) Tj ET\n';
  const content = deflateSync(line.repeat(Math.ceil((megabytes * 1_000_000) / line.length)));
  return assemble([...onePage, flate(content), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']);
}

/**
 * One page whose text is `spaces` times "space, U+0001". The PDF library keeps both characters, and removing the
 * control character afterwards leaves one unbroken run of spaces.
 */
export function makeSpacesPdf(spaces: number): Buffer {
  const chunk = ' b'.repeat(50);
  const content = `BT /F1 0.0005 Tf 10 800 Td (a) Tj ${`(${chunk}) Tj `.repeat(Math.ceil(spaces / 50))}(a) Tj ET`;
  // The font's map turns the letter b into U+0001.
  const map = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def
1 begincodespacerange <00> <FF> endcodespacerange
3 beginbfchar <20> <0020> <61> <0061> <62> <0001> endbfchar endcmap end end`;
  return assemble([
    ...onePage,
    flate(deflateSync(content)),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R >>',
    Buffer.from(`<< /Length ${map.length} >>\nstream\n${map}\nendstream`),
  ]);
}

/** The catalogue, the page tree and one page that draws object 4 with font object 5. */
const onePage = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
];

const flate = (content: Buffer) =>
  Buffer.concat([
    Buffer.from(`<< /Length ${content.length} /Filter /FlateDecode >>\nstream\n`),
    content,
    Buffer.from('\nendstream'),
  ]);

/** A PDF file from its numbered objects, the first being the catalogue. */
function assemble(objects: (string | Buffer)[]): Buffer {
  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n')];
  const offsets: number[] = [];
  const size = () => parts.reduce((total, part) => total + part.length, 0);
  objects.forEach((body, i) => {
    offsets.push(size());
    parts.push(Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(body), Buffer.from('\nendobj\n'));
  });
  const table = size();
  const entries = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  parts.push(
    Buffer.from(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}` +
        `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(parts);
}
