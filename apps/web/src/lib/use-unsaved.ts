'use client';
import {useEffect} from 'react';
export function useUnsaved(dirty:boolean){useEffect(()=>{
 if(!dirty)return;const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''},click=(e:MouseEvent)=>{const link=(e.target as HTMLElement).closest('a');if(link&&new URL(link.href).origin===window.location.origin&&!(new URL(link.href).pathname===window.location.pathname&&new URL(link.href).search===window.location.search)&&!link.download&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&link.target!=='_blank'&&!window.confirm('Saqlanmagan o‘zgarishlar bor. Sahifadan chiqasizmi?')){e.preventDefault();e.stopPropagation()}};
 window.addEventListener('beforeunload',leave);document.addEventListener('click',click,true);return()=>{window.removeEventListener('beforeunload',leave);document.removeEventListener('click',click,true)};
 },[dirty])}
