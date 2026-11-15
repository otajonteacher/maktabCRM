'use client';
import type {ReportSection} from '@/lib/reports';
import {ReportsStudio} from './reports-studio';
export function ReportsManager({section='students',teacher=false}:{section?:ReportSection;teacher?:boolean}){return <ReportsStudio teacher={teacher} section={section==='overview'?'students':section}/>;}
