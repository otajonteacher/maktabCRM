'use client';
import { Button as UiButton, Input as UiInput } from "./compact-ui";

import {useEffect,useId,useRef,useState,type InputHTMLAttributes} from 'react';
import {Eye,EyeOff} from 'lucide-react';

export function PasswordInput(props:Omit<InputHTMLAttributes<HTMLInputElement>,'type'>){
 const [visible,setVisible]=useState(false),ref=useRef<HTMLInputElement>(null),generated=useId(),id=props.id||generated;
 useEffect(()=>{const form=ref.current?.form;const hide=()=>setVisible(false);form?.addEventListener('reset',hide);return()=>form?.removeEventListener('reset',hide)},[]);
 return <span className="password-field"><UiInput {...props} ref={ref} id={id} type={visible?'text':'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off"/><UiButton className="password-toggle" type="button" disabled={props.disabled} aria-controls={id} aria-pressed={visible} aria-label={visible?'Parolni yashirish':'Parolni ko‘rsatish'} title={visible?'Parolni yashirish':'Parolni ko‘rsatish'} onMouseDown={e=>e.preventDefault()} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}</UiButton></span>;
}
