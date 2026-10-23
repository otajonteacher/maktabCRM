'use client';
import {useEffect} from 'react';
import {api} from '@/lib/api';
import {applyBrandControls,SchoolBrand} from '@/lib/branding';

// Shared controls also apply in teacher, pupil, finance and other workspaces.
// This endpoint exposes only the school's intentional public identity.
export function BrandControls(){
 useEffect(()=>{
  const controller=new AbortController();
  api<SchoolBrand>('/branding',{signal:controller.signal}).then(s=>{if(!controller.signal.aborted)applyBrandControls(s)}).catch(()=>{});
  return()=>controller.abort();
 },[]);
 return null;
}
