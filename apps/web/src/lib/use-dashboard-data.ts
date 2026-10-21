'use client';
import {useEffect,useState} from 'react';
import {api} from './api';
export function useHomeData<T>(path:string,revision:number){
 const [result,setResult]=useState<{path:string;data:T}|null>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();let pending=false;setError('');
  async function load(background=false){if(pending)return;pending=true;try{const data=await api<T>(path,{signal:c.signal,...(background?{headers:{'x-background-refresh':'1'}}:{})});if(!c.signal.aborted){setResult({path,data});setError('')}}catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:'Ko‘rsatkichlar yangilanmadi.')}finally{pending=false}}
  load();const timer=setInterval(()=>{if(!document.hidden)load(true)},30_000);return()=>{c.abort();clearInterval(timer)};
 },[path,revision]);
 return {data:result?.path===path?result.data:null,error};
}
