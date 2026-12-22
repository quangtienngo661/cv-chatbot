import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';

// Self-hosted at build time, so the page loads nothing from another origin.
const font = Be_Vietnam_Pro({
  weight: ['400', '500', '600'],
  subsets: ['latin', 'vietnamese'],
  variable: '--font-be-vietnam',
});

export const metadata: Metadata = {
  title: 'CV Feedback',
};

export const viewport: Viewport = {
  // The composer stays above the on-screen keyboard.
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
