import type { Metadata } from 'next';
import '@fontsource-variable/inter/index.css';
import './globals.css';
export const metadata: Metadata = {title: 'MaktabCRM', description: 'Xususiy maktab boshqaruvi', robots: {index: false, follow: false}};
export const dynamic = 'force-dynamic';
export default function Layout({children}: {children: React.ReactNode}) {return <html lang="uz"><body>{children}</body></html>;}
