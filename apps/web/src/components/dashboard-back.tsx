'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {ArrowLeft} from 'lucide-react';
export function DashboardBack(){const path=usePathname();if(!path.startsWith('/dashboard/')||path.startsWith('/dashboard/schedule/'))return null;const parts=path.split('/').filter(Boolean);const parent=parts.length>2?'/'+parts.slice(0,-1).join('/'):'/dashboard';return <Link href={parent} className="dashboard-back"><ArrowLeft size={15}/> Ortga qaytish</Link>}
