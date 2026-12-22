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
