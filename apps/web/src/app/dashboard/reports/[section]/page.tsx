import { notFound } from 'next/navigation';
import { Dashboard } from '@/components/dashboard';
import { ReportSection, reportViews } from '@/lib/reports';
export default async function Page({ params }: {
    params: Promise<{
        section: string;
    }>;
}) {
    const { section } = await params;
    if (!reportViews.some(v => v.id === section))
        notFound();
    return <Dashboard page="reports" reportSection={section as ReportSection}/>;
}
