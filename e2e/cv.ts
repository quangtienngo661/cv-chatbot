import { PDFDocument, StandardFonts } from 'pdf-lib';

/** A fictional one-page CV. `extra` adds a line, for the stub provider's directives. */
export async function cvPdf(extra = ''): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage();
  const lines = [
    'Nguyen Minh Anh - Junior Backend Developer',
    'Experience: Intern at a small software company, 2026.',
    'Responsible for developing REST APIs for the order management system.',
    'Worked with the team to fix bugs in the payment module.',
    'Projects: library booking app with NestJS and PostgreSQL.',
    'Skills: TypeScript, Node.js, SQL, Docker, Git.',
    'Education: Bachelor of Software Engineering, 2022 to 2026.',
    extra,
  ];
  lines.forEach((text, i) => page.drawText(text, { x: 40, y: 780 - i * 22, size: 11, font }));
  return { name: 'Nguyen-Minh-Anh-CV.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}
