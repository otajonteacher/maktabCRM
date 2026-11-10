import './level-groups.css';
import type { Metadata } from 'next';
import {BrandControls} from '@/components/brand-controls';
import {SecurityShell} from '@/components/security-shell';
import '@fontsource-variable/inter/index.css';
import './globals.css';
import './school-settings.css';
import './staff.css';
import './students.css';
import './class-groups.css';
import './group-directory.css';
export const metadata: Metadata = {title: 'MaktabCRM', description: 'Xususiy maktab boshqaruvi', robots: {index: false, follow: false}, icons:{icon:'/api/branding/logo?kind=favicon'}};
export const dynamic = 'force-dynamic';
export default function Layout({children}: {children: React.ReactNode}) {return <html lang="uz"><body><BrandControls/><SecurityShell/>{children}</body></html>;}
