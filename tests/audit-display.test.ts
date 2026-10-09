import {describe,expect,it} from 'vitest';
import {changes,changeSummary,type Audit} from '../apps/web/src/lib/audit';
describe('deletion audit display',()=>{
  it('shows deleted room values as removed, retaining false and omitting technical identifiers from the summary',()=>{
    const event:Audit={id:'synthetic-event',actorName:'Sinov direktor',actorRole:'DIRECTOR',action:'ROOM_DELETED',entityId:'synthetic-room',createdAt:'2026-10-09T00:00:00Z',reason:'Xato kiritilgan',before:{id:'synthetic-room',version:3,name:'Sinov xona',code:'R104',capacity:30,type:'GENERAL',active:false},after:null};
    expect(changes(event)).toContainEqual({key:'name',label:'Nom',before:'Sinov xona',after:'—'});
    expect(changes(event)).toContainEqual({key:'active',label:'Faollik',before:'Yo‘q',after:'—'});
    expect(changes(event)).toContainEqual({key:'type',label:'Xona turi',before:'Dars xonasi',after:'—'});
    expect(changeSummary(event)).toContain('Nom: Sinov xona → —');expect(changeSummary(event)).not.toContain('synthetic-room');expect(changeSummary(event)).not.toContain('version');
  });
});
