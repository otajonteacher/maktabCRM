'use client';
import type {ReportSection} from '@/lib/reports';
import {ReportsStudio} from './reports-studio';
export function ReportsManager({section='students'}:{section?:ReportSection}){return <ReportsStudio section={section==='overview'?'students':section}/>;}
