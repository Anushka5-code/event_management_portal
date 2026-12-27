import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import path from 'path';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { env } from '../config/env';

export type CertData = {
  code: string;
  type: string;
  name: string;
  eventTitle: string;
  eventDate: Date;
  venue: string;
  eventId: string;
};

const TITLES: Record<string, string> = {
  PARTICIPANT: 'Certificate of Participation',
  WINNER: 'Certificate of Achievement',
  VOLUNTEER: 'Certificate of Volunteering',
  ORGANIZER: 'Certificate of Organization',
};

const LINES: Record<string, string> = {
  PARTICIPANT: 'has successfully participated in',
  WINNER: 'has won a prize in',
  VOLUNTEER: 'has volunteered at',
  ORGANIZER: 'has helped to organize',
};

const DIR = path.resolve(process.cwd(), 'storage', 'certificates');

function fileFor(code: string): string {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) throw new Error('Bad certificate code');
  return path.join(DIR, `${code}.pdf`);
}

export async function storeCertificate(code: string, data: Buffer): Promise<void> {
  await mkdir(DIR, { recursive: true });
  await writeFile(fileFor(code), data);
}

export async function readCertificate(code: string): Promise<Buffer | null> {
  try {
    return await readFile(fileFor(code));
  } catch {
    return null;
  }
}
const TEMPLATE_DIR = path.resolve(process.cwd(), 'storage', 'templates');

function templateFor(eventId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(eventId)) throw new Error('Bad event id');
  return path.join(TEMPLATE_DIR, `${eventId}.jpg`);
}

export async function readTemplate(eventId: string): Promise<Buffer | null> {
  try {
    return await readFile(templateFor(eventId));
  } catch {
    return null;
  }
}

export async function saveTemplate(eventId: string, data: Buffer | null): Promise<void> {
  if (!data) return rm(templateFor(eventId), { force: true });
  await mkdir(TEMPLATE_DIR, { recursive: true });
  await writeFile(templateFor(eventId), data);
}

export async function removeCertificate(code: string): Promise<void> {
  await rm(fileFor(code), { force: true });
}
export async function renderCertificate(d: CertData): Promise<Buffer> {
  const verifyUrl = `${env.FRONTEND_URL}/verify/${d.code}`;
  const qr = await QRCode.toBuffer(verifyUrl, { width: 220, margin: 1 });
  const date = d.eventDate.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40 });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const W = doc.page.width;
  const H = doc.page.height;
  
    // With an uploaded design, print only the details on top of it.
  const template = await readTemplate(d.eventId);
  if (template) {
    doc.image(template, 0, 0, { width: W, height: H });
    const line = (text: string, y: number, size: number) =>
      doc.fillColor('#111827').fontSize(size).text(text, 80, y, { width: W - 160, align: 'center' });
    doc.font('Helvetica-Bold');
    line(d.name, 250, 30);
    doc.font('Helvetica');
    line(LINES[d.type] ?? 'took part in', 300, 14);
    line(d.eventTitle, 325, 20);
    line(`held at ${d.venue} on ${date}`, 360, 12);
    doc.rect(W - 135, H - 135, 90, 90).fill('white');
    doc.image(qr, W - 130, H - 130, { width: 80 });
    doc.fillColor('#111827').fontSize(8).text(`Code: ${d.code}`, 45, H - 40, { lineBreak: false });
    doc.end();
    return done;
  }
  doc.rect(20, 20, W - 40, H - 40).lineWidth(3).stroke('#1e3a8a');
  doc.rect(30, 30, W - 60, H - 60).lineWidth(1).stroke('#93c5fd');

  doc
    .fillColor('#1e3a8a')
    .font('Helvetica-Bold')
    .fontSize(34)
    .text(TITLES[d.type] ?? 'Certificate', 0, 90, { width: W, align: 'center' });
  doc
    .fillColor('#374151')
    .font('Helvetica')
    .fontSize(16)
    .text('This is to certify that', 0, 160, { width: W, align: 'center' });
  doc
    .fillColor('#111827')
    .font('Helvetica-Bold')
    .fontSize(30)
    .text(d.name, 60, 195, { width: W - 120, align: 'center' });
  doc
    .fillColor('#374151')
    .font('Helvetica')
    .fontSize(16)
    .text(LINES[d.type] ?? 'took part in', 0, 255, { width: W, align: 'center' });
  doc
    .fillColor('#111827')
    .font('Helvetica-Bold')
    .fontSize(24)
    .text(d.eventTitle, 60, 290, { width: W - 120, align: 'center' });
  doc
    .fillColor('#374151')
    .font('Helvetica')
    .fontSize(14)
    .text(`held at ${d.venue} on ${date}`, 60, 360, { width: W - 120, align: 'center' });

  doc.image(qr, W - 170, H - 170, { width: 100 });
  doc
    .fontSize(9)
    .fillColor('#6b7280')
    .text('Scan to verify', W - 170, H - 65, { width: 100, align: 'center' });
  doc.fontSize(10).fillColor('#6b7280').text(`Certificate code: ${d.code}`, 60, H - 85, { width: 500 });
  doc.text(`Verify at: ${verifyUrl}`, 60, H - 68, { width: 500 });

  doc.end();
  return done;
}